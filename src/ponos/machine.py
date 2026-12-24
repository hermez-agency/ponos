"""The Machine page's two doors: the container's desktop and a shell in it, from the console.

Either is the whole machine — the vault's keys on disk, the clones, the browser
profiles signed in to Salvador's and Rémy's accounts. So a door is opened by
more than the console's ordinary way in, four locks in a row:

- **An admin.** A member works the board; the machine is not the board.
- **From this machine or the tailnet.** The address the request comes from —
  the peer, or what a proxy on loopback says it relays, as `tailscale serve`
  does — is loopback, Tailscale's (100.64.0.0/10, fd7a:115c:a1e0::/48), or a
  network `[machine] networks` names. Never through Funnel, which is the
  public Internet. A console published on a domain answers everything else
  but these two doors: a password guessed there is not a shell.
- **Asked for, once, on purpose.** The page confirms before it opens a door,
  with the TOTP code of `[machine] second_factor` when there is one; what that
  confirmation gets back is a pass for one door, good for a minute and once
  (`Passes`), which the WebSocket must carry. A WebSocket is not covered by the
  guard's header — a browser opens one from any page, cookie attached — so the
  pass and the `Origin` are what tell the console's page from another site's.
- **Written down.** Every opening is a row of `machine_openings` in ponos.db:
  who, when, which door, from where. The page shows the latest.

The desktop is the container's screen as Xvnc serves it on its loopback; the
console relays the page's WebSocket to it itself — websockify's job, behind
the console's door — so that no VNC port, and no noVNC page, ever has to be
published. The shell is a pseudo-terminal the console starts for the
WebSocket, and ends with it.

The profile shortcuts open a browser profile on that desktop as a person:
through its reservation (profiles.py), so a session never meets a Chromium a
person left open on its profile, and a person never opens one under a
session's feet. The window closed, the profile is given back; one left open is
given back after `PERSON_HOURS` by the next look at the page.

**Unblocking a ticket** is the same, from the ticket a page stopped (a
CAPTCHA, a sign-in): its profile is taken for the person, for that ticket,
and opened at the page's address. The panel that shows the desktop beside it
says it is still open, every minute (`keep`); « I'm done » closes the window
and gives the profile back, and the ticket goes back to work. A panel closed
without either leaves the window open on nobody's screen, and the sessions
waiting for its profile: so a profile not heard of for `[machine]
unblock_minutes` is given back (`lapsed`), and the ticket stays blocked.
Watched here, in the console that opened the window and can close it.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import logging
import os
import secrets
import shutil
import signal
import struct
import subprocess
import sys
import threading
import time
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import quote

from . import db, profiles
from .config import Config

logger = logging.getLogger(__name__)

DESKTOP, TERMINAL = "desktop", "terminal"
DOORS = (DESKTOP, TERMINAL)

# Tailscale's addresses: what a device of the tailnet is reached at.
TAILNET = (ipaddress.ip_network("100.64.0.0/10"), ipaddress.ip_network("fd7a:115c:a1e0::/48"))
LOOPBACK = (ipaddress.ip_network("127.0.0.0/8"), ipaddress.ip_network("::1/128"))

# How long the pass a confirmation gets back may wait for its WebSocket.
PASS_SECONDS = 60

# A profile a person opened and never closed is given back after this long.
PERSON_HOURS = 4

Network = ipaddress.IPv4Network | ipaddress.IPv6Network


# -- who may knock -----------------------------------------------------------------


def client(peer: str, forwarded: str = "", trusted: Iterable[Network] = LOOPBACK) -> str:
    """The address a request comes from: the peer, or who a proxy it trusts says it relays.

    `web/attempts.address_of`'s reading, without its folding of IPv6 into /64:
    here an address is checked against networks, not counted.
    """
    try:
        direct = ipaddress.ip_address(peer)
    except ValueError:
        return peer
    if isinstance(direct, ipaddress.IPv6Address) and direct.ipv4_mapped:
        direct = direct.ipv4_mapped
    if forwarded and any(direct in proxy for proxy in trusted):
        relayed = forwarded.split(",")[-1].strip()
        try:
            direct = ipaddress.ip_address(relayed)
        except ValueError:
            return relayed
        if isinstance(direct, ipaddress.IPv6Address) and direct.ipv4_mapped:
            direct = direct.ipv4_mapped
    return str(direct)


def private(address: str, networks: Iterable[str] = ()) -> bool:
    """`address` is this machine, the tailnet, or a network `[machine] networks` names."""
    try:
        found = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(found, ipaddress.IPv6Address) and found.ipv4_mapped:
        found = found.ipv4_mapped
    allowed: list[Network] = [*LOOPBACK, *TAILNET]
    for written in networks:
        try:
            allowed.append(ipaddress.ip_network(written, strict=False))
        except ValueError:
            continue
    return any(found.version == network.version and found in network for network in allowed)


# -- the second factor -------------------------------------------------------------

STEP = 30
DIGITS = 6


def new_secret() -> str:
    """A TOTP secret, as authenticator apps read it: 160 random bits in base32."""
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret: str) -> bytes:
    cleaned = "".join(secret.split()).upper()
    return base64.b32decode(cleaned + "=" * (-len(cleaned) % 8))


def code_at(secret: str, counter: int) -> str:
    """RFC 6238's code for one step: HOTP (RFC 4226) on SHA-1, six digits."""
    digest = hmac.new(_key(secret), struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(number % 10**DIGITS).zfill(DIGITS)


def uri(secret: str, label: str) -> str:
    """The `otpauth://` address an authenticator app takes the secret from (a QR code of it)."""
    return (
        f"otpauth://totp/Ponos:{quote(label)}?secret={secret}&issuer=Ponos"
        f"&digits={DIGITS}&period={STEP}"
    )


class Factor:
    """The codes of one secret: a step's either side is taken, and none twice.

    Once: a code read over a shoulder, or replayed from the network, is no
    second factor. Remembered in memory — a console started again forgets the
    last step, which a code good for ninety seconds does not make a hole.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._last: dict[str, int] = {}

    def check(self, secret: str, code: str, now: float | None = None) -> bool:
        typed = "".join(code.split())
        if not secret or not typed.isdigit() or len(typed) != DIGITS:
            return False
        try:
            _key(secret)
        except ValueError:
            return False
        step = int((time.time() if now is None else now) // STEP)
        with self._lock:
            for counter in (step - 1, step, step + 1):
                if counter <= self._last.get(secret, -1):
                    continue
                if hmac.compare_digest(code_at(secret, counter), typed):
                    self._last[secret] = counter
                    return True
        return False


# -- the passes --------------------------------------------------------------------


@dataclass
class Pass:
    door: str
    who: str
    until: float
    profile: str = ""


@dataclass
class Passes:
    """What a confirmation gets back, for its WebSocket: one door, once, within a minute."""

    seconds: float = PASS_SECONDS
    _given: dict[str, Pass] = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def issue(self, door: str, who: str, profile: str = "", now: float | None = None) -> str:
        moment = time.monotonic() if now is None else now
        value = secrets.token_urlsafe(24)
        with self._lock:
            self._given = {key: given for key, given in self._given.items() if given.until > moment}
            self._given[value] = Pass(door, who, moment + self.seconds, profile)
        return value

    def redeem(self, value: str, door: str, now: float | None = None) -> Pass | None:
        """The pass, spent — or None: unknown, expired, already used, or for the other door."""
        moment = time.monotonic() if now is None else now
        with self._lock:
            given = self._given.pop(value, None) if value else None
        if given is None or given.until < moment or given.door != door:
            return None
        return given


# -- the journal -------------------------------------------------------------------


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def record(door: str, who: str, address: str, profile: str = "") -> None:
    """Write one opening down — in ponos.db and in the console's log, whatever the first says."""
    logger.warning(
        "machine: %s opened by %s from %s%s",
        door,
        who,
        address,
        f" ({profile})" if profile else "",
    )
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT INTO machine_openings (at, who, door, address, profile) "
                "VALUES (?, ?, ?, ?, ?)",
                (_now(), who, door, address, profile),
            )
    except db.ERRORS:
        logger.exception("machine: the opening could not be written down")


