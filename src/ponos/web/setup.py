"""The first connection: the console asking once for everything it needs.

Until now the only way into a fresh installation was a secret found on disk —
`service run --print-token`, or the line the installer printed and you scrolled past.
That is the wrong order. A token protects an installation that is already set
up; a fresh one has nothing to protect yet, and what it actually needs is for
somebody to say who opens it from now on.

So a console **nobody can sign into and whose token nobody chose** is
*unclaimed*, and what it serves is this form rather than a demand for a secret.
Filling it in is the whole installation, in the order somebody would say it: the
email and password that open the console from here on — which is also what
closes this door behind them — then the rules every ticket is written against,
and the Telegram bot
that reaches your phone. Nothing here is new configuration: every value written
is a key of `config.toml` you could have typed yourself — or, for a secret, one
sealed in Ponos's vault — saved through the same `config.edit` the Settings tab
saves through.

It is drawn by the console itself, in steps (`apps/console/src/components/console/
setup.tsx`), and it is one write per step: who opens the console, which account
answers the sessions, GitHub, the channels — and then what all of it
amounts to, which the Settings page shows again afterwards (`summary`).

Two things are worth saying out loud.

- **Nobody from outside claims the console without its installation code.** On
  a laptop the console listens on loopback, and the first browser to arrive is
  somebody sitting at this machine. In a container it listens to a network, and
  behind a domain to everybody: there, `serve` draws a code once per start and
  prints it — in the container's logs, which Dokploy shows — and the first
  connection asks for it before anything else (see `app.claim`). A
  request that is not this machine's own, or that came through a proxy, is
  outside. `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD` in the environment claim
  the console before anybody arrives, and the steps start after the account.
- **It is not one transaction, and it does not pretend to be.** The credentials
  are written in a single edit: all of them or none. What comes after them —
  the rules, the Telegram pairing — is said in the report when it fails, and
  leaves everything before it standing; the Settings tab is where it is
  finished.
"""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from .. import (
    __version__,
    channels,
    disk,
    github_app,
    github_token,
    log,
    prerequisites,
    projects,
    provider,
    session,
    store,
    voice,
)
from .. import config as config_module
from .. import git as git_module
from ..channels import telegram as telegram_channel
from .api import Api

logger = logging.getLogger(__name__)

# Behind this port sits a runner that starts Claude Code sessions with
# `bypassPermissions`, and a password is guessable in a way a 32-character token
# is not. Eight characters and a second per wrong attempt (see `_sign_in`) is
# the floor; the field says so before it refuses, rather than after.
SHORTEST_PASSWORD = 8


class Report:
    """What a step did, in the order it did it — drawn back by the page."""

    def __init__(self) -> None:
        self.steps: list[tuple[str, str]] = []

    def note(self, verb: str, what: str) -> None:
        self.steps.append((verb, what))


def _text(payload: dict[str, Any], key: str) -> str:
    return str(payload.get(key, "") or "").strip()


def apply(api: Api, payload: dict[str, Any]) -> dict[str, Any]:
    """Do the first connection, and say what it did, step by step.

    Returns the report the page draws — `steps` in the order they happened, and
    `problem` for the one that did not. Raises only for what can be refused
    *before* anything is written: everything past the credentials is reported.
    """
    email = _text(payload, "email")
    password = str(payload.get("password", ""))
    confirm = str(payload.get("confirm", password))
    if "@" not in email:
        raise ValueError("an email address is what the console will ask you for")
    if len(password) < SHORTEST_PASSWORD:
        raise ValueError(
            f"a password of {SHORTEST_PASSWORD} characters at the least — behind this "
            "port sits a runner that runs code on this machine"
        )
    if password != confirm:
        raise ValueError("the two passwords are not the same")

    bot = _text(payload, "telegram_token")
    chat = _text(payload, "telegram_chat")

    report = Report()
    values: dict[str, object] = {"web.email": email, "web.password": password}
    # Chosen on the step before this one, while nobody could write yet.
    language = _text(payload, "language")
    if language in voice.LANGUAGES:
        values["runner.language"] = values["runner.app_language"] = language
    for name, value in (
        ("notify.telegram.token", bot),
        ("notify.telegram.chat", chat),
    ):
        if value:
            values[name] = value
    api.save_settings({"settings": values})
    report.note("created", f"this console opens as {email} from now on")

    # The chat id does not wait on anything: it is read back from the bot, and
    # rules that were refused are no reason to leave it unpaired.
    problem = _rules(api, report, str(payload.get("rules", "")))
    paired = _telegram(api, report, bot) if bot and not chat else ""
    return {
        "steps": [list(step) for step in report.steps],
        "problem": problem or paired,
        "email": email,
    }


