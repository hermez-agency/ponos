"""`web/server.py`: who may reach the console, and what every answer carries."""

from __future__ import annotations

import contextlib
import http.client
import io
import ipaddress
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from email.message import Message as HTTPMessage
from pathlib import Path
from typing import TYPE_CHECKING, Any

from support import (
    _bare_api,
    _environment,
    _Fresh,
    _saved,
    _state_home,
    _time_passes,
    case,
)

from ponos import config as C
from ponos import git as git_module
from ponos.__main__ import main as cli_main

if TYPE_CHECKING:
    from ponos.web import api as web_api
    from ponos.web import app as web_app
    from ponos.web import server as web_server

# -- what a message to the workspace carries ----------------------------------


@case
def the_console_only_listens_beyond_localhost_when_told_to() -> None:
    """Behind the port sits bypassPermissions: a generated token is not consent."""
    from ponos.web import server as web_server

    configuration = C.Config(
        runner=C.Runner(),
        path=Path("/nowhere/config.toml"),
        web=C.Web(host="0.0.0.0"),
    )
    explained = io.StringIO()
    with contextlib.redirect_stdout(explained):
        assert web_server.serve(configuration, announce=False) == 2, "must refuse, not serve"
    said = explained.getvalue()
    assert "bypassPermissions" in said, "and say why, not just refuse"
    assert "web.email" in said, "and name both ways of saying it on purpose"


def _web_config(**web: Any) -> C.Config:
    """A configuration that is nothing but its [web] table."""
    return C.Config(
        runner=C.Runner(),
        path=Path("/nowhere/config.toml"),
        web=C.Web(**web),
    )


@case
def serve_never_prints_the_token_it_is_opened_with(state_home: Path) -> None:
    """What `serve` prints goes to `journalctl` and `docker logs`, not to a person alone.

    So a console opened by its token says where to read it, at a start as when
    the port is already taken, and never writes it whole.
    """

    from ponos.web import api as web_api
    from ponos.web import app as web_app
    from ponos.web import server as web_server

    secret = "a-token-nobody-reads-in-a-log"
    configuration = _web_config(token=secret)

    class Watched:
        def watch(self) -> None:
            pass

        def stop(self) -> None:
            pass

    class Api:
        def __init__(self, config: C.Config) -> None:
            self.upgrade = self.planned = self.watch = Watched()

        def hold_schedules(self) -> None:
            pass

    class Console:
        server_address = ("127.0.0.1", 8787)

        def __init__(self, *arguments: object) -> None:
            pass

        def serve_forever(self) -> None:
            raise KeyboardInterrupt

        def server_close(self) -> None:
            pass

    started = io.StringIO()
    original = web_api.Api, web_app.Console
    web_api.Api, web_app.Console = Api, Console  # type: ignore[assignment,misc]
    try:
        with contextlib.redirect_stdout(started):
            assert web_server.serve(configuration) == 0
    finally:
        web_api.Api, web_app.Console = original  # type: ignore[misc]
    assert "Ponos console on http://127.0.0.1:8787" in started.getvalue()
    assert secret not in started.getvalue(), started.getvalue()
    assert "ponos service run --print-token" in started.getvalue(), "and says where it is read"

    taken = io.StringIO()
    with socket.socket() as listening:
        listening.bind(("127.0.0.1", 0))
        listening.listen()
        with contextlib.redirect_stdout(taken):
            port = listening.getsockname()[1]
            assert web_server.serve(configuration, host="127.0.0.1", port=port) == 0
    assert "already listening" in taken.getvalue()
    assert secret not in taken.getvalue(), taken.getvalue()
    assert "ponos service run --print-token" in taken.getvalue()


@case
def an_email_and_a_password_are_a_way_into_the_console() -> None:
    """A token is right for a script and tiring for a person.

    What a session is signed from is derived from the two rather than drawn:
    the console's unit restarts with the machine, and a browser that had to
    sign in again every morning would be the token all over again.
    """
    from ponos import passwords
    from ponos.web import server as web_server

    assert web_server.sign_in(_web_config(), "tok") is None
    assert web_server.sign_in(_web_config(email="me@example.com"), "tok") is None, (
        "half a sign-in is somebody configuring one, not a way in"
    )
    assert web_server.sign_in(_web_config(password="hunter2"), "tok") is None

    entry = web_server.sign_in(_web_config(email="Me@Example.com", password="hunter2"), "tok")
    assert entry is not None and entry.email == "Me@Example.com"
    assert passwords.is_digest(entry.digest), (
        "a password from the environment is digested in memory"
    )
    assert entry.opens(" me@example.COM", "hunter2") and not entry.opens(
        "me@example.com", "hunter3"
    )
    again = web_server.sign_in(_web_config(email="me@example.com", password="hunter2"), "tok")
    assert again is not None
    assert entry.proof == again.proof, "a restart, or a capital, must not sign anybody out"
    assert "hunter2" not in entry.proof and entry.proof != "tok"
    changed = web_server.sign_in(_web_config(email="me@example.com", password="hunter3"), "tok")
    assert changed is not None
    assert changed.proof != entry.proof, "a new password signs every browser out"
    elsewhere = web_server.sign_in(_web_config(email="me@example.com", password="hunter2"), "other")
    assert elsewhere is not None
    assert elsewhere.proof != entry.proof, "a session belongs to this console's token"
    kept = passwords.digest("hunter2")
    digested = web_server.sign_in(_web_config(email="me@example.com", password=kept), "tok")
    assert digested is not None
    assert digested.digest == kept and digested.opens("me@example.com", "hunter2")


@case
def a_token_in_the_address_is_taken_out_and_the_destination_left_in() -> None:
    """`?token=…&view=…` is one secret and one destination, and only one goes.

    The token is moved into a cookie and out of the address, because it would
    otherwise sit in the history and in every screenshot. What sits beside it is
    not a secret: `serve` prints `/?token=…`, and a link to a pane is shared as
    `/?token=…&view=console/projects/list`. Redirecting both to a bare `/` put
    the second one on the board.
    """
    from urllib.parse import parse_qs

    from ponos.web import server as web_server

    assert web_server.landing("token=abc") == "/", "nothing else to say: the console opens"
    assert web_server.landing("") == "/"
    kept = web_server.landing("token=abc&view=console/projects/list")
    assert "token" not in kept, "the secret stays in the cookie"
    assert parse_qs(kept.lstrip("/?"))["view"] == ["console/projects/list"], kept
    # Whatever the address carried, in the order it carried it.
    both = web_server.landing("view=console/projects/list&token=abc&variant=table")
    assert parse_qs(both.lstrip("/?")) == {
        "view": ["console/projects/list"],
        "variant": ["table"],
    }, both


