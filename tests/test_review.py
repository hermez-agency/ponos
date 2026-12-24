"""`review.py`: what a review says, read back, and the one pick-up it is allowed."""

from __future__ import annotations

import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from support import _board_runner, _reviewed, case

from ponos import git as git_module
from ponos import local_ci, project_settings, projects, prompt, review, session
from ponos import ticket as ticket_module
from ponos.runner import Runner
from ponos.voice import Voice

# -- reading the verdict ---------------------------------------------------------


@case
def a_review_that_says_ok_has_no_point_and_one_that_says_nothing_has_no_verdict() -> None:
    assert review.verdict("Tout est là.\nREVIEW: ok") == []
    assert review.verdict("**REVIEW: OK**") == []
    assert review.verdict("Je n'ai rien trouvé.") is None, "no verdict line, no verdict"
    assert review.verdict("REVIEW: blocking") is None, "blocking, and nothing named"
    assert review.verdict("") is None


@case
def a_blocking_review_is_read_point_by_point_with_its_files() -> None:
    points = review.verdict(
        "J'ai lu le diff.\n"
        "> REVIEW: blocking\n"
        "- `src/ponos/review.py`: the cap is never applied\n"
        "* tests/test_review.py — no case for the limit\n"
        "\n"
        "1. the done criterion asks for a guide page\n"
    )
    assert points == [
        review.Point("src/ponos/review.py", "the cap is never applied"),
        review.Point("tests/test_review.py", "no case for the limit"),
        review.Point("", "the done criterion asks for a guide page"),
    ], points
    assert str(points[0]) == "`src/ponos/review.py`: the cap is never applied"
    assert str(points[2]) == "the done criterion asks for a guide page"


@case
def only_the_last_verdict_counts_and_no_more_than_the_cap_is_kept() -> None:
    assert review.verdict("REVIEW: blocking\n- a.py: x\n\nOn second thought:\nREVIEW: ok") == []
    many = "REVIEW: blocking\n" + "\n".join(f"- f{n}.py: reason {n}" for n in range(20))
    read = review.verdict(many)
    assert read is not None and len(read) == review.MOST, read
    assert read[0] == review.Point("f0.py", "reason 0"), "the most serious, first, are kept"
    # No bullets: every line after the verdict is a point.
    assert review.verdict("REVIEW: blocking\nsrc/a.ts: missing key") == [
        review.Point("src/a.ts", "missing key")
    ]


@case
def what_the_picked_up_session_fixed_and_left_is_read_from_its_lines() -> None:
    fixed, left = review.fixes(
        "J'ai repris les deux points.\n"
        "FIXED: src/a.py — the cap is applied\n"
        "- **LEFT:** docs/guide.md — out of the ticket\n"
        "RESULT: ok — done"
    )
    assert fixed == ["src/a.py — the cap is applied"], fixed
    assert left == ["docs/guide.md — out of the ticket"], left
    assert review.fixes("RESULT: ok — done") == ([], [])


@case
def the_pull_request_section_says_what_was_raised_fixed_and_left() -> None:
    points = [review.Point("a.py", "x"), review.Point("b.py", "y")]
    told = review.section(
        Voice("fr"), points, ["a.py — corrigé"], ["b.py — non"], "", finished=True
    )
    assert told.startswith("### Relecture\n"), told
    assert "2 points bloquants" in told and "- `a.py`: x" in told
    assert "Corrigés :\n- a.py — corrigé" in told and "Restants :\n- b.py — non" in told
    untold = review.section(Voice("en"), points, [], [], "both fixed", finished=True)
    assert "What the session says of it: both fixed" in untold, untold
    unfinished = review.section(Voice("en"), points[:1], [], [], "", finished=False)
    assert "1 blocking point" in unfinished and "did not finish" in unfinished, unfinished
    assert "Fixed:" not in unfinished


# -- what the reviewer is told ran ---------------------------------------------


def _asked(**values: Any) -> str:
    return prompt.review("T", "Corps", "main", "+x", "", **values)


def _ran(ok: bool, tail: str, code: int = 0, **values: Any) -> local_ci.Checked:
    run = local_ci.Run(ok, code, tail, 41.6, Path("/logs/ci.log"), **values)
    return local_ci.Checked(plan=local_ci.Plan(["sh"], "project", "make ci"), ran=run)


