"""The Python's half of the tests that hold the rewrite of a session to it — see python.ts.

One command, its question as JSON on the standard input, its answer as JSON on the output.
"""

from __future__ import annotations

import dataclasses
import json
import sys
import time
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "src"))

from ponos import (  # noqa: E402
    channels,
    config,
    diagnostic,
    digest,
    goals,
    ideas,
    progress,
    prompt,
    schedules,
    session,
    voice,
)
from ponos.config import BrowserProfile  # noqa: E402
from ponos.runner import Runner  # noqa: E402
from ponos.ticket import Job  # noqa: E402


def stream(asked: dict[str, Any]) -> dict[str, Any]:
    """A session that has ended, read from its log: its steps, and what it came to."""
    log = Path(asked["log"])
    handle = session.Handle(
        session_id="s",
        pid=2**22 + 1,  # past pid_max: nobody's
        log=log,
        stderr=Path(asked["stderr"]),
        code=Path(asked["code"]),
        cwd=log.parent,
        started=time.time(),
    )
    steps: list[progress.Step] = []
    final, texts, code, interrupted, timed_out = session.follow(
        handle, on_event=lambda event: steps.extend(progress.describe(event))
    )
    outcome = session._outcome(
        final,
        texts,
        session_id="s",
        log=log,
        stderr_path=handle.stderr,
        seconds=0.0,
        code=code,
        interrupted=interrupted,
        timed_out=timed_out,
        timeout_minutes=30,
    )
    said = dataclasses.asdict(outcome)
    said["log"] = str(outcome.log)
    said["concluded"] = outcome.concluded
    said["signalled"] = session.signalled(outcome)
    said["lost"] = session.lost(outcome)
    return {
        "steps": [[step.label, step.detail, step.said] for step in steps],
        "outcome": said,
        "opened": session.pull_requests(log),
    }


def checked(ran: dict[str, Any] | None, skipped: str = "", shown: str = "") -> Any:
    """What `review.py` found of the local CI, as much of it as the prompt reads."""
    return SimpleNamespace(
        ran=SimpleNamespace(**ran) if ran else None,
        skipped=skipped,
        plan=SimpleNamespace(shown=shown),
    )


def constants(names: list[str]) -> list[str]:
    """The templates of `prompt.py`, as they are."""
    return [getattr(prompt, name) for name in names]


def prompts(asked: list[list[Any]]) -> list[str]:
    """Each `[name, positional, keywords]` asked of `prompt.py`."""
    answers: list[str] = []
    for name, given, keywords in asked:
        if name in ("build", "conversation"):
            given = [getattr(prompt, given[0], given[0])]
        if name in ("held_profiles", "unheld_profiles"):
            given = [
                [BrowserProfile(one["name"], Path(one["folder"]), one["identity"]) for one in some]
                for some in given
            ]
        if name == "review":
            keywords["ci"] = checked(**keywords["ci"])
        answers.append(getattr(prompt, name)(*given, **keywords))
    return answers


def commands(asked: list[dict[str, Any]]) -> list[list[str]]:
    """The command line of each session."""
    return [
        session._command(
            "/bin/claude",
            "s",
            **{
                **given,
                "fork": tuple(given["fork"]) if given.get("fork") else None,
                "mcp_config": Path(given["mcp_config"]) if given.get("mcp_config") else None,
            },
        )
        for given in asked
    ]


def ticket(asked: dict[str, Any]) -> dict[str, Any]:
    """One ticket of the board this process was given, prepared and carried out as a pass does.

    Only what would leave the machine is a double: the screen and the phones are lists.
    """
    shown: list[dict[str, Any]] = []
    sent: list[str] = []

    def notify(title: str, body: str, **rest: Any) -> None:
        shown.append({"title": title, "text": body, **rest})

    def announce(settings: config.Notify, text: str, **about: Any) -> int:
        sent.append(text)
        return 1

    runner = Runner(config.load(Path(asked["config"])), quiet=True)
    runner._notify = notify  # type: ignore[method-assign]  # a double: nothing on the screen
    channels.announce = announce
    (one,) = runner.requested(asked["ticket"])
    job = runner._guarded(one, runner.prepare, one)
    if not isinstance(job, Job):
        return {"job": None, "result": job, "shown": shown, "sent": sent}
    prepared = {
        "kind": job.kind,
        "model": job.model,
        "chosen": job.chosen,
        "branch": job.branch,
        "workdir": str(job.workdir),
        "body": job.body,
        "comments": job.comments,
        "notes": job.notes,
        "delivers": job.delivers,
    }
    result = runner._guarded(one, runner.execute, job)
    return {"job": prepared, "result": result, "shown": shown, "sent": sent}


