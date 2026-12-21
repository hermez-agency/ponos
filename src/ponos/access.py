"""The access a ticket asks for, checked before a session is paid for to find it missing.

A session that needs an npm login, a key of the vault or a browser that cannot
start learns it after reading the whole ticket, and ends on a question the
runner could have asked for nothing. So a ticket may say what it needs, on a
line of its own — `Accès requis : npm, github, coffre NPM_TOKEN, navigateur
hermez` — and `preparation.py` looks before it claims anything.

**Declared, never guessed.** A title that says « npm » is not a ticket that
publishes: inferring the need would block tickets that ask for nothing. The
line is what a schedule's body hands to every occurrence.

**Three answers, and only one stops a ticket.** A check answers present, absent
or unsure, and only an *absent* it is certain of blocks: a registry that does
not answer, a locked keyring, a tool this process does not find (a session's
shell may), a Claude in Chrome whose extension nothing on this machine can
ask — all of those let the ticket start, as before. Nothing is logged in,
granted or approved here: the check reads, and says what is missing.
"""

from __future__ import annotations

import os
import re
import shlex
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

from . import browser, git, github_token, project_settings, vault, vault_store
from . import config as config_module

PRESENT, ABSENT, UNSURE = "present", "absent", "unsure"

# The kinds of access a line may name, by every word it may name them with.
_KINDS = {
    "npm": "npm",
    "github": "github",
    "gh": "github",
    "coffre": "vault",
    "vault": "vault",
    "navigateur": "browser",
    "browser": "browser",
}

_LINE = re.compile(
    r"^[\s>*_-]*(?:acc[eè]s\s+requis|required\s+access)\s*\**\s*:\s*(.+)$",
    re.IGNORECASE | re.MULTILINE,
)
# A line quoted in a fenced block is an example of the line, not the ticket's.
_FENCE = re.compile(r"^\s*```.*?^\s*```", re.MULTILINE | re.DOTALL)

# How long a command is given to answer: this runs in the daemon's own loop.
TIMEOUT = 15

# What `npm whoami` says when nobody is signed in, or the token is refused.
_NPM_SIGNED_OUT = re.compile(r"\b(?:ENEEDAUTH|E401)\b")
# What `gh auth token` says when it has no account at all.
_GH_SIGNED_OUT = re.compile(r"no oauth token|not logged in", re.IGNORECASE)

# The variables a granted npm token usually goes by.
_NPM_VARIABLES = ("NPM_TOKEN", "NODE_AUTH_TOKEN")


@dataclass(frozen=True)
class Need:
    """One access a ticket's line names: its kind, and which one when it says."""

    kind: str
    name: str = ""


@dataclass(frozen=True)
class Finding:
    """What a check saw. `said` is a voice key, for an absent one only."""

    need: Need
    state: str
    said: str = ""
    values: dict[str, str] = field(default_factory=dict)
    command: str = ""


def needed(body: str) -> list[Need]:
    """What the ticket's « Accès requis » lines name — nothing when it has none.

    A word nobody knows is kept, under the kind "": said in the log, and never
    a reason to hold the ticket.
    """
    found: dict[Need, None] = {}
    for line in _LINE.findall(_FENCE.sub("", body or "")):
        for item in re.split(r"[,;]", line):
            words = item.replace("`", "").replace("*", "").strip(" .").replace(":", " ").split()
            if not words:
                continue
            kind = _KINDS.get(words[0].lower(), "")
            if kind == "vault" and len(words) > 1:
                found[Need(kind, words[1])] = None
            elif kind == "browser" and len(words) > 1:
                found[Need(kind, words[-1].lower())] = None
            elif kind in ("npm", "github"):
                found[Need(kind)] = None
            else:
                found[Need("", " ".join(words))] = None
    return list(found)


@dataclass
class _Secrets:
    """What the project's sessions would be given, and whether all of it could be asked."""

    granted: dict[str, str] | None
    values: dict[str, str] = field(default_factory=dict)
    empty: dict[str, str] = field(default_factory=dict)
    unsure: set[str] = field(default_factory=set)


def _secrets(config: config_module.Config, project: str, page_id: str) -> _Secrets:
    """The project's secrets, read as a session would be given them — see vault.py."""
    try:
        granted = {**vault_store.granted(project), **project_settings.vault(page_id)}
    except Exception:  # noqa: BLE001 — a vault nobody can open decides nothing
        return _Secrets(None)
    read = _Secrets(granted)
    stored = config_module.kept_secrets()
    for variable, entry in granted.items():
        which, item = vault.where(entry, config.vault.provider)
        try:
            value = vault.provider(which, stored).read(item)
        except Exception:  # noqa: BLE001 — locked, not installed, timed out
            read.unsure.add(variable)
            continue
        if not value:
            read.empty[variable] = which
            continue
        vault.remember(value)
        read.values[variable] = value
    return read