def _rules(api: Api, report: Report, rules: str) -> str:
    """The standing context, which is the one text worth typing here.

    Not a nicety: it reaches every prompt before the project's brief and before
    the ticket, and it is what makes an answer sound like you rather than like
    nobody. Written as *the* context rather than appended to it — a first
    connection is the moment that page has nothing to keep.
    """
    if not rules.strip():
        return ""
    try:
        api.save_context(rules)
    except (ValueError, store.StoreError) as error:
        return f"the rules: {str(error).splitlines()[0]}"
    report.note("created", "the rules — read into every ticket, before the ticket")
    return ""


def _telegram(api: Api, report: Report, token: str) -> str:
    """The chat id, found by reading who has written to the bot.

    The one value of this configuration nobody can look up, and the usual advice
    is to paste your token into somebody else's bot — which is handing them the
    channel. `notify --pair` reads it back from your own bot instead, and this
    is that gesture, taken while the token is still in front of you.
    """
    try:
        found = telegram_channel.chats(token)
    except channels.ChannelError as error:
        return f"Telegram refused: {error}"
    if not found:
        return "nobody has written to that bot yet: say anything to it, then fill in the chat id"
    if len(found) > 1:
        return "several chats have written to that bot — pick one in the settings"
    identifier, name = found[0]
    api.save_settings({"settings": {"notify.telegram.chat": identifier}})
    report.note("created", f"Telegram is paired with “{name}” ({identifier})")
    return ""


# -- the steps after the account ----------------------------------------------


def save_provider(api: Api, payload: dict[str, Any]) -> dict[str, Any]:
    """The provider step: checked first, written only once it answers.

    A key that is refused is not written: a key that does not work, saved, is
    a ticket that fails on it in the night. Nor is the CLI while nobody is
    signed in to it and another provider answers: that one stays, named in
    `kept`, and the page asks again — `claude_login` — once somebody has run
    the command in a terminal. With no other, the CLI is written at once.

    `save: false` is the Test button of the settings: the same check — of the
    key just typed, else of the one the runner would hand a session — and
    nothing written, whatever it answers. Saving stays the settings' own bar.
    """
    which = _text(payload, "provider")
    if which not in config_module.PROVIDERS:
        raise ValueError(f"a provider is one of {', '.join(config_module.PROVIDERS)}")
    key = _text(payload, "key")
    values: dict[str, object] = {"claude.provider": which}
    keep = payload.get("save", True) is not False
    if which == "cli":
        login = claude_login()
        standing = "" if login["ok"] else provider.standing(api.config)
        if keep and not standing:
            api.save_settings({"settings": values})
        return {**login, "kept": provider.NAMES[standing] if standing else ""}
    if which == "api_key":
        check = provider.api_key(key or api.config.claude.api_key)
        if key:
            values["claude.api_key"] = key
    else:
        settings = api.config.openrouter
        check = provider.openrouter_key(key or settings.key, settings.base_url)
        if key:
            values["openrouter.key"] = key
    if check.ok and keep:
        api.save_settings({"settings": values})
    return {"ok": check.ok, "said": check.said}


