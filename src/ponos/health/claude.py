"""The Claude Code group: the binary, its version, who answers the sessions, the models."""

from __future__ import annotations

import re
import subprocess
import time
from datetime import datetime

from .. import config as config_module
from .. import credits, models, provider, session
from .check import ERROR, INFO, OK, PROBE_TIMEOUT, WARN, Check, _check, _fix, _installing

# A floor, not a measurement: Claude Code older than this is reported as too
# old before a ticket finds out. Raise it the day a flag the runner passes
# needs a newer one.
MINIMUM_CLAUDE = (2, 0, 0)


CLAUDE_INSTALL = "https://docs.claude.com/en/docs/claude-code/setup"


# Said and offered when the CLI is signed out and a key could answer in its
# place. Never done unasked: it changes who is billed.
SPARE_SAID = (
    "Claude Code is not signed in: no ticket starts. "
    "The {{name}} key saved here can answer instead."
)
SPARE_NAMES = {"openrouter": "OpenRouter", "api_key": "Anthropic"}
SPARE_LABELS = {"openrouter": "Use OpenRouter", "api_key": "Use the Anthropic key"}
SPARE_CONFIRM = (
    "The sessions run on {{name}} from now on, billed there as they are used rather than "
    "on your Claude subscription. You can change it back in Settings › Models and costs."
)

OPENROUTER_KEYS = "https://openrouter.ai/settings/keys"
# How long before an OpenRouter key ends the health page starts to say it.
KEY_ENDING_DAYS = 7


def _claude(config: config_module.Config) -> list[Check]:
    binary = session.available()
    found: list[Check] = []
    if not binary:
        found.append(
            _check(
                "claude.installed",
                ERROR,
                "Claude Code",
                "Claude Code is not installed on this machine.",
                cause="`claude` is not on the PATH of the runner.",
                url=CLAUDE_INSTALL,
                **_installing(
                    "claude", "Install Claude Code, then check that `claude --version` answers."
                ),
            )
        )
    else:
        found.append(_claude_version(binary))
    found.extend(_provider(config, installed=bool(binary)))
    return found


def _usage() -> Check:
    """Whether the subscription's usage can be read, which the reserve depends on — see credits.py."""
    reading = credits.read()
    if reading is None:
        seen = credits.last_read()
        return _check(
            "claude.usage",
            WARN,
            "Subscription usage",
            "Usage unknown — last read {{when}}: the reserve cannot hold.",
            params={"when": credits.moment(seen) if seen else "never"},
            cause="The usage endpoint did not answer, or the CLI's sign-in is missing or expired.",
            steps=["Run a session of Claude Code once so that it refreshes its sign-in."],
        )
    spent = ", ".join(
        f"{'session' if window.name == 'five_hour' else 'week'} {window.percent:.0f}%"
        for window in reading.windows
    )
    return _check(
        "claude.usage",
        OK,
        "Subscription usage",
        "{{spent}} — read {{when}}.",
        params={"spent": spent, "when": credits.moment(reading.read_at)},
    )


def _claude_version(binary: str) -> Check:
    try:
        printed = subprocess.run(
            [binary, "--version"], capture_output=True, text=True, timeout=PROBE_TIMEOUT
        ).stdout
    except (OSError, subprocess.SubprocessError):
        printed = ""
    version = re.search(r"\d+(?:\.\d+){1,2}", printed)
    if not version:
        return _check(
            "claude.version",
            WARN,
            "Claude Code version",
            "The version of Claude Code could not be read.",
            evidence=printed.strip(),
        )
    numbers = tuple(int(part) for part in version.group(0).split("."))
    numbers += (0,) * (3 - len(numbers))
    needed = ".".join(str(part) for part in MINIMUM_CLAUDE)
    if numbers < MINIMUM_CLAUDE:
        return _check(
            "claude.version",
            ERROR,
            "Claude Code version",
            "Claude Code {{version}} is older than {{needed}}.",
            params={"version": version.group(0), "needed": needed},
            cause="The runner passes flags that older versions do not know.",
            steps=["Update Claude Code: run `claude update`."],
            url=CLAUDE_INSTALL,
        )
    return _check(
        "claude.version",
        OK,
        "Claude Code version",
        "Claude Code {{version}} is installed at {{path}}.",
        params={"version": version.group(0), "path": binary},
    )


