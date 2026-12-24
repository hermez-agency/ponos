"""`machine.py` and its doors: who may open the desktop and the shell, and what they relay."""

from __future__ import annotations

import socket
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any

from support import _board, _environment, _file_config, _ideas_api, case

from ponos import config as C
from ponos import machine, profiles, question, voice

if TYPE_CHECKING:
    from starlette.testclient import TestClient

    from ponos.web import app as web_app


@case
def the_doors_open_to_this_machine_and_the_tailnet_only() -> None:
    assert machine.private("127.0.0.1") and machine.private("::1")
    assert machine.private("::ffff:127.0.0.1")
    assert machine.private("100.101.102.103") and machine.private("fd7a:115c:a1e0::1")
    for outside in ("192.168.1.10", "172.17.0.1", "8.8.8.8", "2001:db8::1", "testclient", ""):
        assert not machine.private(outside), outside
    assert machine.private("192.168.1.10", ["192.168.1.0/24"])
    assert not machine.private("192.168.2.10", ["192.168.1.0/24", "not a network"])


@case
def a_proxy_on_loopback_says_who_it_relays_and_nobody_else_does() -> None:
    # `tailscale serve` relays to loopback, and says the tailnet address it came from.
    assert machine.client("127.0.0.1", "100.64.0.7") == "100.64.0.7"
    # A public proxy in front of loopback says a public address: the doors stay shut.
    assert not machine.private(machine.client("127.0.0.1", "203.0.113.9"))
    # Anybody else saying it is not believed.
    assert machine.client("203.0.113.9", "127.0.0.1") == "203.0.113.9"
    assert machine.client("::ffff:100.64.0.7") == "100.64.0.7"


@case
def the_second_factor_is_rfc_6238_and_a_code_is_taken_once() -> None:
    # RFC 6238's SHA-1 vector, "12345678901234567890" in base32: 94287082 at 59 s, on six digits.
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    assert machine.code_at(secret, 1) == "287082"
    factor = machine.Factor()
    assert factor.check(secret, "287 082", now=59)
    assert not factor.check(secret, "287082", now=59), "used once already"
    assert not factor.check(secret, machine.code_at(secret, 1), now=61), "nor a step before it"
    assert factor.check(secret, machine.code_at(secret, 3), now=61 + 30), "the next step's side"
    assert not factor.check(secret, "12345", now=59) and not factor.check("", "287082", now=59)
    assert not factor.check("not base32!", "287082", now=59)
    fresh = machine.new_secret()
    assert len(fresh) == 32 and machine.Factor().check(
        fresh, machine.code_at(fresh, 100), now=100 * 30
    )
    assert machine.uri(fresh, "salva@example.com").startswith(
        f"otpauth://totp/Ponos:salva%40example.com?secret={fresh}&issuer=Ponos"
    )


@case
def a_pass_opens_one_door_once_within_its_minute() -> None:
    passes = machine.Passes()
    given = passes.issue(machine.TERMINAL, "salva@example.com", now=0)
    assert passes.redeem(given, machine.DESKTOP, now=1) is None, "the other door"
    assert passes.redeem(given, machine.TERMINAL, now=1) is None, "spent by the wrong door"
    given = passes.issue(machine.TERMINAL, "salva@example.com", now=0)
    spent = passes.redeem(given, machine.TERMINAL, now=59)
    assert spent is not None and spent.who == "salva@example.com"
    assert passes.redeem(given, machine.TERMINAL, now=59) is None, "once"
    late = passes.issue(machine.DESKTOP, "x", now=0)
    assert passes.redeem(late, machine.DESKTOP, now=61) is None
    assert passes.redeem("", machine.DESKTOP) is None


@case
def every_opening_is_written_down_newest_first(state_home: Path) -> None:
    machine.record(machine.TERMINAL, "salva@example.com", "127.0.0.1")
    machine.record(machine.DESKTOP, "token", "100.64.0.7", "hermez")
    found = machine.openings()
    assert [(row["door"], row["who"], row["profile"]) for row in found] == [
        ("desktop", "token", "hermez"),
        ("terminal", "salva@example.com", ""),
    ]
    assert found[0]["address"] == "100.64.0.7" and found[0]["at"]