def claude_login() -> dict[str, Any]:
    """Is `claude` there, and has somebody run `claude auth login` yet?

    Asked the moment the CLI is chosen, then again on every click: a `curl | sh`
    without a terminal installs Ponos and only warns that Claude Code is
    missing, and the step is where somebody learns it — not the summary, nor
    the demo ticket failing on it. Not installed, the page gives both commands.
    """
    check = provider.cli_login()
    return {
        "ok": check.ok,
        "said": check.said,
        "command": provider.LOGIN,
        "installed": bool(session.available()),
        "install": prerequisites.CLAUDE_INSTALL,
    }


def _own(row: dict[str, Any]) -> bool:
    """A project somebody made: « Sans projet » is there from the start, and is no first project."""
    return bool(row.get("id")) and not row.get("builtin")


def project_choices(api: Api) -> dict[str, Any]:
    """The repositories this machine already has, to make a first project of one.

    Looked for under `runner.workspace_root`, the folder every ticket's
    repository is found or cloned in — and created here when it does not exist
    yet, since a fresh machine has none and a missing folder is the one thing
    `doctor` would otherwise hold against it.
    """
    root = api.config.runner.workspace_root
    try:
        root.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        return {"root": str(root), "said": str(error), "repositories": [], "projects": []}
    found = sorted(projects._walk(root, max_depth=2), key=lambda path: path.name.lower())
    try:
        known = [
            {"id": row["id"], "name": row["name"]}
            for row in api.all_projects()["projects"]
            if _own(row)
        ]
    except store.StoreError:
        known = []
    return {
        "root": str(root),
        "said": "",
        "repositories": [
            {"name": path.name, "path": str(path), "remote": git_module.remote_url(path)}
            for path in found
        ],
        "projects": known,
    }


def _projects(configuration: config_module.Config) -> dict[str, Any]:
    """The workspace folder, created when missing — as `project_choices` does.

    Said "missing" here and created by the next step, the folder was an OK in
    the summary that `doctor`, run a minute earlier, had counted as an error:
    two verdicts on one folder. Created here, the summary says what `doctor`
    sees next, and "missing" is left to a folder that cannot be made.
    """
    root = configuration.runner.workspace_root
    try:
        root.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass
    found = projects._walk(root, max_depth=2) if root.is_dir() else []
    return {
        "state": "ok" if root.is_dir() else "missing",
        "root": str(root),
        "repositories": len(found),
    }


# The demonstration ticket: something every installation can do — no repository,
# no pull request, no account but the board's and Claude's — and short enough to
# come back within the minute. Its answer lands on the ticket, which is the point.
DEMO = {
    "en": (
        "Say hello — Ponos demonstration ticket",
        "This ticket was created by the console's first connection, to check that "
        "everything answers.\n\nIn a few lines, introduce yourself: what you can do "
        "for me from this board, and the three things I should write in a ticket for "
        "it to go well.",
    ),
    "fr": (
        "Dire bonjour — ticket de démonstration de Ponos",
        "Ce ticket a été créé par la première connexion de la console, pour vérifier "
        "que tout répond.\n\nEn quelques lignes, présente-toi : ce que tu peux faire "
        "pour moi depuis ce tableau, et les trois choses à écrire dans un ticket pour "
        "qu'il se passe bien.",
    ),
}

# The runs started from here, by ticket: whether one has ended, and how.
_PLAYED: dict[str, subprocess.Popen[bytes]] = {}


def demo(api: Api, payload: dict[str, Any]) -> dict[str, Any]:
    """Write the demonstration ticket, and play it now rather than at the next pass.

    The daemon would pick it up within seconds — but there may be no daemon on
    a machine just installed. What starts it here is `ponos run --ticket`, in a
    process of its own that outlives the request: it asks the daemon for a
    place when there is one, and runs the ticket itself when there is not.
    """
    language = _text(payload, "language")
    title, body = DEMO.get(language) or DEMO["en"]
    made = api.create_ticket(title, body, _text(payload, "project"), True, "", "writing")
    ticket = made["id"].replace("-", "")
    play(ticket)
    return {"id": ticket, "title": title}