@case
def the_reviewer_is_told_a_green_ci_with_its_command_and_the_end_of_its_output() -> None:
    output = "\n".join(f"ligne {n}" for n in range(200)) + "\n12 passed"
    asked = _asked(ci=_ran(True, output))
    assert "with `make ci`: **green** (exit 0, 42s)" in asked, asked
    assert "12 passed" in asked and "ligne 0\n" not in asked, "only the end is shown"
    assert "It was not run" not in asked


@case
def the_reviewer_is_told_a_red_ci_and_that_it_is_blocking() -> None:
    asked = _asked(ci=_ran(False, "1 failed", code=3))
    assert "**red** (exit 3, 42s)" in asked and "1 failed" in asked, asked
    assert "a red CI above" in asked
    late = _asked(ci=_ran(False, "", code=-9, timed_out=True))
    assert "**red**: stopped before its end, out of time (42s)" in late, late


@case
def the_reviewer_is_told_the_ci_was_not_run_and_why() -> None:
    asked = _asked(ci=local_ci.Checked(skipped="local CI is off for this project"))
    assert "It was not run: local CI is off for this project." in asked, asked
    assert "**green**" not in asked and "**red**" not in asked
    assert "It was not run: the runner did not run it." in _asked()


@case
def the_reviewer_is_given_the_session_s_screenshots_when_there_are_some() -> None:
    folder = Path(tempfile.mkdtemp())
    assert review.captures(folder / "absent") == []
    assert "The session saved none." in _asked(captures=review.captures(folder))
    (folder / "mobile").mkdir()
    (folder / "mobile" / "liste.PNG").write_bytes(b"x")
    (folder / "notes.txt").write_text("non")
    found = review.captures(folder)
    assert len(found) == 1 and found[0].startswith(f"{folder / 'mobile' / 'liste.PNG'} (2"), found
    assert f"- {found[0]}" in _asked(captures=found)
    for n in range(review.MOST_CAPTURES + 2):
        (folder / f"{n:02}.png").write_bytes(b"x")
    assert review.captures(folder)[-1] == f"and 3 more in {folder}"


# -- the pass ----------------------------------------------------------------------


def _outcome(**values: Any) -> session.Outcome:
    fields: dict[str, Any] = {
        "ok": True,
        "blocked": False,
        "session_id": "s-ticket",
        "summary": "Fait.",
        "log": Path("/logs/x.jsonl"),
    }
    return session.Outcome(**{**fields, **values})


def _job() -> ticket_module.Job:
    root = Path(tempfile.mkdtemp())
    (root / "work").mkdir()
    (root / "work" / "CLAUDE.md").write_text("Un cas par module.", encoding="utf-8")
    page = _reviewed("p-ticket", "In progress", None)
    job = ticket_module.Job(
        ticket_module.Ticket(page),
        projects.Project(name="Northwind", path=root / "repository", page_id="proj-1"),
        branch="ticket/x",
        base="main",
        workdir=root / "work",
        body="Le titre.\n\n## Critère de fin\n- un test",
    )
    job.log = root / "run.jsonl"
    return job


@contextmanager
def _reviewing(
    *outcomes: session.Outcome, diff: str = "+une ligne"
) -> Iterator[tuple[Runner, list[dict[str, Any]]]]:
    """A runner whose sessions answer `outcomes` in turn, on a branch whose diff is `diff`."""
    runner = _board_runner([], {"review": "In review", "done": "Done"})
    runner.say = lambda message: None  # type: ignore[method-assign]  # a double: quiet
    asked: list[dict[str, Any]] = []
    queue = list(outcomes)

    def paid(ticket: str, prompt_text: str, **options: Any) -> session.Outcome:
        asked.append({"prompt": prompt_text, **options})
        return queue.pop(0)

    runner._paid = paid  # type: ignore[method-assign, assignment]  # a double: the outcomes above, in turn
    saved = git_module.branch_diff
    git_module.branch_diff = lambda worktree, base: diff
    try:
        yield runner, asked
    finally:
        git_module.branch_diff = saved