@case
def the_sign_in_page_asks_the_way_the_console_does() -> None:
    """It posts rather than navigates, and carries the header every write does.

    A form that navigated could not set `X-Ponos`, which is what tells a
    request from the console apart from one a page you had open made — so the
    page written here has to agree with the constant the server checks.
    """
    from ponos.web import server as web_server

    assert web_server.GUARD_HEADER in web_server.SIGN_IN, "the login would be refused as CSRF"
    assert "/api/login" in web_server.SIGN_IN
    assert 'type="password"' in web_server.SIGN_IN
    for page in (web_server.GATE, web_server.SIGN_IN):
        assert 'src="http' not in page and 'href="http' not in page, "it reaches off the machine"


@case
def the_first_connection_is_offered_until_somebody_says_how_to_get_in() -> None:
    """A token protects an installation; a fresh one has nothing to protect yet.

    Two ways of deciding how the console is opened, and the page exists for the
    state where neither was taken. The token drawn on first start is not one of
    them: nobody chose it, and it is the very secret the first connection is
    there to stop somebody having to go and find.
    """
    from ponos.web import server as web_server

    bare = _web_config()
    assert web_server.claimable(bare, None), "a console nobody decided anything about"
    assert not web_server.claimable(_web_config(token="chosen"), None), (
        "a token in the file is a decision, and the gate is what it asks for"
    )
    entry = web_server.sign_in(_web_config(email="me@example.com", password="hunter22"), "tok")
    assert not web_server.claimable(bare, entry), "a sign-in closes it for good"


@case
def the_first_connection_writes_the_whole_installation_at_once() -> None:
    """One form, and the file it leaves is one somebody could have typed.

    Every value written is a key of `config.toml` — saved through the console's
    own writer, floors and all — and the pair that matters most is the one that
    closes the page behind it: once the email and the password are in, the
    console is claimed and this is not a way in any more.
    """
    from ponos import passwords
    from ponos.web import server as web_server
    from ponos.web import setup as web_setup

    path, _ = _saved()
    C.keep_secrets({"PONOS_SLACK_TOKEN": "xoxb-kept"})
    api = _Fresh(path)
    report = web_setup.apply(
        api,  # type: ignore[arg-type]  # a double: what a first connection asks of an Api
        {
            "email": "me@example.com",
            "password": "one I remember",
            "confirm": "one I remember",
            "rules": "  I am Salva. Answer in French.  ",
            "telegram_token": "123:abc",
            "telegram_chat": "4242",
        },
    )
    assert report["problem"] == "", report
    assert report["steps"] and report["steps"][0][1].endswith("me@example.com from now on")

    written = path.read_text(encoding="utf-8")
    secrets = C.kept_secrets()
    assert 'email = "me@example.com"' in written and "one I remember" not in written
    assert passwords.matches("one I remember", secrets["PONOS_WEB_PASSWORD"]), (
        "a secret goes into the vault"
    )
    assert passwords.is_digest(secrets["PONOS_WEB_PASSWORD"]), "and the password as its digest only"
    assert 'chat = "4242"' in written and "123:abc" not in written
    assert secrets["PONOS_TELEGRAM_TOKEN"] == "123:abc"
    assert secrets["PONOS_SLACK_TOKEN"] == "xoxb-kept", "the rest is left where it was"
    assert api.context == "I am Salva. Answer in French.", "the rules reach every ticket"

    entry = web_server.sign_in(api.config, "tok")
    assert entry is not None and entry.email == "me@example.com"
    assert not web_server.claimable(api.config, entry), "the door it just built stays shut"


@case
def a_first_connection_that_cannot_be_signed_into_later_is_refused() -> None:
    """What is refused here is refused before anything is written.

    A password is guessable in a way a token is not, and behind this port sits a
    runner that runs code on this machine — so the floor is said in the form
    rather than discovered by whoever grinds against it.
    """
    from ponos.web import setup as web_setup

    path, _ = _saved()
    before = path.read_text(encoding="utf-8")
    for payload, expected in (
        ({"email": "me", "password": "one I remember"}, "email address"),
        ({"email": "me@example.com", "password": "short"}, "at the least"),
        (
            {"email": "me@example.com", "password": "one I remember", "confirm": "another"},
            "not the same",
        ),
    ):
        api = _Fresh(path)
        try:
            web_setup.apply(api, payload)  # type: ignore[arg-type]  # a double, as above
        except ValueError as error:
            assert expected in str(error), error
            continue
        raise AssertionError(f"{payload} should have been refused")
    assert path.read_text(encoding="utf-8") == before, "a refusal writes nothing"


def _talk_to(
    console: web_app.Console,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    /,
    **headers: str,
) -> tuple[int, HTTPMessage, dict[str, Any]]:
    """One request to a console started for the test: status, headers, JSON."""
    connection = http.client.HTTPConnection("127.0.0.1", console.server_address[1], timeout=10)
    sent = {"Host": "127.0.0.1", "X-Ponos": "1", "Content-Type": "application/json", **headers}
    connection.request(
        method, path, body=json.dumps(body).encode() if body is not None else None, headers=sent
    )
    answer = connection.getresponse()
    raw = answer.read()
    connection.close()
    try:
        parsed: dict[str, Any] = json.loads(raw.decode("utf-8") or "{}")
    except ValueError:
        parsed = {"_raw": raw.decode("utf-8", "replace")}
    return answer.status, answer.headers, parsed


@contextmanager
def _console(
    api: web_api.Api | _Fresh, code: str = "", entry: web_server.SignIn | None = None
) -> Iterator[web_app.Console]:
    from ponos.web import app as web_app

    # `_Fresh` is an `Api` reduced to what a first connection asks of it.
    console = web_app.Console(("127.0.0.1", 0), api, "tok", entry, code)  # type: ignore[arg-type]
    threading.Thread(target=console.serve_forever, daemon=True).start()
    try:
        yield console
    finally:
        console.shutdown()
        console.server_close()