def play(ticket: str) -> None:
    log = config_module.state_dir() / "web" / f"demo-{ticket}.log"
    disk.private_dir(log.parent)
    source = str(Path(__file__).resolve().parents[2])
    environment = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join([source, os.environ.get("PYTHONPATH", "")]).rstrip(
            os.pathsep
        ),
        "NO_COLOR": "1",
    }
    with disk.open_private(log) as written:
        _PLAYED[ticket] = subprocess.Popen(
            [sys.executable, "-m", "ponos", "run", "--ticket", ticket],
            cwd=str(Path.home()),
            stdout=written,
            stderr=subprocess.STDOUT,
            env=environment,
            start_new_session=True,
        )


def _demo_cause(api: Api) -> tuple[str, str]:
    """Why a session cannot start on this machine, when that is knowable — and the command that mends it.

    Asked of the machine rather than read in the log: the log says "would not
    start", which is the effect, and a beginner reads nothing in it. The two
    answers are English sentences, which the page translates.
    """
    which = provider.chosen(api.config)
    if which == "cli":
        if not session.available():
            return "Claude Code is not installed on this machine", prerequisites.CLAUDE_INSTALL
        if not provider.cli_login().ok:
            return "Claude Code is not signed in", provider.LOGIN
        return "", ""
    return provider.problem(api.config), ""


# What a run writes that means nothing to somebody playing the demonstration:
# a warning is not why it stopped, and the first connection has its own summary.
def _noise(line: str) -> bool:
    return line.strip().startswith("!")


def demo_state(api: Api, ticket: str) -> dict[str, Any]:
    """Where the demonstration ticket stands, and — once its run ended badly — why."""
    ticket = ticket.replace("-", "")
    found = next((row for row in api.board().get("tickets", []) if row["id"] == ticket), None)
    if found is None:
        raise LookupError("no such ticket on the board")
    process = _PLAYED.get(ticket)
    code = process.poll() if process else None
    ended = process is None or code is not None
    said, cause, command = "", "", ""
    if ended and (code or found["column"] == "blocked"):
        log = config_module.state_dir() / "web" / f"demo-{ticket}.log"
        if log.is_file():
            lines = [
                line
                for line in log.read_text(errors="replace").splitlines()
                if line.strip() and not _noise(line)
            ]
            said = "\n".join(lines[-12:])
        cause, command = _demo_cause(api)
    return {
        "id": ticket,
        "title": found["title"],
        "url": found["url"],
        "column": found["column"],
        "status": found["status"],
        "progress": found["progress"],
        "running": process is not None and code is None,
        "code": code,
        "said": said,
        "cause": cause,
        "command": command,
    }


def doctor() -> dict[str, Any]:
    """`ponos doctor`, as the terminal prints it — to read, or to copy for support."""
    environment = {
        **os.environ,
        "NO_COLOR": "1",
        "PYTHONPATH": str(Path(__file__).resolve().parents[2]),
    }
    try:
        answered = subprocess.run(
            [sys.executable, "-m", "ponos", "doctor"],
            capture_output=True,
            text=True,
            timeout=180,
            env=environment,
            cwd=str(Path.home()),
        )
    except subprocess.TimeoutExpired:
        return {"code": -1, "text": "ponos doctor did not answer within three minutes"}
    return {"code": answered.returncode, "text": answered.stdout + answered.stderr}


def _github_token(held: str) -> dict[str, Any]:
    """The token's owner, asked of GitHub — or why it does not answer."""
    try:
        return {
            "state": "ok",
            "account": github_token.check(held)["login"],
            "via": "token",
            "said": "",
            "command": "",
        }
    except github_token.GithubTokenError as error:
        return {"state": "error", "account": "", "via": "token", "said": str(error), "command": ""}


def github() -> dict[str, Any]:
    """What the GitHub step shows: who answers (`_github`), and where a token is made."""
    return {**_github(), "create_url": github_token.CREATE_URL}


