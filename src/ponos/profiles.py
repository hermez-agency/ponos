"""The browser profiles as resources: one user at a time each, a session or a person.

A profile is a Chromium folder with its own sign-ins — `cardona` is Salvador's
accounts, `hermez` is Rémy Martinez's LinkedIn — declared in `[browsers]` and
driven by Playwright MCP, started on it by Claude Code as a server of its own,
`browser-<name>`. Choosing a browser is choosing a server: there is no device
to pick, and a session given `browser-hermez` alone cannot post as Salvador.

**One user at a time, because Chromium says so.** It locks its folder: a second
Playwright MCP on the same profile, or a window a person opened there, is
refused at once with "Browser is already in use" — a session that meets that
fails in the middle of its work. So a profile is taken before the session
starts, like a place, and a ticket whose profile is taken stays in Ready, says
why on its card, and is passed over for the next one (`Board.pick`) until it is
given back.

**Taken in `ponos.db`** (`browser_holds`), not in the daemon's memory: the
console is another process, and a person opening a profile from it (the
ticket after this one) must see the sessions, and be seen by them. Every
profile a ticket names is taken in one transaction, or none is: a ticket that
needs two never holds one while it waits for the other, so two tickets cannot
each hold the half the other waits for.

**A person may hold one for a ticket**: the one a page stopped, taken to get
past it on the machine's desktop (machine.py's unblocking). Still a person's
hold — the daemon's look leaves it alone, the ticket's session is not given it
— but the ticket is written down, for the page to say why it is held.

**Given back however the session ends.** When the ticket's place ends —
delivered, failed, crashed (`InHand.leave`); and by the daemon's look, a hold
whose ticket no session of its is on any more (`sweep`): a daemon killed, a
machine restarted, leave rows nobody would ever delete. A person's hold is
left alone: only the person, or the console's own timeout, gives it back.

**Which profiles a ticket gets** is said by the ticket itself, one line of its
body: `Navigateur : hermez`, `Browser: cardona, hermez`. Only names `[browsers]`
declares count; a line naming `chrome` or `ponos` is browser.py's, as before.
A ticket that names none is given none — a profile held for a ticket that
never opens it is a profile the next one waits for, for nothing — but for one
case (`needed`): an external action or a publication, where a single profile
exists. There is nothing to choose, and it will open it. With two, choosing is
choosing who acts: the session is told which exist, and asks.

**A short temporary folder each** (`short_tmp`), never the session's TMPDIR,
which the server would inherit: Chromium and Playwright put their sockets in it,
a socket's path is 107 characters at most, and the session's folder alone takes
65 of them. Neither starts there. It lives as long as the profile is held.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shlex
import shutil
import stat
import tempfile
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import browser, db, disk, project_settings
from .config import BrowserProfile, Config, in_container, state_dir

# Who holds a profile: a ticket's session, or a person at the console.
SESSION, PERSON = "session", "person"

# The server a profile is reached by, as Claude Code names its tools after it.
PREFIX = "browser-"

# A line of a ticket that names its profiles: `Navigateur : hermez`,
# `Browsers: cardona, hermez`, `Profil : cardona`.
_NAMED = re.compile(
    r"^[\s>*_-]*(?:browsers?|navigateurs?|profiles?|profils?)\s*:\s*(.+)$",
    re.IGNORECASE | re.MULTILINE,
)

# The types of ticket that act in a browser without having to say so — see kinds.py.
ACTING = ("external", "publication")

# Where the servers' temporary folders are, whatever this process's own TMPDIR:
# the shortest path there is, which is the whole point.
SHORT_ROOT = Path("/tmp")


@dataclass(frozen=True)
class Hold:
    """A profile taken, and by whom."""

    profile: str
    holder: str
    ticket: str = ""
    who: str = ""
    since: str = ""


def server(name: str) -> str:
    return f"{PREFIX}{name}"


def named(config: Config, body: str) -> tuple[str, ...]:
    """The profiles a ticket's body names, in `[browsers]`'s order — none when it names none."""
    declared = config.browsers.profiles
    if not declared or not body:
        return ()
    words: set[str] = set()
    for found in _NAMED.finditer(body):
        words |= {word.lower() for word in re.findall(r"[A-Za-z0-9_-]+", found.group(1))}
    return tuple(name for name in declared if name in words)


def needed(config: Config, body: str, *, acting: bool, project: str = "") -> tuple[str, ...]:
    """The profiles a ticket is given: those it names, else the only one there is when it acts.

    A browser asked for by name is not replaced by another: a profile nobody
    declared, or — on a machine — Claude in Chrome or Ponos's own, by the ticket
    or its project. A container has neither of those two: asked for there, they
    are the profile.
    """
    found = named(config, body)
    if found or not acting or len(config.browsers.profiles) != 1:
        return found
    if in_container():
        elsewhere = bool(_NAMED.search(body)) and not browser.named(body)
    else:
        elsewhere = bool(_NAMED.search(body)) or bool(project_settings.browser(project))
    return () if elsewhere else tuple(config.browsers.profiles)


# -- the holds ---------------------------------------------------------------------


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def take(names: tuple[str, ...] | list[str], ticket: str = "", *, who: str = "") -> list[str]:
    """Take every profile of `names` for a ticket's session (or a person, with `who`).

    All of them or none. Returns those somebody else holds — empty when they
    were taken. A profile this same ticket already holds is its own still, and
    one a person holds is still theirs to take again for a ticket, or for none:
    the ticket written is the last one they said.
    """
    holder = PERSON if who else SESSION
    try:
        with db.transaction() as connection:
            taken = {
                str(row[0]): (str(row[1]), str(row[2]), str(row[3]))
                for row in connection.execute(
                    "SELECT profile, holder, ticket, who FROM browser_holds"
                )
            }

            def mine(name: str) -> bool:
                found = taken.get(name, (holder, ticket, who))
                if holder == PERSON:
                    return found[0] == PERSON and found[2] == who
                return found == (holder, ticket, who)

            busy = [name for name in names if not mine(name)]
            if busy:
                return busy
            since = _now()
            for name in names:
                if holder == PERSON:
                    connection.execute(
                        "UPDATE browser_holds SET ticket = ? WHERE profile = ? AND holder = ?",
                        (ticket, name, PERSON),
                    )
                connection.execute(
                    "INSERT OR IGNORE INTO browser_holds (profile, holder, ticket, who, since) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (name, holder, ticket, who, since),
                )
    except db.ERRORS:
        # Nothing can say the profile is free: the ticket waits, rather than
        # meeting a Chromium that refuses it half-way through its work.
        return list(names)
    return []


def release(ticket: str = "", *, profile: str = "") -> list[str]:
    """Give back what a ticket's session holds, or one profile whoever holds it; the names given back.

    A person's hold for the ticket is not its session's to end. Never raises: a profile that could not be given back is the sweep's to find.
    Its temporary folder goes first, while nobody else can take the profile and make it again.
    """
    if not ticket and not profile:
        return []
    try:
        with db.transaction() as connection:
            if ticket:
                rows = connection.execute(
                    "SELECT profile FROM browser_holds WHERE ticket = ? AND holder = ?",
                    (ticket, SESSION),
                ).fetchall()
                _drop_short_tmp(rows)
                connection.execute(
                    "DELETE FROM browser_holds WHERE ticket = ? AND holder = ?", (ticket, SESSION)
                )
            else:
                rows = connection.execute(
                    "SELECT profile FROM browser_holds WHERE profile = ?", (profile,)
                ).fetchall()
                _drop_short_tmp(rows)
                connection.execute("DELETE FROM browser_holds WHERE profile = ?", (profile,))
    except db.ERRORS:
        return []
    return [str(row[0]) for row in rows]


def holds() -> dict[str, Hold]:
    """Every profile taken right now, by name — none when the database cannot say."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT profile, holder, ticket, who, since FROM browser_holds"
            ).fetchall()
    except db.ERRORS:
        return {}
    return {str(row[0]): Hold(*(str(value) for value in row)) for row in rows}