@case
def from_outside_this_machine_nobody_claims_the_console_without_its_code() -> None:
    """A console behind a domain is a console the whole Internet reaches first.

    On loopback the first browser is somebody sitting at the machine. Anything
    else — another address, or this one through a proxy, which is what Traefik
    in front of a container is — has to give the code `serve` printed when it
    started. No code drawn, and the first connection is simply not offered.
    """
    from ponos.web import server as web_server

    claim = {"email": "me@example.com", "password": "one I remember", "confirm": "one I remember"}
    proxied = {"X-Forwarded-For": "203.0.113.9", "X-Forwarded-Proto": "https"}

    path, _ = _saved()
    before = path.read_text(encoding="utf-8")
    api = _Fresh(path)
    with _console(api) as console:
        status, _, said = _talk_to(console, "GET", "/api/setup", **proxied)
        assert status == 200 and said["claimed"] is False and said["code"] is True, said
        assert said["code_drawn"] is False
        status, _, said = _talk_to(console, "POST", "/api/setup", claim, **proxied)
        assert status == 403, (status, said)
        assert "installation code" in said["error"]
        status, _, said = _talk_to(console, "GET", "/", **proxied)
        assert status == 200 and 'data-setup="claim"' in said["_raw"], (
            "the steps, drawn by the bundle"
        )
        status, _, said = _talk_to(console, "GET", "/api/board", **proxied)
        assert status == 401, "and nothing else of the console"
    assert path.read_text(encoding="utf-8") == before, "a refusal writes nothing"
    assert web_server.claimable(api.config, None), "and the console is still nobody's"

    api = _Fresh(path)
    with _console(api, code="K7Q2-M9XD") as console:
        status, _, said = _talk_to(
            console, "POST", "/api/setup", {**claim, "code": "AAAA-BBBB"}, **proxied
        )
        assert status == 403 and said["error"] == "wrong installation code", said
        assert path.read_text(encoding="utf-8") == before
        status, headers, said = _talk_to(
            console, "POST", "/api/setup", {**claim, "code": "k7q2m9xd"}, **proxied
        )
        assert status == 429 and headers["Retry-After"] == "1", (
            "a wrong code is waited out, even before the right one"
        )
        _time_passes(console, 1)
        status, headers, said = _talk_to(
            console, "POST", "/api/setup", {**claim, "code": "k7q2m9xd"}, **proxied
        )
        assert status == 200, said
        assert f"{console.cookie}=" in headers["Set-Cookie"]
        assert console.code == "", "a code opens the door once"
    assert not web_server.claimable(api.config, web_server.sign_in(api.config, "tok"))

    # At the machine itself, nothing to give: that is a laptop's first browser.
    path, _ = _saved()
    api = _Fresh(path)
    with _console(api) as console:
        status, _, said = _talk_to(console, "GET", "/api/setup")
        assert said["code"] is False, said
        status, _, said = _talk_to(console, "POST", "/api/setup", claim)
        assert status == 200, said


@case
def a_containers_healthcheck_is_answered_without_a_key() -> None:
    """`/healthz` says the console answers, to anybody — and says nothing else."""
    path, _ = _saved()
    api = _Fresh(path)
    with _console(api, code="K7Q2-M9XD") as console:
        status, _, said = _talk_to(console, "GET", "/healthz")
        assert status == 200 and said == {"ok": True}, (status, said)
        status, _, said = _talk_to(console, "GET", "/healthz", **{"X-Forwarded-For": "203.0.113.9"})
        assert status == 200 and said == {"ok": True}, "from outside as well, claimed or not"
        status, _, _ = _talk_to(console, "GET", "/api/board")
        assert status == 401, "and it opens nothing else"


@case
def the_openapi_schema_is_behind_the_same_door_as_the_api() -> None:
    """`/openapi.json` describes every route — so it opens with the token, like them.

    And a route answers as it did under `http.server`: with a slash at the
    end, to a HEAD without its body, and a path it does not serve is the 404
    the page reads — never FastAPI's `detail`, nor a 405 for another method.
    """
    path, _ = _saved()
    with _console(_Fresh(path)) as console:
        status, headers, said = _talk_to(console, "GET", "/openapi.json")
        assert status == 401 and said == {"error": "token missing or wrong"}, (status, said)
        key = {"Authorization": "Bearer tok"}
        status, headers, schema = _talk_to(console, "GET", "/openapi.json", **key)
        assert status == 200 and headers["X-Frame-Options"] == "DENY", status
        ticket = schema["paths"]["/api/tickets"]["post"]["requestBody"]
        assert ticket["content"]["application/json"]["schema"]["$ref"].endswith("/NewTicket")
        assert "/api/projects/{project_id}" in schema["paths"]
        assert not any(name.startswith(("/static", "/oauth")) for name in schema["paths"])
        assert _talk_to(console, "GET", "/docs", **key)[0] == 404, "no page that loads a CDN"
        status, _, said = _talk_to(console, "GET", "/api/setup/", **key)
        assert status == 200 and said["signed_in"] is True, said
        status, headers, said = _talk_to(console, "HEAD", "/api/setup", **key)
        assert status == 200 and int(headers["Content-Length"]) > 2 and said == {}, said
        assert _talk_to(console, "GET", "/api/nowhere", **key)[2] == {
            "error": "no such route: /api/nowhere"
        }
        status, _, said = _talk_to(console, "POST", "/api/setup/summary", {}, **key)
        assert (status, said) == (404, {"error": "no such route: /api/setup/summary"})
        status, _, said = _talk_to(console, "POST", "/api/tickets", {"ready": "maybe"}, **key)
        assert status == 400 and said["error"].startswith("ready: "), said
        status, _, said = _talk_to(
            console, "POST", "/api/chat/0123456789ab", {"attachments": "x"}, **key
        )
        assert status == 400 and said["error"].startswith("attachments"), said


@case
def a_ticket_naming_a_project_nobody_has_is_a_422_that_lists_them() -> None:
    """A name is read, whatever its case; one nobody has is refused before any ticket exists."""
    from support import _board, _local_api, _Nudged

    from ponos import projectless, tickets
    from ponos.web import board as web_board

    with _board() as board:
        api = _local_api(board)
        api._schema_at = time.time()
        api._reader = web_board.Reader(journal=lambda report: None)
        api._outbox = web_board.Outbox(journal=lambda report: None)
        api.watch = _Nudged()  # type: ignore[assignment]  # a fake: only counts its nudges
        moving = board.create_row("projects", "Changer d'adresse")
        key = {"Authorization": "Bearer tok"}
        with _console(api) as console:
            status, _, said = _talk_to(
                console,
                "POST",
                "/api/tickets",
                {"title": "Ailleurs", "project": "Déménager"},
                **key,
            )
            assert status == 422 and "Changer d'adresse" in said["error"], (status, said)
            assert projectless.ID not in said["error"] and not tickets.listing()
            named = {"title": "La poste", "project": "CHANGER D'ADRESSE"}
            status, _, said = _talk_to(console, "POST", "/api/tickets", named, **key)
        assert status == 200, (status, said)
        assert tickets.get(said["id"]).project == moving  # type: ignore[union-attr]