def _github() -> dict[str, Any]:
    """Which GitHub account a pull request would be opened as — or why none.

    `GH_TOKEN` in the environment is how a container is usually given one, and
    `gh` reads it without being logged in: asking `gh` who it is covers both.
    A GitHub App connected from the console comes first, as it does for the
    tickets — see github_app.py. A personal access token is the other choice
    (github_token.py): it comes first when `[github_access] mode` says so, and
    otherwise after the App.
    """
    if github_token.access().mode == "token" and (held := github_token.token()):
        return _github_token(held)
    for app in github_app.describe(with_repositories=False):
        if accounts := [one["account"] for one in app["installations"]]:
            return {
                "state": "ok",
                "account": f"{app['slug']}[bot] ({', '.join(accounts)})",
                "via": "app",
                "said": "",
                "command": "",
            }
    if held := github_token.token():
        return _github_token(held)
    via = "GH_TOKEN" if os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") else "gh"
    if not shutil.which("gh"):
        return {
            "state": "missing",
            "account": "",
            "via": via,
            "said": "gh is not installed",
            "command": "gh auth login",
        }
    try:
        answered = subprocess.run(
            ["gh", "api", "user", "--jq", ".login"],
            capture_output=True,
            text=True,
            timeout=provider.CHECK_TIMEOUT,
        )
    except (OSError, subprocess.SubprocessError) as error:
        return {
            "state": "error",
            "account": "",
            "via": via,
            "said": str(error),
            "command": "gh auth login",
        }
    account = answered.stdout.strip()
    if answered.returncode == 0 and account:
        return {"state": "ok", "account": account, "via": via, "said": "", "command": ""}
    said = (answered.stderr.strip().splitlines() or ["not signed in"])[0]
    return {"state": "missing", "account": "", "via": via, "said": said, "command": "gh auth login"}


def _machine(minimum_disk_mb: int, keyed: bool) -> dict[str, Any]:
    """What this machine lacks — gh aside: optional, and said on the GitHub line.

    `keyed` when a key answers the sessions: the CLI has no account to be signed into.
    """
    aside = {"gh", "claude login"} if keyed else {"gh"}
    needs = [
        need
        for need in prerequisites.check(config_module.state_dir(), minimum_disk_mb)
        if need.name not in aside
    ]
    return {
        "state": "error"
        if any(not need.ok and need.required for need in needs)
        else "missing"
        if any(not need.ok for need in needs)
        else "ok",
        "needs": [
            {
                "name": need.name,
                "ok": need.ok,
                "required": need.required,
                "said": need.said,
                "fix": need.fix,
            }
            for need in needs
        ],
    }


def save_channels(api: Api, payload: dict[str, Any]) -> dict[str, Any]:
    """The channels step: what was typed, the Telegram chat found, each one asked."""
    bot = _text(payload, "telegram_token")
    chat = _text(payload, "telegram_chat")
    values = {
        name: value
        for name, value in (
            ("notify.telegram.token", bot),
            ("notify.telegram.chat", chat),
            ("notify.slack.token", _text(payload, "slack_token")),
            ("notify.slack.channel", _text(payload, "slack_channel")),
        )
        if value
    }
    report = Report()
    if values:
        api.save_settings({"settings": values})
    problem = _telegram(api, report, bot) if bot and not chat else ""
    return {
        "steps": [list(step) for step in report.steps],
        "problem": problem,
        "channels": _channels(api),
    }


def _channels(api: Api) -> list[dict[str, Any]]:
    answered = []
    for channel in channels.open(api.config.notify):
        try:
            answered.append({"name": channel.name, "ok": True, "said": channel.check()})
        except channels.ChannelError as error:
            answered.append({"name": channel.name, "ok": False, "said": str(error)})
    return answered


# -- what it all amounts to ---------------------------------------------------


def _seen() -> Path:
    return config_module.state_dir() / "first-connection"


def pending() -> bool:
    """Is this a fresh container whose steps nobody has gone through yet?

    A board is usable from the first second, and a console claimed from
    the environment has no account to ask for: nothing in the configuration
    says the installation is unfinished, which is why the Dokploy template
    opened straight on an empty board. So the steps are remembered instead — a
    file in the state volume, written when somebody reaches the summary — and
    asked for until then. A container only: a machine that installed itself
    with `install.sh` was never sent to the steps by this, and an upgrade must
    not start now.
    """
    return config_module.in_container() and not _seen().exists()