def calendar(asked: list[dict[str, str]]) -> list[float | None]:
    """When each of these falls next, in seconds: a cadence, or a cron line."""
    found: list[float | None] = []
    for one in asked:
        after = datetime.fromisoformat(one["after"]).astimezone()
        moment = (
            schedules.cron(one["cron"], after=after)
            if "cron" in one
            else schedules.next_occurrence(one["cadence"], one["at"], one["day"], after=after)
        )
        found.append(moment.timestamp() if moment else None)
    return found


def proposing(asked: list[dict[str, Any]]) -> list[str]:
    """What is asked of a session for ideas, or for the scores of the candidates given."""
    answers: list[str] = []
    for one in asked:
        given = dict(one["given"])
        if "objectives" in given:
            given["objectives"] = [goals.Goal(**goal) for goal in given["objectives"]]
        candidates = [
            ideas.Idea(batch=None, scope="global", project="", kind="ticket", **idea)
            for idea in one["candidates"]
        ]
        answers.append(
            ideas.score_prompt(candidates, **given) if candidates else ideas.prompt(**given)
        )
    return answers


def captured(asked: dict[str, list[Any]]) -> dict[str, list[Any]]:
    """What a message from a phone is read as: a command, its project, its title."""
    commands = [channels.capture.parse(text) for text in asked["commands"]]
    return {
        "commands": [dataclasses.asdict(one) if one else None for one in commands],
        "projects": [list(channels.capture.project(*one)) for one in asked["projects"]],
        "titles": [list(channels.capture.title_of(text)) for text in asked["titles"]],
    }


def digests(asked: dict[str, Any]) -> dict[str, list[Any]]:
    """The period under way at each moment, and the message its figures make."""
    periods: list[Any] = []
    for one in asked["periods"]:
        settings = config.Notify(**one["settings"])
        now = datetime.fromisoformat(one["now"])
        period = digest.period(settings, now)
        key = period and f"{settings.digest}:{period[1].isoformat(timespec='minutes')}"
        starts = period and period[0].timestamp()
        periods.append([key, starts, digest.due(settings, now) is not None])
    texts = [
        digest.compose(
            voice.Voice(one["language"]),
            digest.count(one["entries"]),
            [tuple(waiting) for waiting in one["waiting"]],
            datetime.fromisoformat(one["start"]).astimezone(),
            datetime.fromisoformat(one["end"]).astimezone(),
            one["weekly"],
        )
        for one in asked["texts"]
    ]
    return {"periods": periods, "texts": texts}


def diagnostics(asked: dict[str, list[Any]]) -> dict[str, list[Any]]:
    """What a diagnostic is told with these accesses, and how the fixes it wrote are read."""
    told = [
        diagnostic.prompt(diagnostic.parse(one["access"]), one["variables"])
        for one in asked["prompts"]
    ]
    read = []
    for raw in asked["fixes"]:
        found, problem = diagnostic.fixes(raw)
        read.append([[dataclasses.asdict(fix) for fix in found], problem])
    return {"prompts": told, "fixes": read}


COMMANDS = {
    "captured": captured,
    "digests": digests,
    "diagnostics": diagnostics,
    "ideas": proposing,
    "calendar": calendar,
    "constants": constants,
    "stream": stream,
    "prompts": prompts,
    "commands": commands,
    "ticket": ticket,
}

if __name__ == "__main__":
    print(json.dumps(COMMANDS[sys.argv[1]](json.load(sys.stdin))))  # type: ignore[operator]