@case
def a_page_elsewhere_reaches_nothing_by_a_name_of_its_own_nor_by_a_write() -> None:
    """DNS rebinding and a cross-origin write, both turned away with a 403.

    A page that points a domain of its own at 127.0.0.1 sends that domain in
    `Host`; one that posts from another tab says where it is in `Origin`. Neither
    gets through, with the token or without; the console's own page, which says
    its own address, and a script, which says none, still do.
    """
    from support import _board, _local_api, _Nudged

    from ponos import tickets
    from ponos.web import board as web_board

    with _board() as board:
        api = _local_api(board)
        api._schema_at = time.time()
        api._reader = web_board.Reader(journal=lambda report: None)
        api._outbox = web_board.Outbox(journal=lambda report: None)
        api.watch = _Nudged()  # type: ignore[assignment]  # a fake: only counts its nudges
        key = {"Authorization": "Bearer tok"}
        with _console(api) as console:
            here = f"127.0.0.1:{console.server_address[1]}"
            for host in ("evil.example", f"evil.example:{console.server_address[1]}"):
                for method, path in (("GET", "/api/board"), ("GET", "/"), ("POST", "/api/tickets")):
                    status, _, said = _talk_to(
                        console, method, path, {"title": "Rebound"}, Host=host, **key
                    )
                    assert status == 403, (host, method, path, status, said)
            assert not tickets.listing(), "a refusal writes nothing"

            for origin in ("http://evil.example", "null", f"https://{here}.evil.example"):
                status, _, said = _talk_to(
                    console,
                    "POST",
                    "/api/tickets",
                    {"title": "Forged"},
                    Host=here,
                    Origin=origin,
                    **key,
                )
                assert status == 403 and "did not come from the console" in said["error"], (
                    origin,
                    status,
                    said,
                )
            assert not tickets.listing(), "a refusal writes nothing"
            status, _, said = _talk_to(
                console, "GET", "/api/board", Host=here, Origin="http://evil.example", **key
            )
            assert status == 200, "a read is not a write: what it answers stays in this origin"

            status, _, said = _talk_to(
                console,
                "POST",
                "/api/tickets",
                {"title": "Mine"},
                Host=here,
                Origin=f"http://{here}",
                **key,
            )
            assert status == 200, (status, said)
            status, _, said = _talk_to(
                console, "POST", "/api/tickets", {"title": "Scripted"}, Host="localhost", **key
            )
            assert status == 200, ("no Origin, from a script", status, said)
            api.config.web.url = "https://laptop.tail1234.ts.net"
            status, _, said = _talk_to(
                console,
                "POST",
                "/api/tickets",
                {"title": "Relayed"},
                Host=here,
                Origin="https://laptop.tail1234.ts.net",
                **key,
            )
            assert status == 200, ("the origin web.url names, behind a proxy", status, said)
        assert sorted(one.title for one in tickets.listing()) == ["Mine", "Relayed", "Scripted"]


@case
def a_ticket_the_board_does_not_have_is_a_404_not_the_boards_failure() -> None:
    """A link to a deleted ticket, or one never there: the board says 404.

    That is the board answering, and its answer is "no such page" — not a board
    that failed to answer, which is the 502 a page offers to try again.
    """
    from support import _board

    gone = "0" * 28 + "dead"
    with _board() as board, _console(_bare_api(board)) as console:
        key = {"Authorization": "Bearer tok"}
        status, _, said = _talk_to(console, "GET", f"/api/tickets/{gone}", **key)
    assert (status, said) == (404, {"error": f"no ticket with id {gone}"}), (status, said)


@case
def a_ticket_is_asked_for_by_its_public_id_in_any_case_and_answers_with_it() -> None:
    """`/api/tickets/pon-142`, as well as the long id and the eight last characters."""
    from support import _board, _local_api, _Nudged

    from ponos import tickets
    from ponos.web import board as web_board

    with _board() as board:
        api = _local_api(board)
        api._schema_at = time.time()
        api._reader = web_board.Reader(journal=lambda report: None)
        api._outbox = web_board.Outbox(journal=lambda report: None)
        api.watch = _Nudged()  # type: ignore[assignment]  # a fake: only counts its nudges
        key = {"Authorization": "Bearer tok"}
        made = tickets.create("Là", project=board.create_row("projects", "Ponos"))
        # The board of a case may share its `ponos.db` with the others': no number is assumed.
        assert made.public_id.endswith("-1") or made.public_id.split("-")[1].isdigit()
        with _console(api) as console:
            for reference in (made.public_id, made.public_id.lower(), made.id, made.id[-8:]):
                status, _, said = _talk_to(console, "GET", f"/api/tickets/{reference}", **key)
                assert status == 200, (reference, status, said)
                assert said["id"] == made.id and said["public_id"] == made.public_id, said
            status, _, said = _talk_to(console, "GET", "/api/tickets/ZZZ-9999", **key)
            assert status == 404, (status, said)