def _departed() -> Path:
    return config_module.state_dir() / "first-connection-github"


def leaving_for_github(from_the_steps: bool) -> None:
    """Remember whether the trip to GitHub under way left from the first connection."""
    mark = _departed()
    if not from_the_steps:
        mark.unlink(missing_ok=True)
        return
    disk.private_dir(mark.parent)
    disk.write_private(mark, f"{__version__}\n")


def unfinished() -> bool:
    """Is somebody still in the middle of the first connection?

    For a return from GitHub that does not say where it started. `pending` only
    speaks for a container, so a machine is told by the trip it last started.
    """
    return pending() or (not _seen().exists() and _departed().exists())


def finish() -> dict[str, Any]:
    """Remember that the steps were gone through: they are not offered again."""
    seen = _seen()
    disk.private_dir(seen.parent)
    disk.write_private(seen, f"{__version__}\n")
    return {"ok": True}


def _board(api: Api) -> dict[str, Any]:
    """The board this console reads, and how many tickets are on it."""
    drawn: dict[str, Any] = {"state": "ok", "tickets": None, "said": ""}
    try:
        drawn["tickets"] = len(api.board().get("tickets", []))
    except Exception as error:  # the summary says it, it does not fail on it
        logger.exception("setup: the board could not be read", extra=log.FILE_ONLY)
        return {**drawn, "state": "error", "said": str(error).splitlines()[0]}
    return drawn


def _known(api: Api) -> int | None:
    """How many projects the board holds, or None when they could not be read."""
    try:
        return sum(1 for row in api.all_projects()["projects"] if _own(row))
    except Exception:  # the summary says what it can, it does not fail on it
        logger.exception("setup: the projects could not be read", extra=log.FILE_ONLY)
        return None


def _context(api: Api) -> dict[str, Any]:
    """Whether every ticket is told something. Nobody has to write it: never "missing"."""
    try:
        return {"written": bool(str(api.context()["text"]).strip())}
    except Exception:  # the summary says what it can, it does not fail on it
        logger.exception("setup: the context could not be read", extra=log.FILE_ONLY)
        return {"written": False}


def summary(api: Api) -> dict[str, Any]:
    """The installation at a glance: one entry per thing that has to work.

    Each has a `state` — ok, missing, or error — and what the page needs to say
    it in its own words; the sentences are the page's, so they can be
    translated, and what comes from here is data: an account, a masked key, a
    count. Nothing secret leaves: a key goes out as its first and last letters.
    """
    configuration = api.config
    which = provider.chosen(configuration)
    claude: dict[str, Any] = {
        "state": "ok",
        "provider": which,
        "stated": configuration.claude.provider,
        "account": "",
        "key": "",
        "route_sessions": configuration.openrouter.route_sessions,
        "said": provider.problem(configuration),
    }
    if claude["said"]:
        claude["state"] = "missing"
    elif which == "cli":
        login = provider.cli_login()
        claude.update(
            state="ok" if login.ok else "missing",
            account=login.said if login.ok else "",
            said="" if login.ok else login.said.removeprefix("not signed in — "),
        )
    elif which == "api_key":
        claude["key"] = provider.masked(configuration.claude.api_key)
    else:
        claude["key"] = provider.masked(configuration.openrouter.key)

    runner = configuration.runner
    model = {
        "state": "ok",
        "model": runner.model,
        "auto": runner.auto_model,
        "said": "",
    }

    active = [channel.name for channel in channels.open(configuration.notify)]
    return {
        "machine": _machine(runner.min_free_disk_mb, keyed=which != "cli"),
        "provider": claude,
        "model": model,
        "board": _board(api),
        "github": github(),
        "projects": {**_projects(configuration), "known": _known(api)},
        "context": _context(api),
        "channels": {"state": "ok" if active else "missing", "active": active},
        "environment": {
            "state": "ok",
            "container": config_module.in_container(),
            "version": __version__,
        },
    }