def held_by(ticket: str) -> tuple[str, ...]:
    """The profiles a ticket's session holds, by name — not those a person holds for it."""
    return tuple(
        sorted(
            name
            for name, hold in holds().items()
            if hold.ticket == ticket and hold.holder == SESSION
        )
    )


def sweep(alive: set[str]) -> list[str]:
    """Give back the sessions' holds whose ticket is in none of `alive`; their profiles.

    `alive` is every ticket a session of this daemon is on, adopted ones
    included. A person's hold is not the daemon's to end.
    """
    stale = [
        hold for hold in holds().values() if hold.holder == SESSION and hold.ticket not in alive
    ]
    given: list[str] = []
    for hold in stale:
        given += release(hold.ticket)
    return given


# -- the servers -------------------------------------------------------------------


def short_tmp(name: str) -> Path:
    """The temporary folder of a profile's Chromium, short whatever the profile's name.

    Named after this installation's state too, as the holds are its own: two
    installations with a `default` profile do not share one.
    """
    if len(name) > 32:
        name = f"{name[:23]}-{hashlib.sha256(name.encode()).hexdigest()[:8]}"
    ours = hashlib.sha256(str(state_dir()).encode()).hexdigest()[:8]
    return SHORT_ROOT / f"ponos-{ours}-{name}"