@case
def a_blocking_review_picks_the_session_up_once_and_never_twice(state_home: Path) -> None:
    job = _job()
    blocking = _outcome(
        session_id="s-review",
        answer="REVIEW: blocking\n- a.py: no test\n- b.py: no doc",
        cost_usd=0.01,
    )
    fixed = _outcome(
        answer="FIXED: a.py — test added\nLEFT: b.py — out of scope\nRESULT: ok — fait",
        summary="fait",
        cost_usd=0.2,
        turns=4,
    )
    with _reviewing(blocking, fixed) as (runner, asked):
        outcome = runner._self_review(job, _outcome(cost_usd=1.0, turns=10))
    assert len(asked) == 2, "one review, one pick-up — and no second review"
    read, again = asked
    assert read["permission_mode"] == "plan" and read["model"] == "sonnet", read
    assert not read.get("resume"), "the review is a session of its own"
    assert "## Critère de fin" in read["prompt"] and "+une ligne" in read["prompt"]
    assert "Un cas par module." in read["prompt"], "the project's CLAUDE.md was not given"
    assert again["resume"] and again["session_id"] == "s-ticket", again
    assert "1. `a.py`: no test" in again["prompt"], again["prompt"]
    assert outcome.cost_usd == 1.21 and outcome.turns == 14, "all three were the ticket's"
    assert outcome.summary == "Fait.", "the report is the first half's"
    assert "### Review" in job.review and "- a.py — test added" in job.review, job.review
    assert job.notes == [
        "Review: 2 blocking points, the session picked up once — fixed: 1, left: 1."
    ]


@case
def the_review_has_the_ticket_s_effort_only_on_the_ticket_s_model(state_home: Path) -> None:
    def ran(review_model: str) -> list[object]:
        job = _job()
        job.effort = "max"
        blocking = _outcome(answer="REVIEW: blocking\n- a.py: no test")
        with _reviewing(blocking, _outcome(answer="RESULT: ok — fait")) as (runner, asked):
            runner.config.runner.review_model = review_model
            runner._self_review(job, _outcome())
        return [one["effort"] for one in asked]

    assert ran("sonnet") == ["", "xhigh"], "a model of its own is not the ticket's to weigh"
    assert ran("") == ["xhigh", "xhigh"], "a maximum is the ticket's own session's"


@case
def a_review_with_nothing_blocking_adds_nothing_to_the_pull_request(state_home: Path) -> None:
    job = _job()
    with _reviewing(_outcome(answer="REVIEW: ok", cost_usd=0.01)) as (runner, asked):
        outcome = runner._self_review(job, _outcome(cost_usd=1.0))
    assert len(asked) == 1 and job.review == "", job.review
    assert job.notes == ["Review: nothing blocking."]
    assert outcome.cost_usd == 1.01, "the review is paid by the ticket all the same"


@case
def a_review_without_a_verdict_or_a_diff_changes_nothing(state_home: Path) -> None:
    job = _job()
    with _reviewing(_outcome(answer="Je regarde.")) as (runner, asked):
        runner._self_review(job, _outcome())
    assert len(asked) == 1 and job.review == "" and job.notes == []
    with _reviewing(_outcome(ok=False, error="boom", answer="REVIEW: blocking\n- a.py: x")) as (
        runner,
        asked,
    ):
        runner._self_review(job, _outcome())
    assert len(asked) == 1, "a review that failed is not handed back"
    with _reviewing(diff="") as (runner, asked):
        runner._self_review(job, _outcome())
    assert asked == [], "nothing committed against the base, nothing to read"


@case
def a_pick_up_that_does_not_finish_leaves_every_point_and_the_pull_request_opens(
    state_home: Path,
) -> None:
    job = _job()
    blocking = _outcome(answer="REVIEW: blocking\n- a.py: no test")
    with _reviewing(blocking, _outcome(ok=False, blocked=True, answer="RESULT: blocked — ?")) as (
        runner,
        _,
    ):
        outcome = runner._self_review(job, _outcome())
    assert outcome.ok, "the ticket's session stays the one it is judged on"
    assert "did not finish" in job.review and "Fixed:" not in job.review, job.review
    assert job.notes == [
        "Review: 1 blocking point; the session picked up on them did not finish — all left."
    ]


@case
def the_review_is_off_by_the_file_or_by_the_project(state_home: Path) -> None:
    job = _job()
    with _reviewing(_outcome(answer="REVIEW: ok")) as (runner, asked):
        runner.config.runner.self_review = False
        runner._self_review(job, _outcome())
        assert asked == [], "runner.self_review = false"
        project_settings.set_self_review("proj-1", "Northwind", True)
        runner._self_review(job, _outcome())
        assert len(asked) == 1, "the project's word over the file's"
        runner.config.runner.self_review = True
        project_settings.set_self_review("proj-1", "Northwind", False)
        runner._self_review(job, _outcome())
        assert len(asked) == 1, "turned off for the project"
    assert project_settings.self_review("proj-1") is False
    project_settings.set_self_review("proj-1", "Northwind", None)
    assert project_settings.self_review("proj-1") is None