def openings(limit: int = 20) -> list[dict[str, str]]:
    """The latest openings, newest first."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT at, who, door, address, profile FROM machine_openings "
                "ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
    except db.ERRORS:
        return []
    return [
        {
            "at": str(at),
            "who": str(who),
            "door": str(door),
            "address": str(address),
            "profile": str(profile),
        }
        for at, who, door, address, profile in rows
    ]


# -- the desktop -------------------------------------------------------------------


def desktop_address(config: Config) -> tuple[str, int] | None:
    """`[machine] desktop` as a host and a port — None when there is no desktop."""
    written = config.machine.desktop.strip()
    host, _, port = written.rpartition(":")
    if not host or not port.isdigit():
        return None
    return host.strip("[]"), int(port)


# -- the shell ---------------------------------------------------------------------

# Run in the child between `setsid` (Popen's `start_new_session`) and the shell:
# the terminal it was given becomes its controlling terminal — without it, no
# job control, and Ctrl-C reaches nothing. A program of its own rather than a
# `preexec_fn`, which is not safe in a process with threads, as the console is.
_ATTACH = (
    "import fcntl, os, sys, termios\n"
    "fcntl.ioctl(0, termios.TIOCSCTTY, 0)\n"
    "os.execvp(sys.argv[1], sys.argv[1:])\n"
)


@dataclass
class Shell:
    """A shell on a pseudo-terminal: the process, and the terminal's side the console holds."""

    process: subprocess.Popen[bytes]
    fd: int

    def resize(self, columns: int, rows: int) -> None:
        import fcntl
        import termios

        columns = max(2, min(columns, 1000))
        rows = max(2, min(rows, 1000))
        try:
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
        except OSError:
            pass

    def end(self) -> None:
        """Hang up, as a closed terminal does; kill what did not listen."""
        try:
            os.killpg(self.process.pid, signal.SIGHUP)
        except OSError:
            pass
        try:
            self.process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(self.process.pid, signal.SIGKILL)
            except OSError:
                pass
            self.process.wait(timeout=2)
        try:
            os.close(self.fd)
        except OSError:
            pass