@case
def the_table_says_the_desktop_and_the_networks_and_the_container_finds_its_screen() -> None:
    config = _file_config('[machine]\ndesktop = "127.0.0.1:5999"\nnetworks = ["10.0.0.0/8"]\n')
    assert config.machine.desktop == "127.0.0.1:5999"
    assert config.machine.networks == ("10.0.0.0/8",)
    assert machine.desktop_address(config) == ("127.0.0.1", 5999)
    try:
        _file_config('[machine]\nnetworks = ["the office"]\n')
    except C.ConfigError as error:
        assert "the office" in str(error)
    else:
        raise AssertionError("a network that is none is refused")
    with _environment(PONOS_CONTAINER="1", DISPLAY=":1"):
        assert C.default_desktop() == "127.0.0.1:5901"
    with _environment(PONOS_CONTAINER=None, DISPLAY=":1"):
        assert C.default_desktop() == ""
    assert machine.desktop_address(_file_config("")) is None


@case
def a_profile_held_long_by_a_person_is_given_back(state_home: Path) -> None:
    assert profiles.take(["cardona"], who="salva@example.com") == []
    assert profiles.take(["hermez"], "T-1") == []
    assert machine.expire(datetime.now(UTC) + timedelta(hours=1)) == []
    assert machine.expire(datetime.now(UTC) + timedelta(hours=machine.PERSON_HOURS + 1)) == [
        "cardona"
    ]
    assert set(profiles.holds()) == {"hermez"}, "a session's hold is not the page's to end"


@case
def a_person_holds_a_profile_for_a_ticket_and_no_session_ends_it(state_home: Path) -> None:
    assert profiles.take(["hermez"], "T-1", who="salva@example.com") == []
    hold = profiles.holds()["hermez"]
    assert (hold.holder, hold.ticket, hold.who) == (profiles.PERSON, "T-1", "salva@example.com")
    assert profiles.take(["hermez"], "T-1") == ["hermez"], "no session opens it meanwhile"
    assert profiles.take(["hermez"], "T-2", who="remy@example.com") == ["hermez"]
    assert profiles.held_by("T-1") == (), "the ticket's session is not given it"
    assert profiles.release("T-1") == [] and profiles.sweep(set()) == []
    assert profiles.take(["hermez"], "T-3", who="salva@example.com") == [], "theirs still"
    assert profiles.holds()["hermez"].ticket == "T-3"
    assert machine.unblocking("T-3") == machine.Unblocking("T-3", "hermez", "salva@example.com")
    assert machine.unblocking("T-1") is None


@case
def a_profile_whose_panel_was_closed_is_given_back_after_the_delay(state_home: Path) -> None:
    assert profiles.take(["hermez"], "T-1", who="salva@example.com") == []
    assert profiles.take(["cardona"], "T-2", who="salva@example.com") == []
    machine.keep("hermez", now=0)
    machine.keep("cardona", now=10 * 60)
    assert machine.lapsed(15, now=14 * 60) == []
    assert machine.lapsed(15, now=16 * 60) == ["hermez"]
    assert set(profiles.holds()) == {"cardona"}, "the other panel is still heard of"
    machine.keep("cardona", now=20 * 60)
    assert machine.lapsed(15, now=30 * 60) == []
    profiles.release(profile="cardona")  # its window's ×, or « Give back »
    assert machine.lapsed(15, now=100 * 60) == [], "forgotten, not given back twice"


@case
def a_window_opened_by_hand_leaves_by_the_sessions_proxy() -> None:
    # compose.yaml gives Playwright MCP Tailscale's SOCKS server: a window a person
    # opens on the same profile must leave by the same address.
    assert machine.proxied({}) == []
    assert machine.proxied({"PLAYWRIGHT_MCP_PROXY_SERVER": "  "}) == []
    assert machine.proxied({"PLAYWRIGHT_MCP_PROXY_SERVER": "socks5://tailscale:1055"}) == [
        "--proxy-server=socks5://tailscale:1055",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ]


# -- through the door -----------------------------------------------------------------


@contextmanager
def _door(
    address: str = "127.0.0.1", browsers: C.Browsers | None = None, **machine_table: Any
) -> Iterator[tuple[web_app.Console, TestClient]]:
    from starlette.testclient import TestClient

    from ponos.web import app as web_app

    with _board() as board:
        api = _ideas_api(board)
        api._config = C.Config(
            board=api.config.board,
            runner=api.config.runner,
            path=Path("/nowhere/config.toml"),
            web=C.Web(),
            machine=C.Machine(**machine_table),
            browsers=browsers or C.Browsers(),
        )
        console = web_app.Console(("127.0.0.1", 0), api, "tok")
        client = TestClient(
            console.app,
            base_url="http://127.0.0.1",
            client=(address, 50000),
            headers={"X-Ponos": "1", "Cookie": f"{console.cookie}=tok"},
        )
        try:
            yield console, client
        finally:
            client.close()
            console.server_close()