@case
def an_address_the_console_does_not_have_is_a_page_for_a_browser() -> None:
    """`/objectifs` typed in the bar: the console's page, saying so — not raw JSON.

    A navigation — what asks for HTML — gets the page, marked `data-missing`
    and answered 404, and the page draws a "page not found" with the views it
    does have. The obvious names of those views lead to them. The API keeps
    its JSON 404, whatever the client says it accepts.
    """
    path, _ = _saved()
    key = {"Authorization": "Bearer tok"}
    browser = {**key, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8"}
    with _console(_Fresh(path)) as console:
        status, headers, said = _talk_to(console, "GET", "/nowhere/at-all", **browser)
        assert status == 404 and headers["Content-Type"].startswith("text/html"), (status, said)
        assert "data-missing" in said["_raw"] and 'id="root"' in said["_raw"], said
        status, headers, _ = _talk_to(console, "GET", "/objectifs", **browser)
        assert status == 303 and headers["Location"] == "/?view=console/goals/list", status
        status, headers, _ = _talk_to(console, "GET", "/reglages/", **browser)
        assert (status, headers["Location"]) == (303, "/?view=console/settings/read/config")
        status, headers, _ = _talk_to(console, "GET", "/projets", **browser)
        assert (status, headers["Location"]) == (303, "/?view=console/projects/list")
        ticket = "410451680af481acae55d57c803dcc73"
        status, headers, _ = _talk_to(console, "GET", f"/tickets/{ticket}", **browser)
        assert (status, headers["Location"]) == (303, f"/?view=console/tickets/read/{ticket}")
        page = "41045168-0af4-81ac-ae55-D57C803DCC73"
        status, headers, _ = _talk_to(console, "GET", f"/tickets/{page}", **browser)
        assert (status, headers["Location"]) == (303, f"/?view=console/tickets/read/{ticket}")
        status, _, _ = _talk_to(console, "GET", "/tickets/not-an-id!", **browser)
        assert status == 404, status
        # The public id, in any case, leads to the ticket's own id.
        from ponos import tickets

        made = tickets.create("Là")
        for typed in (made.public_id, made.public_id.lower()):
            status, headers, _ = _talk_to(console, "GET", f"/tickets/{typed}", **browser)
            assert (status, headers["Location"]) == (
                303,
                f"/?view=console/tickets/read/{made.id}",
            ), (typed, status)
        status, _, said = _talk_to(console, "GET", "/api/inconnu", **browser)
        assert (status, said) == (404, {"error": "no such route: /api/inconnu"})
        status, _, said = _talk_to(console, "GET", "/nowhere", **key)
        assert (status, said) == (404, {"error": "no such route: /nowhere"}), "not a navigation"


@case
def behind_https_the_consoles_cookies_are_secure() -> None:
    """The proxy says the browser came in over HTTPS: the cookie never goes back in clear.

    All three ways in — the token in the address, a sign-in, and the first
    connection — set the same cookie, and all three mark it `Secure` then.
    """
    from ponos.web import server as web_server

    path, _ = _saved('\n[web]\nemail = "me@example.com"\npassword = "one I remember"\n')
    api = _Fresh(path)
    entry = web_server.sign_in(api.config, "tok")
    https = {"X-Forwarded-Proto": "https"}
    with _console(api, entry=entry) as console:
        signing = {"email": "me@example.com", "password": "one I remember"}
        _, headers, _ = _talk_to(console, "POST", "/api/login", signing, **https)
        assert headers["Set-Cookie"].endswith("; Secure"), headers["Set-Cookie"]
        _, headers, _ = _talk_to(console, "POST", "/api/login", signing)
        assert "Secure" not in headers["Set-Cookie"], "plain HTTP on loopback has no use for it"
        status, headers, _ = _talk_to(console, "GET", "/?token=tok", **https)
        assert status == 303 and "; Secure" in headers["Set-Cookie"]

    path, _ = _saved()
    with _console(_Fresh(path)) as console:
        claim = {"email": "me@example.com", "password": "one I remember"}
        status, headers, said = _talk_to(console, "POST", "/api/setup", claim, **https)
    # Through a proxy, and so from outside: refused without a code — and with
    # one, below, the cookie it leaves is a secure one.
    assert status == 403, said
    path, _ = _saved()
    with _console(_Fresh(path), code="ABCD-EFGH") as console:
        status, headers, said = _talk_to(
            console, "POST", "/api/setup", {**claim, "code": "ABCD-EFGH"}, **https
        )
    assert status == 200 and "; Secure" in headers["Set-Cookie"], said


@case
def twenty_wrong_passwords_sent_at_once_are_held_back_not_all_checked(state_home: Path) -> None:
    """A `time.sleep` per thread slowed nobody: twenty threads slept side by side.

    Counted before it is checked, an attempt leaves the address waiting while
    it is: of twenty sent together one is looked at, and the nineteen others are
    refused unseen. The right password waits too, then opens; ten failures in a
    row lock the address for a quarter of an hour, and another address is not
    concerned by any of it.
    """
    from concurrent.futures import ThreadPoolExecutor

    from ponos.web import attempts as web_attempts
    from ponos.web import server as web_server

    path, _ = _saved()
    api = _Fresh(path)
    entry = web_server.sign_in(
        _web_config(email="me@example.com", password="one I remember"), "tok"
    )
    wrong = {"email": "me@example.com", "password": "a guess"}
    right = {"email": "me@example.com", "password": "one I remember"}
    with _console(api, entry=entry) as console:
        # At once, as far as the count can tell: twenty connections opened
        # by a test do not all fit in a second on a loaded CI runner.
        frozen = console.attempts.clock()
        console.attempts.clock = lambda: frozen
        with ThreadPoolExecutor(max_workers=20) as pool:
            answers = list(
                pool.map(lambda _: _talk_to(console, "POST", "/api/login", wrong), range(20))
            )
        statuses = sorted(status for status, _, _ in answers)
        assert statuses == [401] + [429] * 19, statuses
        assert all(headers["Retry-After"] for status, headers, _ in answers if status == 429)
        status, _, _ = _talk_to(console, "POST", "/api/login", right)
        assert status == 429, "not even the right one, while the address waits"
        _time_passes(console, 1)
        status, headers, _ = _talk_to(console, "POST", "/api/login", right)
        assert status == 200 and f"{console.cookie}=" in headers["Set-Cookie"]

        for failures in range(1, web_attempts.LOCK_AFTER + 1):
            status, _, _ = _talk_to(console, "POST", "/api/login", wrong)
            assert status == 401, (failures, status)
            _time_passes(console, web_attempts.wait_after(failures) - 0.5)
            if failures < web_attempts.LOCK_AFTER:
                status, _, _ = _talk_to(console, "POST", "/api/login", right)
                assert status == 429, "each wait is longer than the last"
                _time_passes(console, 0.5)
        _time_passes(console, -web_attempts.LOCK_SECONDS + 60)
        status, _, said = _talk_to(console, "POST", "/api/login", right)
        assert status == 429 and "try again" in said["error"], "ten in a row: the lock"
        elsewhere = {"X-Forwarded-For": "203.0.113.9"}
        status, _, _ = _talk_to(console, "POST", "/api/login", right, **elsewhere)
        assert status == 200, "the lock is this address's, not everybody's"

    assert web_attempts.address_of("127.0.0.1", "198.51.100.1, 203.0.113.9") == "203.0.113.9", (
        "this machine — `tailscale serve` — is believed about the hop it appended"
    )
    assert web_attempts.address_of("::ffff:127.0.0.1", "203.0.113.9") == "203.0.113.9"
    assert web_attempts.address_of("8.8.4.4", "198.51.100.1") == "8.8.4.4", (
        "anybody else saying who they relay is not"
    )
    for peer in ("172.17.0.1", "10.0.1.7", "192.168.1.20", "fd00::1"):
        assert web_attempts.address_of(peer, "203.0.113.9") != "203.0.113.9", (
            f"{peer} is private, and nobody declared it a proxy"
        )
    traefik = web_attempts.proxies(["10.0.1.5", "not an address"])
    assert traefik == (ipaddress.ip_network("10.0.1.5/32"),), traefik
    assert web_attempts.address_of("10.0.1.5", "203.0.113.9", traefik) == "203.0.113.9", (
        "Traefik, declared, is believed"
    )
    assert web_attempts.address_of("10.0.1.7", "203.0.113.9", traefik) == "10.0.1.7", (
        "its neighbour on the same network is not"
    )
    assert web_attempts.address_of("127.0.0.1", "203.0.113.9", traefik) == "127.0.0.1", (
        "declaring Traefik replaces the default rather than adding to it"
    )
    assert web_attempts.address_of("2001:db8::1") == web_attempts.address_of("2001:db8::2"), (
        "one /64"
    )
    assert web_attempts.address_of("::ffff:192.0.2.7") == "192.0.2.7"


@case
def a_peer_nobody_declared_a_proxy_does_not_reset_its_count_by_changing_x_forwarded_for(
    state_home: Path,
) -> None:
    """A published Docker port, a neighbouring container, a LAN: private, not a proxy.

    Believed, any of them would announce a new address with every guess and
    never be made to wait. Here the console's own peer is loopback, so the
    proxies are declared as somebody else — and the count stays the peer's.
    """
    from ponos.web import server as web_server

    path, _ = _saved()
    api = _Fresh(path)
    api.config.web.trusted_proxies = ("10.0.1.5",)
    entry = web_server.sign_in(
        _web_config(email="me@example.com", password="one I remember"), "tok"
    )
    wrong = {"email": "me@example.com", "password": "a guess"}
    with _console(api, entry=entry) as console:
        frozen = console.attempts.clock()
        console.attempts.clock = lambda: frozen
        status, _, _ = _talk_to(
            console, "POST", "/api/login", wrong, **{"X-Forwarded-For": "10.0.0.1"}
        )
        assert status == 401, status
        for i in range(2, 12):
            status, _, _ = _talk_to(
                console, "POST", "/api/login", wrong, **{"X-Forwarded-For": f"10.0.{i}.{i}"}
            )
            assert status == 429, (i, status)


@case
def a_token_guessed_in_a_header_is_counted_and_the_consoles_cookie_is_not(state_home: Path) -> None:
    """A wrong token in the address or a header is a guess; a stale cookie is not.

    The cookie is what a console gave — a neighbouring one, at the same address,
    overwrites it — and counting it would lock out the browser that holds it.
    """
    path, _ = _saved()
    api = _Fresh(path)
    api.config.web.token = "tok"
    with _console(api) as console:
        for _ in range(5):
            status, _, _ = _talk_to(console, "GET", "/api/board", Cookie="ponos_token=another")
            assert status == 401
        status, _, _ = _talk_to(console, "GET", "/api/board", Authorization="Bearer nope")
        assert status == 401
        status, headers, _ = _talk_to(console, "GET", "/api/board", Authorization="Bearer tok")
        assert status == 429 and headers["Retry-After"], "the right token waits as well, unseen"
        status, _, _ = _talk_to(console, "GET", "/setup", Cookie="ponos_token=tok")
        assert status == 200, "the cookie the console gave still opens it"


@case
def a_sign_in_lasts_thirty_days_from_its_last_use_and_all_of_them_end_at_once(
    state_home: Path,
) -> None:
    """The cookie of a sign-in used to be good until the password changed: forever.

    It carries its date now, signed: refused past thirty days, renewed — a day
    at most after it was given — by any answer to a browser still using it,
    and every one of them refused at once by `service run --sign-out-everywhere`.
    """
    from ponos.web import server as web_server
    from ponos.web import sessions as web_sessions

    path, _ = _saved()
    api = _Fresh(path)
    entry = web_server.sign_in(
        _web_config(email="me@example.com", password="one I remember"), "tok"
    )
    assert entry is not None
    now = time.time()
    with _console(api, entry=entry) as console:

        def opened(cookie: str) -> tuple[int, HTTPMessage, dict[str, Any]]:
            return _talk_to(console, "GET", "/setup", Cookie=f"{console.cookie}={cookie}")

        status, headers, _ = opened(web_sessions.issue(entry.proof, now - 31 * 24 * 3600))
        assert status == 401, "a session left a month without a word is over"
        status, headers, _ = opened(web_sessions.issue(entry.proof, now - 2 * 24 * 3600))
        assert status == 200
        renewed = headers["Set-Cookie"]
        assert f"Max-Age={web_sessions.LIFETIME}" in renewed, renewed
        given = renewed.split("=", 1)[1].split(";", 1)[0]
        assert (web_sessions.issued(entry.proof, given) or 0) >= int(now), "renewed from today"
        status, headers, _ = opened(given)
        assert status == 200 and "Set-Cookie" not in headers, "and not again within the day"
        status, _, _ = opened(web_sessions.issue("another proof", now))
        assert status == 401, "a session of another password, or another console"

        status, _, _ = _talk_to(
            console,
            "POST",
            "/api/login",
            {"email": "me@example.com", "password": "one I remember"},
        )
        assert status == 200
        assert cli_main(["service", "run", "--sign-out-everywhere"]) == 0
        assert (state_home / "web" / "sessions").stat().st_mode & 0o077 == 0, "kept as the token is"
        status, _, _ = opened(given)
        assert status == 401, "signed out everywhere — the running console as well"
        status, _, _ = _talk_to(console, "GET", "/setup", Cookie="ponos_token=tok")
        assert status == 200, "the token is not a session, and still opens it"


@case
def a_password_kept_in_clear_becomes_its_digest_on_the_first_launch(vault_home: Path) -> None:
    """`secrets.env` held the password as it is typed; the vault keeps its digest.

    The installation from before is not asked anything: the launch moves the
    digest of that very value into the vault, the same password signs in, and
    the next launch has nothing to do. One the vault held in clear is digested
    the same way. The environment's is the unit's to keep.
    """
    from ponos import __main__ as ponos_main
    from ponos import passwords, vault_store
    from ponos.web import server as web_server

    path, _ = _saved('\n[web]\nemail = "me@example.com"\n')
    legacy = path.parent / "secrets.env"
    legacy.write_text(f"{C.WEB_PASSWORD_ENV}=one-I-remember\n", encoding="utf-8")
    said: list[str] = []
    with _environment(PONOS_CONFIG=str(path), PONOS_WEB_PASSWORD=None):
        ponos_main.secrets_out_of_config(said.append)
        kept = C.kept_secrets()[C.WEB_PASSWORD_ENV]
        assert passwords.is_digest(kept) and not legacy.exists()
        assert b"one-I-remember" not in vault_store.path().read_bytes()
        assert any(C.WEB_PASSWORD_ENV in line for line in said), said
        entry = web_server.sign_in(C.load(path), "tok")
        assert entry is not None and entry.digest == kept
        assert entry.opens("me@example.com", "one-I-remember"), "the same password signs in"
        said.clear()
        ponos_main.secrets_out_of_config(said.append)
        assert C.kept_secrets()[C.WEB_PASSWORD_ENV] == kept and not said, "once"

        vault_store.keep_own({C.WEB_PASSWORD_ENV: "one in clear"})
        ponos_main.secrets_out_of_config(said.append)
        assert any("scrypt digest" in line for line in said), said
        assert passwords.matches("one in clear", C.kept_secrets()[C.WEB_PASSWORD_ENV])

        C.edit(path, [("web", "password", "another I remember")])
        typed = C.kept_secrets()[C.WEB_PASSWORD_ENV]
        assert passwords.is_digest(typed) and passwords.matches("another I remember", typed), (
            "and one typed in the Settings is written as its digest from the start"
        )
    assert not passwords.matches("anything", "scrypt:1:1:1:broken:digest"), (
        "a broken digest is no way in"
    )


@case
def every_page_runs_only_its_own_scripts_and_every_answer_says_so(state_home: Path) -> None:
    """A Content-Security-Policy on the pages, and the headers that go with it.

    A page's inline lines are allowed by their hash and by nothing else, so the
    pages drawn here carry no `onsubmit=`; the API is served as something that
    runs nothing at all. HSTS only once a proxy says the browser came in over
    HTTPS — on plain HTTP it would be a promise nobody keeps.
    """
    import base64
    import hashlib

    from ponos.web import server as web_server

    for page in (web_server.GATE, web_server.SIGN_IN):
        assert " onsubmit=" not in page and " onclick=" not in page, "an inline handler has no hash"
    path, _ = _saved()
    api = _Fresh(path)
    entry = web_server.sign_in(
        _web_config(email="me@example.com", password="one I remember"), "tok"
    )
    with _console(api, entry=entry) as console:
        status, headers, said = _talk_to(console, "GET", "/")
        assert status == 401
        policy = headers["Content-Security-Policy"]
        found = re.search(r"<script>(.*?)</script>", said["_raw"], re.S)
        assert found is not None, said["_raw"]
        script = found.group(1)
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        assert f"'sha256-{digest}'" in policy, policy
        assert "unsafe-inline" not in policy and "frame-ancestors 'none'" in policy
        assert headers["Cross-Origin-Opener-Policy"] == "same-origin"
        assert headers["Cross-Origin-Resource-Policy"] == "same-origin"
        assert "microphone=(self)" in headers["Permissions-Policy"]
        assert "Strict-Transport-Security" not in headers

        status, headers, said = _talk_to(console, "GET", "/", Cookie="ponos_token=tok")
        assert status in (200, 303), status
        status, headers, said = _talk_to(console, "GET", "/setup", Cookie="ponos_token=tok")
        policy = headers["Content-Security-Policy"]
        scripts = policy.split("script-src ", 1)[1].split(";", 1)[0]
        assert "unsafe" not in scripts and "'sha256-" in scripts, (
            "the theme, before the first paint"
        )
        assert "style-src 'self' 'unsafe-inline'" in policy, "the bundle writes its own styles"

        status, headers, _ = _talk_to(
            console,
            "GET",
            "/api/board",
            Cookie="ponos_token=tok",
            **{"X-Forwarded-Proto": "https"},
        )
        assert headers["Content-Security-Policy"] == web_server.LOCKED_POLICY
        assert headers["Strict-Transport-Security"].startswith("max-age=")
        status, headers, _ = _talk_to(console, "GET", "/sw.js")
        assert headers["Content-Security-Policy"] == web_server.WORKER_POLICY, (
            "a worker that fetches"
        )


@case
def a_file_beside_the_static_folder_is_not_one_of_its_files() -> None:
    """`static-old/` begins with `static`: a prefix let it through, `is_relative_to` does not."""
    from ponos.web import server as web_server

    with tempfile.TemporaryDirectory() as directory, _state_home():
        root = Path(directory).resolve()
        (root / "static").mkdir()
        (root / "static" / "kept.txt").write_text("ours", encoding="utf-8")
        (root / "static-old").mkdir()
        (root / "static-old" / "secret.txt").write_text("not ours", encoding="utf-8")
        original = web_server.STATIC
        web_server.STATIC = root / "static"
        try:
            path, _ = _saved()
            with _console(_Fresh(path)) as console:
                status, _, _ = _talk_to(console, "GET", "/static/kept.txt")
                assert status == 200
                status, _, said = _talk_to(console, "GET", "/static/../static-old/secret.txt")
                assert status == 404 and "not ours" not in json.dumps(said), said
        finally:
            web_server.STATIC = original


@case
def a_repository_named_on_a_project_page_is_checked_before_a_command_sees_it() -> None:
    """A project page is anybody's who edits the board, and its name reaches `gh`.

    `owner/name`, in GitHub's alphabet, or nothing is run at all; and `--`
    before it all the same, so that past it nothing is read as an option.
    """
    for name in ("SalvadorCardona/ponos", "hermez-agency/react-data-form", "a/b.c_d-e"):
        assert git_module.is_repository(name), name
    for name in (
        "--upload-pack=touch/x",
        "owner",
        "a/b/c",
        "owner/..",
        "-o/name",
        "owner/name; rm",
        "https://evil.example/owner/name",
        "owner/na me",
    ):
        assert not git_module.is_repository(name), name

    ran: list[list[str]] = []
    original_run, original_which = git_module.run, shutil.which

    def run(command: list[str], **_: Any) -> git_module.Result:
        ran.append(command)
        return git_module.Result(0, "", "")

    git_module.run = run  # type: ignore[assignment]  # a double: what would run is kept
    shutil.which = lambda name, *_, **__: "/usr/bin/" + name  # type: ignore[assignment]  # a double
    try:
        with tempfile.TemporaryDirectory() as directory:
            try:
                git_module.clone("--upload-pack=touch /tmp/x/y", Path(directory) / "y")
            except git_module.GitError as error:
                assert "not a GitHub repository name" in str(error)
            else:
                raise AssertionError("cloned a name that is an option")
            assert ran == [], "and nothing ran"
            git_module.clone("owner/name", Path(directory) / "name")
            assert ran[-1][:4] == ["gh", "repo", "clone", "--"], ran
            assert git_module.current_name("--json/x") == "" and len(ran) == 1
            git_module.current_name("owner/name")
            assert ran[-1][-2:] == ["--", "owner/name"], ran
    finally:
        git_module.run, shutil.which = original_run, original_which


@case
def two_consoles_on_two_ports_of_one_address_keep_their_cookies_apart(state_home: Path) -> None:
    """A browser keeps one cookie per name and per host, whatever the port.

    The demo on 8791 and the real console on 8787 both answer at 127.0.0.1: under
    one name, opening the one put its token where the other kept its own, and
    the real one asked for the password again. The name carries the port; the
    name of before is still read, for the session a browser holds since then,
    and given again under the new one.
    """
    from ponos.web import app as web_app
    from ponos.web import server as web_server

    assert web_server.cookie_name(8787) == "ponos_token_8787"
    assert web_server.cookie_name(8791) != web_server.cookie_name(8787)

    apis = [_Fresh(_saved()[0]), _Fresh(_saved()[0])]
    consoles = [
        web_app.Console(("127.0.0.1", 0), api, secret)  # type: ignore[arg-type]  # a double
        for api, secret in zip(apis, ("one", "two"), strict=True)
    ]
    for console in consoles:
        threading.Thread(target=console.serve_forever, daemon=True).start()
    try:
        jar = []
        for console, secret in zip(consoles, ("one", "two"), strict=True):
            status, headers, _ = _talk_to(console, "GET", f"/?token={secret}")
            assert status == 303, status
            given = headers["Set-Cookie"].split(";", 1)[0]
            assert given == f"{web_server.cookie_name(console.server_address[1])}={secret}", given
            jar.append(given)
        for console in consoles:
            status, _, _ = _talk_to(console, "GET", "/setup", Cookie="; ".join(jar))
            assert status == 200, "both still open, with the cookies of both"

        first = consoles[0]
        status, headers, _ = _talk_to(first, "GET", "/setup", Cookie="ponos_token=one")
        assert status == 200, "the cookie of before still opens the console"
        assert headers["Set-Cookie"].startswith(
            f"{web_server.cookie_name(first.server_address[1])}=one;"
        ), "and is given again under its new name"
        status, _, _ = _talk_to(first, "GET", "/setup", Cookie=f"ponos_token=two; {jar[0]}")
        assert status == 200, "the console's own cookie first, before a neighbour's old one"
    finally:
        for console in consoles:
            console.shutdown()
            console.server_close()


# What the fake `claude` of a conversation does: what the assistant would do to
# create a project, with nothing but what its session was given.
_CREATES_A_PROJECT = """\
import json, os, sys, urllib.request

prompt = sys.stdin.read()
seen = {"environment": dict(os.environ), "prompt": prompt}
if "--mcp-config" in sys.argv:
    path = sys.argv[sys.argv.index("--mcp-config") + 1]
    server = json.load(open(path))["mcpServers"]["ponos-console"]
    seen.update(server=server, config=path)
    call = {"name": "create_project", "arguments": {"name": "Depuis la conversation"}}
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": call}
    request = urllib.request.Request(
        server["url"], json.dumps(body).encode(), {**server["headers"], "Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=10) as answer:
        seen["answer"] = json.load(answer)
open(SEEN, "w").write(json.dumps(seen))
print(json.dumps({"type": "result", "result": "done", "session_id": "s"}))
"""


@case
def a_conversation_creates_a_project_without_the_consoles_token() -> None:
    """Online, the token is a variable no session is given: the turn brings a key of its own."""
    from support import _board, _ideas_api

    from ponos.web import console as web_console
    from ponos.web import oauth as web_oauth

    with _board() as board, tempfile.TemporaryDirectory() as directory:
        home = Path(directory)
        seen = home / "seen.json"
        claude = home / "claude"
        claude.write_text(
            f"#!{sys.executable}\nSEEN = {str(seen)!r}\n{_CREATES_A_PROJECT}", encoding="utf-8"
        )
        claude.chmod(0o755)
        previous = {name: os.environ.get(name) for name in ("PATH", "PONOS_WEB_TOKEN")}
        os.environ["PATH"] = f"{home}{os.pathsep}{previous['PATH']}"
        os.environ["PONOS_WEB_TOKEN"] = "tok"
        try:
            api = _ideas_api(board)
            api._config.web.token = "tok"
            api._config.runner.workspace_root = home
            api.chat = web_console.Chats(api._config, lambda kind, **said: None)
            with _console(api):
                chat = api.chat.create()
                chat.send("Crée un projet")
                deadline = time.monotonic() + 30
                while chat.busy and time.monotonic() < deadline:
                    time.sleep(0.05)
            got = json.loads(seen.read_text(encoding="utf-8"))
            assert "PONOS_WEB_TOKEN" not in got["environment"]
            assert "tok" not in got["environment"].values()
            assert not got["answer"]["result"]["isError"], got["answer"]
            assert "Depuis la conversation" in [p["name"] for p in api.projects().values()]
            assert "ponos-console" in got["prompt"] and got["server"]["url"] in got["prompt"]
            key = got["server"]["headers"]["Authorization"].removeprefix("Bearer ")
            assert key != "tok" and key not in got["prompt"]
            assert web_oauth.check(key) is None, "the key ends with the turn"
            assert not Path(got["config"]).exists() and not web_oauth.clients()
        finally:
            for name, value in previous.items():
                if value is None:
                    os.environ.pop(name, None)
                else:
                    os.environ[name] = value


@case
def a_session_is_not_handed_a_token_the_console_would_refuse(state_home: Path) -> None:
    """`--print-token` without the variable the console runs on: an error, not a new secret."""
    from ponos import session
    from ponos.web import api as web_api
    from ponos.web import app as web_app
    from ponos.web import server as web_server

    class Watched:
        def watch(self) -> None:
            pass

        def stop(self) -> None:
            pass

    class Api:
        def __init__(self, config: C.Config) -> None:
            self.upgrade = self.planned = self.watch = Watched()

        def hold_schedules(self) -> None:
            pass

    class Console:
        server_address = ("127.0.0.1", 8787)

        def __init__(self, *arguments: object) -> None:
            pass

        def serve_forever(self) -> None:
            raise KeyboardInterrupt

        def server_close(self) -> None:
            pass

    path, _ = _saved()

    def print_token(environment: dict[str, str]) -> subprocess.CompletedProcess[str]:
        source = str(Path(web_server.__file__).resolve().parents[2])
        return subprocess.run(
            [sys.executable, "-m", "ponos", "service", "run", "--print-token"],
            env={**environment, "PONOS_CONFIG": str(path), "PYTHONPATH": source},
            capture_output=True,
            text=True,
            timeout=60,
        )

    def serve() -> None:
        original = web_api.Api, web_app.Console
        web_api.Api, web_app.Console = Api, Console  # type: ignore[assignment,misc]
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                assert web_server.serve(C.load(path)) == 0
        finally:
            web_api.Api, web_app.Console = original  # type: ignore[misc]

    previous = os.environ.get("PONOS_WEB_TOKEN")
    os.environ["PONOS_WEB_TOKEN"] = "the-token-of-the-container"
    try:
        serve()
        said = print_token(dict(os.environ))
        assert said.stdout.strip() == "the-token-of-the-container", said.stderr
        said = print_token(session.inheritable(os.environ))
        assert said.returncode == 1 and not said.stdout, (said.stdout, said.stderr)
        assert "PONOS_WEB_TOKEN" in said.stderr, said.stderr
        assert not web_server.token_path().exists(), "no file written"

        # Started again without the variable, the console opens with a token of
        # its own, and that one is told.
        del os.environ["PONOS_WEB_TOKEN"]
        serve()
        said = print_token(session.inheritable(os.environ))
        assert said.returncode == 0, said.stderr
        assert said.stdout.strip() == web_server.token_path().read_text().strip()
    finally:
        if previous is None:
            os.environ.pop("PONOS_WEB_TOKEN", None)
        else:
            os.environ["PONOS_WEB_TOKEN"] = previous