def shell_command() -> list[str]:
    """The person's login shell: `$SHELL`, else bash, else sh."""
    found = os.environ.get("SHELL", "").strip()
    if not found or not shutil.which(found):
        found = shutil.which("bash") or "/bin/sh"
    return [found, "-l"]


def start_shell(config: Config, columns: int = 80, rows: int = 24) -> Shell:
    """A login shell on a new pseudo-terminal, in the workspace — the console's user, its rights."""
    master, child = os.openpty()
    folder = config.runner.workspace_root
    try:
        process = subprocess.Popen(
            [sys.executable, "-c", _ATTACH, *shell_command()],
            stdin=child,
            stdout=child,
            stderr=child,
            cwd=folder if folder.is_dir() else Path.home(),
            env={**os.environ, "TERM": "xterm-256color", "COLORTERM": "truecolor"},
            start_new_session=True,
            close_fds=True,
        )
    except OSError:
        os.close(master)
        raise
    finally:
        os.close(child)
    os.set_blocking(master, False)
    shell = Shell(process, master)
    shell.resize(columns, rows)
    return shell


# -- the profiles, opened by a person ----------------------------------------------

# The windows this console opened, by profile: the one a second click finds
# open, and the one whose closing gives the profile back.
_windows: dict[str, subprocess.Popen[bytes]] = {}
_windows_lock = threading.Lock()


def browser_program() -> str:
    """Chromium as this machine names it, or ""."""
    for name in ("chromium", "chromium-browser", "google-chrome-stable", "google-chrome"):
        if found := shutil.which(name):
            return found
    return ""


# The proxy Playwright MCP gives the sessions' browsers, read from the same
# variable: compose.yaml points it at Tailscale's SOCKS server, whose exit node
# is a home connection. A window a person opens must leave by the same address,
# or a site sees one account come from two places.
PROXY_ENV = "PLAYWRIGHT_MCP_PROXY_SERVER"