ORIGIN = {"Origin": "http://127.0.0.1"}


def _refused(client: TestClient, url: str, headers: dict[str, str] | None = None) -> None:
    from starlette.websockets import WebSocketDisconnect

    try:
        with client.websocket_connect(
            f"ws://127.0.0.1{url}", headers=ORIGIN if headers is None else headers
        ):
            pass
    except WebSocketDisconnect as closed:
        assert closed.code == 1008, closed.code
    else:
        raise AssertionError(f"{url} opened")


@case
def the_terminal_is_a_shell_for_a_confirmed_door_once(state_home: Path) -> None:
    with _environment(SHELL="/bin/sh"), _door() as (_, client):
        drawn = client.get("/api/machine").json()
        assert drawn["reachable"] and drawn["terminal"] and not drawn["desktop"], drawn
        assert drawn["second_factor"] is False and drawn["openings"] == []

        _refused(client, "/api/machine/terminal?pass=made-up")
        given = client.post("/api/machine/open", json={"door": "terminal"}).json()["pass"]
        _refused(client, f"/api/machine/terminal?pass={given}", headers={})  # no Origin
        given = client.post("/api/machine/open", json={"door": "terminal"}).json()["pass"]
        _refused(
            client, f"/api/machine/terminal?pass={given}", headers={"Origin": "https://evil.test"}
        )
        given = client.post("/api/machine/open", json={"door": "terminal"}).json()["pass"]
        with client.websocket_connect(
            f"ws://127.0.0.1/api/machine/terminal?pass={given}&columns=100&rows=30", headers=ORIGIN
        ) as terminal:
            terminal.send_text('{"resize": [120, 40]}')
            terminal.send_bytes(b"stty size; echo ponos-$((40 + 2))\n")
            said = b""
            while b"ponos-42" not in said.replace(b"ponos-$((40 + 2))", b""):
                said += terminal.receive_bytes()
            assert b"40 120" in said, said
            terminal.send_bytes(b"exit\n")
        _refused(client, f"/api/machine/terminal?pass={given}")  # spent

        openings = client.get("/api/machine").json()["openings"]
        assert len(openings) == 3 and {row["who"] for row in openings} == {"token"}
        assert {row["address"] for row in openings} == {"127.0.0.1"}

        assert client.post("/api/machine/open", json={"door": "desktop"}).status_code == 409
        assert client.post("/api/machine/open", json={"door": "nothing"}).status_code == 400


@case
def nothing_opens_from_outside_the_tailnet(state_home: Path) -> None:
    with _door("192.168.1.10") as (console, client):
        assert client.get("/api/machine").json()["reachable"] is False
        refused = client.post("/api/machine/open", json={"door": "terminal"})
        assert refused.status_code == 403 and "192.168.1.10" in refused.json()["error"]
        given = console.passes.issue(machine.TERMINAL, "token")
        _refused(client, f"/api/machine/terminal?pass={given}")
        assert machine.openings() == []
    with _door("192.168.1.10", networks=("192.168.1.0/24",)) as (_, client):
        assert client.get("/api/machine").json()["reachable"] is True