def make_short_tmp(name: str) -> dict[str, str]:
    """Make it, `0700`, and say it as the environment of what runs there.

    /tmp is everybody's: a link or a folder another account left at that name
    is refused, with an OSError, rather than written into.
    """
    folder = short_tmp(name)
    folder.mkdir(mode=disk.PRIVATE_DIR, exist_ok=True)
    found = folder.lstat()
    if not stat.S_ISDIR(found.st_mode) or found.st_uid != os.getuid():
        raise PermissionError(f"{folder} is not this account's folder: remove it")
    disk.tighten(folder)
    return short_environment(name)


def short_environment(name: str) -> dict[str, str]:
    """`TMPDIR` for Chromium, `PWTEST_SOCKETS_DIR` for Playwright, which has its own idea of it."""
    folder = str(short_tmp(name))
    return {"TMPDIR": folder, "PWTEST_SOCKETS_DIR": folder}


def _drop_short_tmp(rows: list[Any]) -> None:
    for row in rows:
        shutil.rmtree(short_tmp(str(row[0])), ignore_errors=True)


def output_dir(name: str) -> Path:
    """Where Playwright MCP writes a profile's screenshots and traces: out of any worktree."""
    return Path(tempfile.gettempdir()) / "playwright-mcp" / name


def servers(config: Config, names: tuple[str, ...] | list[str]) -> dict[str, dict[str, Any]]:
    """`browser-<name>` for each profile, as `--mcp-config` lists a server."""
    command = shlex.split(config.browsers.command) or ["playwright-mcp"]
    found: dict[str, dict[str, Any]] = {}
    for name in names:
        profile = config.browsers.profiles.get(name)
        if profile is None:
            continue
        found[server(name)] = {
            "type": "stdio",
            "command": command[0],
            "args": [
                *command[1:],
                "--user-data-dir",
                str(profile.folder),
                "--output-dir",
                str(output_dir(name)),
            ],
            "env": short_environment(name),
        }
    return found


def mcp_config(target: Path, config: Config, names: tuple[str, ...] | list[str]) -> Path:
    """Write the `--mcp-config` file that gives a session its profiles' servers; its path."""
    for profile in described(config, names):
        make_short_tmp(profile.name)
    target.parent.mkdir(parents=True, exist_ok=True)
    disk.write_atomic(
        target, json.dumps({"mcpServers": servers(config, names)}, indent=2, ensure_ascii=False)
    )
    return target


def described(config: Config, names: tuple[str, ...] | list[str]) -> list[BrowserProfile]:
    """The profiles of `names`, as `[browsers]` declares them."""
    return [config.browsers.profiles[name] for name in names if name in config.browsers.profiles]