def proxied(environ: Mapping[str, str] = os.environ) -> list[str]:
    """Chromium's arguments for the sessions' proxy, if there is one; WebRTC held to it."""
    server = environ.get(PROXY_ENV, "").strip()
    if not server:
        return []
    return [f"--proxy-server={server}", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"]


def open_profile(config: Config, name: str, who: str, *, url: str = "", ticket: str = "") -> str:
    """Take a profile for `who` and open it on the desktop; "" once it is, else why not.

    At `url`, when one is given — the page that stopped `ticket` —, in a new tab
    of the window already open, if there is one.

    Taken first: a profile a session holds is refused — its Chromium would
    open the window in the session's own browser, under its feet. Opened as
    the image's `ponos-browser` opens it, on the same folder as Playwright MCP,
    with the same password store, so that what is signed in here is signed in
    for the sessions.
    """
    profile = config.browsers.profiles.get(name)
    if profile is None:
        return "no such profile"
    if desktop_address(config) is None:
        return "there is no desktop to open it on"
    program = browser_program()
    if not program:
        return "Chromium is not installed"
    if url and not url.startswith(("https://", "http://")):
        return "the page's address is not a web address"
    with _windows_lock:
        window = _windows.get(name)
        open_already = window is not None and window.poll() is None
    if open_already and not ticket:
        return ""
    busy = profiles.take([name], ticket, who=who)
    if busy:
        hold = profiles.holds().get(name)
        if hold and hold.holder == profiles.SESSION:
            return f"a session holds it, for {hold.ticket}"
        return f"{hold.who if hold else 'somebody'} holds it"
    command = [
        program,
        f"--user-data-dir={profile.folder}",
        "--password-store=basic",
        "--no-sandbox",
        "--test-type",
        "--start-maximized",
        "--no-first-run",
        "--no-default-browser-check",
        *proxied(),
        *([url] if url else []),
    ]
    if open_already:
        # Chromium hands the address to the window open on that folder, and exits.
        if url:
            _start(command, _on_screen(config) | profiles.short_environment(name))
        return ""
    profile.folder.mkdir(parents=True, exist_ok=True)
    try:
        # Its sockets where a session's are, short whatever this process's own
        # TMPDIR, and gone when the profile is given back — see profiles.py.
        environment = _on_screen(config) | profiles.make_short_tmp(name)
        window = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=environment,
            start_new_session=True,
        )
    except OSError as error:
        profiles.release(profile=name)
        return f"Chromium did not start: {error}"
    with _windows_lock:
        _windows[name] = window
    threading.Thread(target=_given_back_when_closed, args=(name, who, window), daemon=True).start()
    return ""


def _start(command: list[str], environment: dict[str, str]) -> None:
    """A Chromium that only passes an address on: started, and waited for out of the way."""
    try:
        process = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=environment,
            start_new_session=True,
        )
    except OSError:
        logger.warning("machine: Chromium did not take the address", exc_info=True)
        return
    threading.Thread(target=process.wait, daemon=True).start()


def _on_screen(config: Config) -> dict[str, str]:
    """The environment of a window on the desktop the page shows: its screen, from its port.

    Xvnc on loopback serves display N on port 5900 + N; the console's own
    `DISPLAY`, outside a container, is its owner's screen, not that one.
    """
    environment = dict(os.environ)
    address = desktop_address(config)
    if address and private(address[0]) and address[1] >= 5900:
        environment["DISPLAY"] = f":{address[1] - 5900}"
    return environment


def _given_back_when_closed(name: str, who: str, window: subprocess.Popen[bytes]) -> None:
    window.wait()
    with _windows_lock:
        if _windows.get(name) is window:
            del _windows[name]
    hold = profiles.holds().get(name)
    if hold and hold.holder == profiles.PERSON and hold.who == who:
        profiles.release(profile=name)


def give_back(name: str) -> None:
    """Close the window this console opened on a profile, and give the profile back.

    Closed with SIGTERM, which Chromium takes as its window's ×: it writes its
    cookies on the way out — waited for a few seconds, so that a session
    started at once on the profile finds its folder free. A session's hold is
    not a person's to give back.
    """
    with _seen_lock:
        _seen.pop(name, None)
    with _windows_lock:
        window = _windows.pop(name, None)
    if window is not None and window.poll() is None:
        try:
            os.killpg(window.pid, signal.SIGTERM)
        except OSError:
            pass
        try:
            window.wait(timeout=CLOSING_SECONDS)
        except subprocess.TimeoutExpired:
            logger.warning("machine: the %s window is still closing", name)
    hold = profiles.holds().get(name)
    if hold and hold.holder == profiles.PERSON:
        profiles.release(profile=name)