@case
def the_second_factor_is_asked_before_a_door_opens(state_home: Path) -> None:
    secret = machine.new_secret()
    with _door(second_factor=secret) as (_, client):
        assert client.get("/api/machine").json()["second_factor"] is True
        wrong = client.post("/api/machine/open", json={"door": "terminal", "code": "000000"})
        assert wrong.status_code == 403
        import time

        code = machine.code_at(secret, int(time.time() // machine.STEP))
        right = client.post("/api/machine/open", json={"door": "terminal", "code": code})
        assert right.status_code == 200 and right.json()["pass"]
        again = client.post("/api/machine/open", json={"door": "terminal", "code": code})
        assert again.status_code == 403, "a code is good once"


@case
def the_desktop_is_relayed_to_the_vnc_server_as_it_is(state_home: Path) -> None:
    server = socket.create_server(("127.0.0.1", 0))
    port = server.getsockname()[1]

    def vnc() -> None:
        connection, _ = server.accept()
        with connection:
            connection.sendall(b"RFB 003.008\n")
            while data := connection.recv(1024):
                connection.sendall(data.upper())

    threading.Thread(target=vnc, daemon=True).start()
    try:
        with _door(desktop=f"127.0.0.1:{port}") as (_, client):
            assert client.get("/api/machine").json()["desktop"] is True
            given = client.post("/api/machine/open", json={"door": "desktop"}).json()["pass"]
            with client.websocket_connect(
                f"ws://127.0.0.1/api/machine/desktop?pass={given}",
                headers=ORIGIN,
                subprotocols=["binary"],
            ) as desktop:
                assert desktop.accepted_subprotocol == "binary"
                assert desktop.receive_bytes() == b"RFB 003.008\n"
                desktop.send_bytes(b"rfb 003.008\n")
                assert desktop.receive_bytes() == b"RFB 003.008\n"
            assert machine.openings()[0]["door"] == "desktop"
    finally:
        server.close()


@case
def a_reader_or_a_member_never_reaches_the_machine(state_home: Path) -> None:
    from ponos.web import app as web_app

    assert web_app.needed("GET", "/api/machine") == "admin"
    assert web_app.needed("POST", "/api/machine/open") == "admin"
    assert web_app.needed("POST", "/api/machine/profiles/cardona/release") == "admin"
    with _door() as (_, client):
        client.headers["Cookie"] = "nothing=here"
        assert client.get("/api/machine").status_code == 401
        _refused(client, "/api/machine/terminal?pass=x")
        _refused(client, "/api/other")


# -- « Unblock on the machine » --------------------------------------------------------

STOPPED = (
    "J'ai ouvert LinkedIn.\nDONE: nothing\nWHY: LinkedIn demande un CAPTCHA\n"
    "CATEGORY: browser\nPROFILE: hermez\nURL: <https://www.linkedin.com/checkpoint/x>\n"
    "QUESTION: Passe le CAPTCHA sur la machine, puis réponds « fait ».\nMODE: free\n"
    "RESULT: blocked — un CAPTCHA"
)

# A Chromium that writes down how it was started, and stays open until it is
# closed — a second one hands its address to the first and exits, as Chromium does.
# `started` is written last: a case closes the window as soon as it reads it, and a
# SIGTERM that came before the `trap` would end the shell without a word.
CHROMIUM = """#!/bin/sh
here="$(dirname "$0")"
say() { printf '%s\\n' "$@" > "$here/started"; }
if [ -e "$here/running" ]; then say "$@"; exit 0; fi
trap 'rm -f "$here/running"; echo closed > "$here/closed"; exit 0' TERM
touch "$here/running"
say "$@"
printf '%s' "$TMPDIR" > "$here/tmpdir"
while :; do sleep 0.1; done
"""


@contextmanager
def _unblockable(tmp: Path) -> Iterator[tuple[web_app.Console, TestClient, str]]:
    """A console with a desktop, the hermez profile, a fake Chromium, and a ticket a CAPTCHA stopped."""
    settings = C.BoardNames()
    program = tmp / "bin" / "chromium"
    program.parent.mkdir(parents=True)
    program.write_text(CHROMIUM)
    program.chmod(0o755)
    browsers = C.Browsers(
        profiles={"hermez": C.BrowserProfile("hermez", tmp / "profiles" / "hermez")}
    )
    asked = question.parse(STOPPED)
    assert asked is not None
    said = voice.Voice("fr")
    report = said.report(said.verdict("blocked", asked.done), *said.question(asked))
    with (
        _environment(PATH=f"{program.parent}:/usr/bin:/bin"),
        _door(desktop="127.0.0.1:5999", browsers=browsers) as (console, client),
    ):
        board = console.api.runner.client
        blocked = board.create_row(
            "tickets", "Commenter sur LinkedIn", {"statut": settings.state("blocked")}
        )
        board.comment(blocked, report)
        try:
            yield console, client, blocked
        finally:
            machine.give_back("hermez")


def _waited(path: Path) -> str:
    import time

    for _ in range(100):
        if path.exists() and path.read_text():
            return path.read_text()
        time.sleep(0.05)
    raise AssertionError(f"{path.name} never came")


@case
def unblocking_on_the_machine_opens_the_profile_at_the_page_and_done_makes_it_ready(
    state_home: Path,
) -> None:
    import tempfile

    tmp = Path(tempfile.mkdtemp())
    with _unblockable(tmp) as (console, client, blocked):
        opened = client.post(f"/api/machine/unblock/{blocked}", json={})
        assert opened.status_code == 200, opened.text
        given = opened.json()
        assert given["profile"] == "hermez" and given["pass"]
        assert given["url"] == "https://www.linkedin.com/checkpoint/x"
        assert given["reason"] == "LinkedIn demande un CAPTCHA"
        assert given["ask"].startswith("Passe le CAPTCHA") and given["minutes"] == 15
        started = _waited(tmp / "bin" / "started").split()
        assert started[-1] == "https://www.linkedin.com/checkpoint/x", started
        assert f"--user-data-dir={tmp / 'profiles' / 'hermez'}" in started
        assert _waited(tmp / "bin" / "tmpdir") == str(profiles.short_tmp("hermez"))
        assert profiles.short_tmp("hermez").is_dir()
        hold = profiles.holds()["hermez"]
        assert (hold.holder, hold.ticket) == (profiles.PERSON, blocked)
        assert profiles.take(["hermez"], blocked) == ["hermez"], "no session while you hold it"
        assert machine.openings()[0]["profile"] == "hermez"

        assert client.post(f"/api/machine/unblock/{blocked}/keep").json() == {"ok": True}
        again = client.post(f"/api/machine/unblock/{blocked}", json={})
        assert again.status_code == 200, "the panel reopened: the same profile, still yours"

        done = client.post(f"/api/machine/unblock/{blocked}/done")
        assert done.status_code == 200, done.text
        assert done.json()["column"] == "ready"
        assert _waited(tmp / "bin" / "closed").strip() == "closed", "Chromium closed properly"
        assert not profiles.short_tmp("hermez").exists(), "nothing left of it in /tmp"
        assert profiles.holds() == {}
        said = console.api.runner.client.comments(blocked)[-1].text
        assert "Débloqué sur la machine" in said or "Unblocked on the machine" in said, said
        assert console.api.outbox.marks()[blocked].column == "ready"
        gone = client.post(f"/api/machine/unblock/{blocked}/keep")
        assert gone.status_code == 404


@case
def cancelling_gives_the_profile_back_and_the_ticket_stays_blocked(state_home: Path) -> None:
    import tempfile

    tmp = Path(tempfile.mkdtemp())
    with _unblockable(tmp) as (console, client, blocked):
        # A busy machine, made on purpose: the fake's one program before its loop is slow.
        slow = tmp / "bin" / "touch"
        slow.write_text('#!/bin/sh\nsleep 0.5\nexec /usr/bin/touch "$@"\n')
        slow.chmod(0o755)
        comments = len(console.api.runner.client.comments(blocked))
        assert client.post(f"/api/machine/unblock/{blocked}", json={}).status_code == 200
        window = machine._windows["hermez"]
        _waited(tmp / "bin" / "started")
        assert client.post(f"/api/machine/unblock/{blocked}/cancel").json() == {"ok": True}
        assert window.poll() is not None, "cancelled, the window is closed"
        assert _waited(tmp / "bin" / "closed").strip() == "closed"
        assert profiles.holds() == {}
        assert len(console.api.runner.client.comments(blocked)) == comments, "nothing said"
        assert blocked not in console.api.outbox.marks(), "not moved"


@case
def only_a_ticket_a_browser_page_stopped_is_unblocked_on_the_machine(state_home: Path) -> None:
    import tempfile

    tmp = Path(tempfile.mkdtemp())
    settings = C.BoardNames()
    with _unblockable(tmp) as (console, client, blocked):
        other = console.api.runner.client.create_row(
            "tickets", "Installer Tailscale", {"statut": settings.state("blocked")}
        )
        console.api.runner.client.comment(
            other,
            f"{voice.MARKS['blocked']} Bloqué\nAction manuelle requise : il faut l'installer",
        )
        refused = client.post(f"/api/machine/unblock/{other}", json={})
        assert refused.status_code == 400 and "browser" in refused.json()["error"]
        assert profiles.holds() == {}
    with _door("192.168.1.10", desktop="127.0.0.1:5999") as (_, client):
        assert client.post(f"/api/machine/unblock/{blocked}", json={}).status_code == 403
    from ponos.web import app as web_app

    assert web_app.needed("POST", f"/api/machine/unblock/{blocked}/done") == "admin"
