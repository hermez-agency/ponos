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
from ponos import machine, profiles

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


# -- through the door -----------------------------------------------------------------


@contextmanager
def _door(
    address: str = "127.0.0.1", **machine_table: Any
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