def _run(
    arguments: list[str], environment: dict[str, str], cwd: Path | None = None
) -> tuple[int, str] | None:
    """The exit code and the error output of a command, or None when it did not answer.

    Never the standard output: `gh auth token` prints the token there.
    """
    try:
        done = subprocess.run(
            arguments,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            stdin=subprocess.DEVNULL,
            text=True,
            errors="replace",
            timeout=TIMEOUT,
            env=environment,
            cwd=cwd,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    return done.returncode, done.stderr or ""


def _npm(need: Need, secrets: _Secrets, repository: Path | None) -> Finding:
    """Is anybody signed in to npm, with what the session would have?

    Signed in is not allowed to publish: a publication that asks for a one-time
    code, or a trusted publisher that is not set, is not seen from here.
    """
    if not shutil.which("npm"):
        return Finding(need, UNSURE)
    environment = {**os.environ, **secrets.values}
    answer = _run(["npm", "whoami"], environment, repository)
    token = next((name for name in _NPM_VARIABLES if name in secrets.values), "")
    if answer and answer[0] != 0 and token:
        # A token alone signs nobody in: the session writes the line that reads
        # it. The variable's name is written, never its value.
        with tempfile.NamedTemporaryFile("w", suffix=".npmrc") as userconfig:
            userconfig.write(f"//registry.npmjs.org/:_authToken=${{{token}}}\n")
            userconfig.flush()
            answer = _run(
                ["npm", "whoami", "--userconfig", userconfig.name], environment, repository
            )
    if answer is None:
        return Finding(need, UNSURE)
    if answer[0] == 0:
        return Finding(need, PRESENT)
    # A key that could not be read may be the very token that signs in.
    if not _NPM_SIGNED_OUT.search(answer[1]) or secrets.unsure or secrets.granted is None:
        return Finding(need, UNSURE)
    return Finding(need, ABSENT, "access-npm", command="npm login")


def _github(need: Need, secrets: _Secrets, repository: Path | None) -> Finding:
    """Does `gh` hold a token for this session? Asked of this machine alone, no network."""
    if not shutil.which("gh"):
        return Finding(need, UNSURE)
    environment = {**os.environ, **secrets.values}
    if repository is not None and (owner := git.owner(git.remote_url(repository))):
        environment.update(github_token.session_environment(owner))
    answer = _run(["gh", "auth", "token", "--hostname", "github.com"], environment)
    if answer is None:
        return Finding(need, UNSURE)
    if answer[0] == 0:
        return Finding(need, PRESENT)
    if not _GH_SIGNED_OUT.search(answer[1]):
        return Finding(need, UNSURE)
    return Finding(need, ABSENT, "access-github", command="gh auth login")


def _vault(need: Need, secrets: _Secrets, project: str) -> Finding:
    """Is that variable granted to the project, and does its provider hold it?"""
    if secrets.granted is None or need.name in secrets.unsure:
        return Finding(need, UNSURE)
    values = {"name": need.name, "project": project or "—"}
    if need.name not in secrets.granted:
        return Finding(need, ABSENT, "access-vault-grant", values)
    if need.name in secrets.empty:
        values["provider"] = secrets.empty[need.name]
        return Finding(need, ABSENT, "access-vault-empty", values)
    return Finding(need, PRESENT)


def _browser(need: Need, config: config_module.Config) -> Finding:
    """Can that browser start here? Who is signed in inside it is not looked at."""
    if need.name == browser.PONOS:
        if why := browser.missing():
            return Finding(need, ABSENT, "access-ponos-browser", {"why": why})
        return Finding(need, PRESENT)
    if need.name in config.browsers.profiles:
        command = (shlex.split(config.browsers.command) or ["playwright-mcp"])[0]
        if not shutil.which(command):
            values = {"name": need.name, "command": command}
            return Finding(need, ABSENT, "access-profile", values)
        return Finding(need, PRESENT)
    # Claude in Chrome: a session opens Chrome itself, and whether its
    # extension answers is only known from inside a session.
    return Finding(need, UNSURE)


def check(
    needs: list[Need],
    config: config_module.Config,
    *,
    project: str,
    page_id: str,
    repository: Path | None = None,
) -> list[Finding]:
    """Every need looked at, for a session of that project. Never raises."""
    secrets = _Secrets({})
    if any(need.kind in ("npm", "github", "vault") for need in needs):
        secrets = _secrets(config, project, page_id)
    findings: list[Finding] = []
    for need in needs:
        try:
            if need.kind == "npm":
                finding = _npm(need, secrets, repository)
            elif need.kind == "github":
                finding = _github(need, secrets, repository)
            elif need.kind == "vault":
                finding = _vault(need, secrets, project)
            elif need.kind == "browser":
                finding = _browser(need, config)
            else:
                finding = Finding(need, UNSURE)
        except Exception:  # noqa: BLE001 — a check that fails is not an access that lacks
            finding = Finding(need, UNSURE)
        findings.append(finding)
    return findings
