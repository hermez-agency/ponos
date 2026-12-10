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
never opens it is a profile the next one waits for, for nothing.
"""

from __future__ import annotations

import json
import re
import shlex
import tempfile
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import db, disk
from .config import BrowserProfile, Config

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
                connection.execute(
                    "DELETE FROM browser_holds WHERE ticket = ? AND holder = ?", (ticket, SESSION)
                )
            else:
                rows = connection.execute(
                    "SELECT profile FROM browser_holds WHERE profile = ?", (profile,)
                ).fetchall()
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
        }
    return found


def mcp_config(target: Path, config: Config, names: tuple[str, ...] | list[str]) -> Path:
    """Write the `--mcp-config` file that gives a session its profiles' servers; its path."""
    target.parent.mkdir(parents=True, exist_ok=True)
    disk.write_atomic(
        target, json.dumps({"mcpServers": servers(config, names)}, indent=2, ensure_ascii=False)
    )
    return target


def described(config: Config, names: tuple[str, ...] | list[str]) -> list[BrowserProfile]:
    """The profiles of `names`, as `[browsers]` declares them."""
    return [config.browsers.profiles[name] for name in names if name in config.browsers.profiles]