def _provider(config: config_module.Config, *, installed: bool) -> list[Check]:
    """Which account the sessions run on, and whether it would answer — see provider.py.

    No key leaves this machine here: the CLI's sign-in is asked of the CLI, and
    a key is said to be there or not. OpenRouter is asked about its own in
    `_openrouter`; whether Anthropic accepts one is the first connection's
    question, asked while somebody is there to fix it.
    """
    which = provider.chosen(config)
    name, detail = provider.describe(config)
    stated = config.claude.provider
    found = [
        _check(
            "claude.provider",
            OK,
            "Claude provider",
            "{{name}}: {{detail}} ({{origin}}).",
            params={
                "name": name,
                "detail": detail,
                "origin": f'claude.provider = "{stated}"' if stated else "claude.provider not set",
            },
        )
    ]
    if reason := provider.problem(config):
        found.append(
            _check(
                "claude.login",
                ERROR,
                "Claude connection",
                "Sessions have no way to answer: {{reason}}.",
                params={"reason": reason},
                cause="The provider the settings name is missing its key.",
                steps=["Choose a provider and give its key in Settings › Claude."],
            )
        )
    elif which == "cli":
        if not installed:
            return found
        login = provider.cli_login()
        if login.ok:
            found.append(
                _check(
                    "claude.login",
                    OK,
                    "Claude connection",
                    "Signed in: {{who}}.",
                    params={"who": login.said},
                )
            )
            if config.runner.wait_for_credits:
                found.append(_usage())
        else:
            spare = provider.spare(config)
            found.append(
                _check(
                    "claude.login",
                    ERROR,
                    "Claude connection",
                    SPARE_SAID if spare else "Claude Code is not signed in.",
                    params={"name": SPARE_NAMES[spare]} if spare else {},
                    fix=_fix("use_provider", SPARE_LABELS[spare], SPARE_CONFIRM, [], spare)
                    if spare
                    else None,
                    cause="No account was connected to the CLI on this machine.",
                    steps=[
                        "In a terminal on this machine, run `claude auth login` and follow the link."
                    ],
                    evidence=login.said,
                )
            )
    else:
        found.append(
            _check(
                "claude.login",
                OK,
                "Claude connection",
                "Sessions are answered by {{name}}: no Claude in Chrome, nothing to wait for, billed as it is used.",
                params={"name": provider.NAMES[which]},
            )
        )
    return found


def _openrouter(config: config_module.Config) -> list[Check]:
    """When the OpenRouter key ends and what is left on it, asked of OpenRouter.

    An error only when the sessions run there: a key that is merely available
    to them stops no ticket.
    """
    if not config.openrouter.key:
        return []
    bad = ERROR if provider.chosen(config) == "openrouter" else WARN
    title = "OpenRouter key"
    key = provider.openrouter_key(config.openrouter.key, config.openrouter.base_url)
    renew = [
        "Create a key on OpenRouter, then put it in Settings › Models and costs › OpenRouter key."
    ]
    now = time.time()
    if not key.ok:
        refused = key.said == "OpenRouter refused this key"
        return [
            _check(
                "claude.openrouter",
                bad if refused else WARN,
                title,
                "OpenRouter refuses this key."
                if refused
                else "OpenRouter could not say how this key stands.",
                cause="The key has ended, or was deleted." if refused else "",
                steps=renew if refused else [],
                url=OPENROUTER_KEYS if refused else "",
                evidence="" if refused else key.said,
            )
        ]
    params = {}
    if key.ends_at:
        params["end"] = datetime.fromtimestamp(key.ends_at).strftime("%Y-%m-%d")
    if key.left is not None:
        params["left"] = f"${max(key.left, 0):.2f}"
    said = {
        (True, True): "Ends on {{end}}, {{left}} left to spend.",
        (True, False): "Ends on {{end}}, with no spending limit.",
        (False, True): "No end date, {{left}} left to spend.",
        (False, False): "No end date and no spending limit.",
    }[("end" in params, "left" in params)]
    spent = key.left is not None and key.left <= 0
    ending = bool(key.ends_at) and key.ends_at - now < KEY_ENDING_DAYS * 24 * 3600
    ended = bool(key.ends_at) and key.ends_at <= now
    steps = [
        *(["Raise the limit of this key on OpenRouter."] if spent else []),
        *(renew if ending else []),
    ]
    return [
        _check(
            "claude.openrouter",
            bad if spent or ended else WARN if ending else OK,
            title,
            said,
            params=params,
            steps=steps,
            url=OPENROUTER_KEYS if steps else "",
        )
    ]


def _models(config: config_module.Config) -> list[Check]:
    """Which model a ticket runs on when it names none, and who finds the ideas."""
    runner = config.runner
    found: list[Check] = []
    if runner.auto_model:
        grid = runner.model_grid()
        found.append(
            _check(
                "claude.model",
                OK,
                "Models",
                "An empty Model is chosen by the rules: {{levels}}.",
                params={
                    "levels": ", ".join(
                        f"{level} {grid.model(level) or '—'}" for level in models.LEVELS
                    )
                },
            )
        )
        if not runner.auto_model_escalate:
            found.append(
                _check(
                    "claude.model",
                    INFO,
                    "Models",
                    "runner.auto_model_escalate = false: a failed run comes back on the same model.",
                )
            )
    else:
        found.append(
            _check(
                "claude.model",
                INFO,
                "Models",
                "runner.auto_model = false: an empty Model runs on {{model}}.",
                params={"model": runner.model or "the CLI's default model"},
            )
        )
    found.append(
        _check(
            "claude.ideas",
            OK,
            "Ideas model",
            "Ideas are found by {{model}}, ten at a batch (runner.ideas_model).",
            params={"model": runner.ideas_model or "the CLI's default model"},
        )
    )
    # Fable is a choice of a person on a ticket, never a setting.
    found.append(
        _check(
            "claude.fable",
            INFO,
            "Claude Fable",
            "Claude Fable only runs when a ticket's Model is set to it by hand; everything else, "
            "{{instead}} at most.",
            params={"instead": models.INSTEAD_OF_FABLE},
        )
    )
    return found