def expire(now: datetime | None = None) -> list[str]:
    """Give back the profiles people have held longer than `PERSON_HOURS`; their names."""
    moment = now or datetime.now(UTC)
    given: list[str] = []
    for name, hold in profiles.holds().items():
        if hold.holder != profiles.PERSON:
            continue
        try:
            since = datetime.fromisoformat(hold.since)
        except ValueError:
            continue
        if moment - since > timedelta(hours=PERSON_HOURS):
            give_back(name)
            given.append(name)
    return given


# -- unblocking a ticket on the desktop ---------------------------------------------

# How long Chromium is given to close and write its cookies, before the
# profile is said free all the same.
CLOSING_SECONDS = 10

# How often the panel of a ticket being unblocked says it is still open — the
# page's clock, said here for the watch that counts it.
KEEP_SECONDS = 60

# The profiles taken to unblock a ticket, and when their panel last said it was
# open — `time.monotonic()`.
_seen: dict[str, float] = {}
_seen_lock = threading.Lock()
_watching = threading.Event()


@dataclass(frozen=True)
class Unblocking:
    """A ticket being unblocked by a person: which profile, by whom."""

    ticket: str
    profile: str
    who: str


def unblock(config: Config, ticket: str, name: str, url: str, who: str) -> str:
    """Take `name` for `who` to unblock `ticket`, and open it at `url`; "" once it is, else why not."""
    refused = open_profile(config, name, who, url=url, ticket=ticket)
    if refused:
        return refused
    keep(name)
    if not _watching.is_set():
        _watching.set()
        threading.Thread(target=_watch, args=(config.machine.unblock_minutes,), daemon=True).start()
    return ""


def unblocking(ticket: str) -> Unblocking | None:
    """The profile a person holds for `ticket`, if one does."""
    for name, hold in profiles.holds().items():
        if hold.holder == profiles.PERSON and hold.ticket == ticket:
            return Unblocking(ticket, name, hold.who)
    return None


def keep(name: str, now: float | None = None) -> None:
    """The panel unblocking with `name` is still open."""
    with _seen_lock:
        _seen[name] = time.monotonic() if now is None else now


def lapsed(minutes: int, now: float | None = None) -> list[str]:
    """Give back the profiles whose panel has not been heard of for `minutes`; their names.

    And forget those given back meanwhile some other way: their window's ×,
    the Machine page's « Give back ».
    """
    moment = time.monotonic() if now is None else now
    held = profiles.holds()
    with _seen_lock:
        for name in [name for name in _seen if name not in held]:
            del _seen[name]
        late = [name for name, seen in _seen.items() if moment - seen > minutes * 60]
    for name in late:
        logger.warning("machine: %s given back, its panel closed %d minutes ago", name, minutes)
        give_back(name)
    return late


def _watch(minutes: int) -> None:
    """Count the panels' silence while any profile is taken to unblock a ticket."""
    while True:
        time.sleep(min(KEEP_SECONDS, minutes * 60) / 2)
        try:
            lapsed(minutes)
        except Exception:
            logger.exception("machine: the unblocking panels could not be counted")
        with _seen_lock:
            if not _seen:
                # Under the lock `keep` takes: a profile kept after this starts another watch.
                _watching.clear()
                return


def state(config: Config) -> dict[str, Any]:
    """What the page is drawn from — besides whether this request may open anything."""
    expire()
    holds = profiles.holds()
    return {
        "desktop": desktop_address(config) is not None,
        "terminal": True,
        "second_factor": bool(config.machine.second_factor),
        "profiles": [
            {
                "name": name,
                "identity": profile.identity,
                "holder": holds[name].holder if name in holds else "",
                "ticket": holds[name].ticket if name in holds else "",
                "who": holds[name].who if name in holds else "",
                "since": holds[name].since if name in holds else "",
            }
            for name, profile in config.browsers.profiles.items()
        ],
        "openings": openings(),
    }
