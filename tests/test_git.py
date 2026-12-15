"""`git.py`: worktrees, branches, and the repository they never touch."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import time
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, cast

from support import (
    _bare_runner,
    _board_runner,
    _BoardClient,
    _config,
    _git_answering,
    _github,
    _reviewed,
    _state_home,
    case,
)

from ponos import db, github_checks, journal, projects, state, store, voice, workspace
from ponos import git as git_module
from ponos import ticket as ticket_module
from ponos.runner import Runner
from ponos.web import api as web_api
from ponos.web import base as web_base

# -- worktrees ---------------------------------------------------------------


def _client(runner: Runner) -> _BoardClient:
    """The fake board `_board_runner` gave the runner, to read and move what it holds."""
    return cast(_BoardClient, runner.client)


def _worktree_for(
    branch: str = "ticket/le-header-9d2cb790",
    *,
    refs: tuple[str, ...] = ("main", "origin/main"),
    held: str = "",
    held_here: bool = False,
    commits: int = 0,
    dirty: bool = False,
    rebase: str = "",
    path_exists: bool = False,
) -> tuple[git_module.Worktree | git_module.GitError, list[list[str]]]:
    """Make the ticket's worktree against an invented repository.

    `refs` is what git can resolve, `held` the worktree that already has the
    branch checked out — `held_here` when that worktree is the ticket's own —
    and `rebase` what a rebase would print instead of working.
    Returns what `add_worktree` answered — or the GitError it raised — and every
    command it ran, which is where the interesting part of this lives.
    """

    commands: list[list[str]] = []

    def fake(args: list[str], cwd: Path | str, timeout: int = 300, **_: Any) -> git_module.Result:
        commands.append(list(args))
        head = args[:1]
        if args[:3] == ["rev-parse", "--verify", "--quiet"]:
            return git_module.Result(0 if args[3] in refs else 1, "", "")
        if args[:2] == ["worktree", "list"]:
            listing = f"worktree {held}\nHEAD abc\nbranch refs/heads/{branch}\n" if held else ""
            return git_module.Result(0, listing, "")
        if head == ["rev-list"]:
            return git_module.Result(0, str(commits), "")
        if args[:2] == ["status", "--porcelain"]:
            return git_module.Result(0, "M src/x.py" if dirty else "", "")
        if args[:2] == ["rebase", "--autostash"]:
            if rebase:
                return git_module.Result(
                    1, f"CONFLICT (content): {rebase}", "error: could not apply"
                )
            return git_module.Result(0, "", "")
        return git_module.Result(0, "", "")

    with tempfile.TemporaryDirectory() as home:
        repo, path = Path(home) / "repo", Path(home) / "worktrees" / "site-9d2cb790"
        if held_here:
            held = str(path)
        if path_exists:
            path.mkdir(parents=True)
            # What a worktree has instead of a repository: the file that points
            # back at the one it belongs to.
            registration = repo / ".git" / "worktrees" / "site-9d2cb790"
            registration.mkdir(parents=True)
            (path / ".git").write_text(f"gitdir: {registration}\n")
            # And the registration, pointing back: a worktree git knows, not an orphan.
            (registration / "gitdir").write_text(f"{path / '.git'}\n")
        with _git_answering(git=fake):
            made: git_module.Worktree | git_module.GitError
            try:
                made = git_module.add_worktree(repo, path, branch, "main")
            except git_module.GitError as error:
                made = error
    return made, commands


def _one(commands: list[list[str]], prefix: list[str]) -> list[str]:
    """The one command that starts like that — there is never a second."""
    found = [command for command in commands if command[: len(prefix)] == prefix]
    assert len(found) == 1, f"{prefix} ran {len(found)} time(s): {commands}"
    return found[0]


def _aged_page(page_id: str, status: str, edited_days_ago: float) -> store.Page:
    edited = datetime.now(UTC) - timedelta(days=edited_days_ago)
    return store.Page(
        id=page_id,
        url="",
        title=page_id,
        properties={"statut": {"type": "status", "status": {"name": status}}},
        raw={"last_edited_time": edited.isoformat()},
    )


class _BoardOf:
    """A board that answers one query — every ticket — and nothing else."""

    def __init__(self, pages: list[store.Page], error: str = "") -> None:
        self._pages = pages
        self._error = error

    def query(self, database_id: str, filter_: dict[str, Any] | None = None) -> list[store.Page]:
        if self._error:
            raise store.StoreError(self._error)
        return self._pages


def _tidying(pages: list[store.Page], body: str = "", error: str = "", **constants: Any) -> Runner:
    runner = _bare_runner(_BoardOf(pages, error))
    runner.config = _config(body, **constants)
    runner._workspace = workspace.Workspace(tickets="db", projects="projects", agents="agents")
    return runner


def _aged(path: Path, days: float, *, directory: bool = True) -> Path:
    if directory:
        path.mkdir(parents=True)
        (path / "work.txt").write_text("x" * 1000)
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("log")
    moment = time.time() - days * 86400
    os.utime(path, (moment, moment))
    return path


@case
def a_pass_tidies_what_done_tickets_left_and_nothing_else(state_home: Path) -> None:
    """The ticket: 44 worktrees, 25 GB, because `clean` only ran when somebody
    typed it. A pass now applies the retention once a day — and the board says
    what may go: done for long enough, or a scratch directory nobody can reach."""
    tail = {
        name: f"{index:08x}"
        for index, name in enumerate(
            ["done", "fresh", "blocked", "review", "claimed", "gone", "gone2"], start=0x1A2B3C40
        )
    }
    pages = [
        _aged_page(f"page-{tail['done']}", "done", 30),
        _aged_page(f"page-{tail['fresh']}", "done", 2),
        _aged_page(f"page-{tail['blocked']}", "blocked", 30),
        _aged_page(f"page-{tail['review']}", "review", 30),
        _aged_page(f"page-{tail['claimed']}", "done", 30),
    ]
    worktrees, scratch = state_home / "worktrees", state_home / "scratch"
    done = _aged(worktrees / f"app-{tail['done']}", 30)
    done_scratch = _aged(scratch / f"deliver-{tail['done']}", 30)
    fresh = _aged(worktrees / f"app-{tail['fresh']}", 30)
    blocked = _aged(worktrees / f"app-{tail['blocked']}", 30)
    blocked_scratch = _aged(scratch / f"notes-{tail['blocked']}", 30)
    review = _aged(worktrees / f"app-{tail['review']}", 30)
    claimed = _aged(worktrees / f"app-{tail['claimed']}", 30)
    orphan = _aged(scratch / f"notes-{tail['gone']}", 30)
    orphan_worktree = _aged(worktrees / f"app-{tail['gone2']}", 30)
    (orphan_worktree / ".git").write_text("gitdir: /nowhere\n")
    no_repository = _aged(worktrees / ".vite", 30)
    young_orphan = _aged(scratch / f"kind-{tail['gone2']}", 1)
    old_log = _aged(state_home / "logs" / "old.jsonl", 30, directory=False)
    new_log = _aged(state_home / "logs" / "new.jsonl", 1, directory=False)
    state.claim(f"page-{tail['claimed']}", "validated")

    runner = _tidying(pages)
    tidied = runner.tidy()
    assert tidied is not None
    assert not done.exists() and not done_scratch.exists(), "done for a month: gone"
    assert not orphan.exists(), "a scratch directory whose ticket left the board: gone"
    assert not no_repository.exists(), "a folder no repository knows, on no ticket: gone"
    assert not old_log.exists() and new_log.exists()
    for kept in (
        fresh,
        blocked,
        blocked_scratch,
        review,
        claimed,
        orphan_worktree,
        young_orphan,
    ):
        assert kept.exists(), f"{kept.name} was removed"
    assert tidied.logs == 1 and tidied.freed >= 3000, tidied
    assert runner.tidy() is None, "once a day, not every pass"


@case
def the_tidy_removes_stale_temporary_folders_and_prunes_docker(state_home: Path) -> None:
    """The ticket: 37 000 `tmp*` folders in ~/.cache, 29 GB, none ever removed.
    A session's own TMPDIR goes after the retention, the legacy ones after two
    hours without a write — a folder still being written in stays — and Docker
    is pruned once, unless the key says no."""
    from support import REAL_PRUNE

    from ponos import leftovers

    cache = Path(os.environ["XDG_CACHE_HOME"])
    old_session = _aged(leftovers.tmp_root() / "session-a", 2)
    fresh_session = _aged(leftovers.tmp_root() / "session-b", 0.1)
    legacy = _aged(cache / "tmp-ponos", 1)
    busy = _aged(cache / "tmpabc", 1)
    other = _aged(cache / "pip", 30)
    # Abandoned for real: the files are old too, not only the folder.
    for path in (old_session, legacy):
        os.utime(path / "work.txt", (time.time() - 86400 * 2,) * 2)
    os.utime(busy / "work.txt", None)  # written to a minute ago, folder untouched
    asked: list[list[str]] = []

    def docker(args: list[str], timeout: int) -> str:
        asked.append(args)
        return ""

    real = leftovers.docker, leftovers.prune_docker
    leftovers.docker, leftovers.prune_docker = docker, REAL_PRUNE
    try:
        tidied = _tidying([], tmp_retention_hours=1).tidy(now=True)
        assert tidied is not None and tidied.tmp == 2 and tidied.docker, tidied
        assert [command[:2] for command in asked] == [
            ["image", "prune"],
            ["builder", "prune"],
            ["volume", "prune"],
        ]
        asked.clear()
        _tidying([], docker_prune=False).tidy(now=True)
        assert not asked, "docker_prune = false leaves Docker alone"
    finally:
        leftovers.docker, leftovers.prune_docker = real
    assert not old_session.exists() and not legacy.exists()
    for kept in (fresh_session, busy, other):
        assert kept.exists(), f"{kept.name} was removed"


@case
def a_session_works_in_a_tmpdir_of_its_own_that_goes_with_it(state_home: Path) -> None:
    from ponos import leftovers

    made = leftovers.make_tmp("abc/../def")
    assert made is not None and made.parent == leftovers.tmp_root() and made.is_dir()
    (made / "x").write_text("x")
    leftovers.drop_tmp(made)
    assert not made.exists()
    outside = state_home / "worktrees"
    outside.mkdir(parents=True)
    leftovers.drop_tmp(outside)
    assert outside.exists(), "only what make_tmp made is ever removed"


@case
def a_done_tickets_worktree_with_uncommitted_work_is_kept(state_home: Path) -> None:
    worktree = _aged(state_home / "worktrees" / "app-1a2b3c4d", 30)
    removed: list[Path] = []
    with _git_answering(
        repository_of=lambda _path: state_home,
        is_dirty=lambda _path: True,
        remove_worktree=lambda _repo, path: removed.append(path),
    ):
        _tidying([_aged_page("page-1a2b3c4d", "done", 30)]).tidy()
    assert worktree.exists() and not removed
    with _git_answering(
        repository_of=lambda _path: state_home,
        is_dirty=lambda _path: False,
        remove_worktree=lambda _repo, path: [removed.append(path), shutil.rmtree(path)],  # type: ignore[func-returns-value]  # both done, nothing to return
    ):
        _tidying([_aged_page("page-1a2b3c4d", "done", 30)]).tidy(now=True)
    assert removed == [worktree] and not worktree.exists()


@case
def a_board_that_cannot_be_read_tidies_the_logs_and_nothing_else(state_home: Path) -> None:
    """No board, no verdict: an unreadable one — or an empty one, which is more
    likely a board not read than a board whose every ticket was deleted —
    removes no directory at all."""
    scratch = _aged(state_home / "scratch" / "notes-1a2b3c4d", 30)
    log = _aged(state_home / "logs" / "old.jsonl", 30, directory=False)
    _tidying([], error="502 bad gateway").tidy()
    assert scratch.exists() and not log.exists()
    _tidying([]).tidy(now=True)
    assert scratch.exists(), "an empty board orphaned everything"


@case
def the_daily_tidy_forgets_the_mcp_clients_nobody_authorised(state_home: Path) -> None:
    """`/oauth/register` is open on the Internet: the tidy is what bounds it —
    whatever the retention says, since the rows were never anybody's."""
    from ponos.web import oauth

    abandoned = oauth.register({"redirect_uris": ["https://x.example/cb"]})["client_id"]
    with db.transaction() as connection:
        connection.execute(
            "UPDATE mcp_clients SET created_at = '2026-01-01T00:00:00+00:00' WHERE id = ?",
            (abandoned,),
        )
    tidied = _tidying([], log_retention_days=0).tidy(now=True)
    assert tidied is not None and tidied.records == 1, tidied
    assert oauth.client(abandoned) is None


@case
def the_retention_can_be_turned_off(state_home: Path) -> None:
    scratch = _aged(state_home / "scratch" / "notes-1a2b3c4d", 30)
    page = _aged_page("page-1a2b3c4d", "done", 30)
    _tidying([page], clean_done_worktrees=False).tidy()
    assert scratch.exists()
    _tidying([page], log_retention_days=0).tidy(now=True)
    assert scratch.exists()


@case
def the_retention_empties_the_database_of_what_the_logs_no_longer_hold(state_home: Path) -> None:
    """The ticket: `steps` kept for ever what the logs drop after two weeks, and
    the sync journal, the MCP calls and the transitions grew with every pass.
    The same retention now takes the steps of an old run — the run stays — and
    the old rows of the three trails, and the file gives the room back."""
    old_run = journal.Run.start(ticket="a" * 32)
    new_run = journal.Run.start(ticket="b" * 32)
    assert old_run.id is not None and new_run.id is not None, "both started"
    for run in (old_run, new_run):
        for index in range(200):
            run.event(
                {
                    "type": "assistant",
                    "message": {"content": [{"type": "text", "text": f"{index} " + "x" * 2000}]},
                }
            )
        run.end("done")
    month_ago = (datetime.now(UTC) - timedelta(days=30)).isoformat(timespec="seconds")
    now = datetime.now(UTC).isoformat(timespec="seconds")
    with db.transaction() as connection:
        connection.execute(
            "UPDATE runs SET started_at = ?, ended_at = ? WHERE id = ?",
            (month_ago, month_ago, old_run.id),
        )
        for at in (month_ago, now):
            connection.execute(
                "INSERT INTO sync_journal (at, what, page) VALUES (?, 'seen', 'p')", (at,)
            )
            connection.execute("INSERT INTO mcp_calls (at, tool) VALUES (?, 'move')", (at,))
            connection.execute(
                "INSERT INTO transitions (ticket, state, seen_at, ended_at) VALUES (?, 'ok', ?, ?)",
                (f"done-{at}", at, at),
            )
        connection.execute(
            "INSERT INTO transitions (ticket, state, seen_at) VALUES ('waiting', 'pending', ?)",
            (month_ago,),
        )
    pages = "PRAGMA page_count"
    before = db.connect().execute(pages).fetchone()[0]

    tidied = _tidying([]).tidy()

    assert tidied is not None and tidied.records == 200 + 3, tidied
    assert journal.steps(old_run.id)["steps"] == [], "the old run's steps went with its log"
    assert [run["id"] for run in journal.runs("a" * 32)] == [old_run.id], "the run itself stays"
    assert journal.steps(new_run.id)["count"] == 200, "a recent run keeps its steps"
    with db.transaction(immediate=False) as connection:
        for table in ("sync_journal", "mcp_calls"):
            ((at,),) = connection.execute(f"SELECT at FROM {table}").fetchall()
            assert at == now, table
        kept = connection.execute("SELECT ticket FROM transitions ORDER BY id").fetchall()
        assert kept == [(f"done-{now}",), ("waiting",)], "a transition still to run is work"
    after = db.connect().execute(pages).fetchone()[0]
    assert after < before * 0.75, "the room freed is given back to the disk"
    assert db.sizes()[1] == 0, "and the write-ahead log is folded in"


@case
def a_cancelled_ticket_loses_its_worktree_like_a_done_one_and_a_validated_one_keeps_it(
    state_home: Path,
) -> None:
    cancelled = _aged(state_home / "worktrees" / "app-1a2b3c41", 30)
    validated = _aged(state_home / "worktrees" / "app-1a2b3c42", 20)
    pages = [
        _aged_page("page-1a2b3c41", "cancelled", 30),
        _aged_page("page-1a2b3c42", "validated", 30),
    ]
    with _git_answering(
        repository_of=lambda _path: state_home,
        is_dirty=lambda _path: False,
        unpushed=lambda _path: 0,
        current_branch=lambda _path: "",
        remove_worktree=lambda _repo, path: shutil.rmtree(path),
    ):
        _tidying(pages).tidy()
    assert not cancelled.exists() and validated.exists()


@case
def a_forgotten_worktree_goes_unless_its_ticket_runs_or_it_holds_work_nobody_else_has(
    state_home: Path,
) -> None:
    tail = ["1a2b3c51", "1a2b3c52", "1a2b3c53", "1a2b3c54", "1a2b3c55", "1a2b3c56", "1a2b3c57"]
    pages = [
        _aged_page(f"page-{tail[0]}", "blocked", 40),
        _aged_page(f"page-{tail[1]}", "progress", 40),
        _aged_page(f"page-{tail[2]}", "blocked", 40),
        _aged_page(f"page-{tail[3]}", "blocked", 40),
        _aged_page(f"page-{tail[4]}", "blocked", 3),
    ]
    names = ["failed", "running", "dirty", "unpushed", "young", "gone", "stray"]
    places = {
        name: _aged(state_home / "worktrees" / f"app-{owner}", 3 if name == "young" else 40)
        for name, owner in zip(names, tail, strict=True)
    }
    # Not a worktree any repository knows, and no ticket on the board: a
    # folder nobody can ask for again, so it goes as the orphans do.
    (places["stray"] / "notes.txt").write_text("x")
    branches: list[str] = []

    def dirty(path: Path) -> bool:
        return path.name.endswith(tail[2])

    def unpushed(path: Path) -> int:
        return 2 if path.name.endswith(tail[3]) else 0

    def repository_of(path: Path) -> Path | None:
        return None if path.name.endswith(tail[6]) else state_home

    with _git_answering(
        repository_of=repository_of,
        is_dirty=dirty,
        unpushed=unpushed,
        current_branch=lambda path: f"ticket/{path.name}",
        remove_worktree=lambda _repo, path: shutil.rmtree(path),
        delete_branch=lambda _repo, branch: branches.append(branch),
    ):
        _tidying(pages, log_retention_days=0).tidy()
        gone = {name for name, path in places.items() if not path.exists()}
        assert gone == {"failed", "gone", "stray"}, gone
        assert sorted(branches) == [f"ticket/app-{tail[0]}", f"ticket/app-{tail[5]}"]
        # A ticket still in progress, and every one when it is turned off.
        again = _aged(state_home / "worktrees" / f"app-{tail[0]}", 40)
        _tidying(pages, stale_worktree_days=0).tidy(now=True)
        assert again.exists()
        # Nothing is guessed from a board that was not read.
        _tidying([]).tidy(now=True)
        assert again.exists()


@case
def a_low_disk_tidies_first_then_starts_nothing_and_leaves_the_ticket_in_ready() -> None:
    from ponos import resources

    runner = _tidying([])
    runner.dry_run = False
    runner._memory_warned, runner._disk_warned, runner._disk_tidied = False, False, 0.0
    runner.config.runner.min_free_memory_mb = 0
    runner.config.runner.min_free_disk_mb = 5000
    said: list[str] = []
    tidied: list[bool] = []
    runner.say = said.append  # type: ignore[method-assign, assignment]  # a double: what it says is kept

    def tidy(*, now: bool = False) -> None:
        tidied.append(now)

    runner.tidy = tidy  # type: ignore[method-assign]  # a double: the tidies are counted
    runner._notify = lambda *args, **kwargs: said.append("notified")  # type: ignore[method-assign]  # the same, for a notification
    original = resources.disk_mb
    try:
        resources.disk_mb = lambda path: (1000, 100000)
        assert not runner.room_for_a_session() and not runner.room_for_a_session()
        assert tidied == [True], "one tidy, not one per place"
        assert sum("1000" in line for line in said) == 1 and "notified" in said, said
        resources.disk_mb = lambda path: (9000, 100000)
        assert runner.room_for_a_session()
        runner.config.runner.min_free_disk_mb = 0
        resources.disk_mb = lambda path: (1, 100000)
        assert runner.room_for_a_session(), "zero switches the guard off"
        # A tidy that freed the room is the whole answer: the ticket starts.
        runner.config.runner.min_free_disk_mb = 5000
        runner._disk_tidied = 0.0
        measures = iter([(1000, 100000), (8000, 100000)])
        resources.disk_mb = lambda path: next(measures)
        assert runner.room_for_a_session()
    finally:
        resources.disk_mb = original


@case
def a_worktree_is_made_without_the_excluded_folders_and_the_main_checkout_keeps_them() -> None:

    assert git_module.exclusions(" docs/media/, ,assets ") == ["docs/media", "assets"]
    with tempfile.TemporaryDirectory() as home:
        repo, path = Path(home) / "repo", Path(home) / "worktrees" / "site-9d2cb790"
        for step in (
            ["init", "-q", "-b", "main"],
            ["config", "user.email", "t@t"],
            ["config", "user.name", "t"],
        ):
            assert (
                git_module.git(step, repo.mkdir() or repo).ok  # type: ignore[func-returns-value]  # made, then named
                if step[0] == "init"
                else git_module.git(step, repo).ok
            )
        (repo / "docs" / "media").mkdir(parents=True)
        (repo / "docs" / "media" / "promo.mp4").write_text("big")
        (repo / "src").mkdir()
        (repo / "src" / "a.py").write_text("x")
        assert git_module.git(["add", "."], repo).ok
        assert git_module.git(["commit", "-qm", "first"], repo).ok
        git_module.add_worktree(repo, path, "ticket/x-9d2cb790", "main", ["docs/media"])
        assert (path / "src" / "a.py").exists() and not (path / "docs" / "media").exists()
        assert not git_module.is_dirty(path), "an excluded folder is not a deletion"
        assert (repo / "docs" / "media" / "promo.mp4").exists()
        assert git_module.git(["status", "--porcelain"], repo).out == ""
        other = Path(home) / "worktrees" / "site-aaaaaaaa"
        git_module.add_worktree(repo, other, "ticket/y-aaaaaaaa", "main")
        assert (other / "docs" / "media" / "promo.mp4").exists(), (
            "nothing excluded, everything checked out"
        )


@case
def the_console_measures_the_disk_and_cleans_beside_the_daemon(state_home: Path) -> None:

    _aged(state_home / "scratch" / "notes-1a2b3c4d", 30)
    console = web_api.Api.__new__(web_api.Api)
    console._config = _config("")
    console._stamp = web_base._stamp(console._config.path)
    console._runner = _tidying([_aged_page("page-1a2b3c4d", "done", 30)])
    measured = console.disk()
    assert measured["sizes"]["scratch"] >= 1000 and measured["retention_days"] == 14
    # The daemon never lets go of its place: the tidy does not wait for it.
    with state.scheduling():
        cleaned = console.clean()
    assert cleaned["removed"] == 1 and cleaned["sizes"]["scratch"] == 0, cleaned


@case
def a_ticket_that_never_ran_gets_its_branch_drawn_fresh() -> None:
    made, commands = _worktree_for()
    assert voice.Voice().branch_note(made) == "", "nothing happened worth telling anyone about"
    assert isinstance(made, git_module.Worktree) and not made.reused
    assert commands[-1][:4] == ["worktree", "add", "-b", "ticket/le-header-9d2cb790"]
    assert not any(command[:1] == ["rebase"] for command in commands)


@case
def a_branch_left_by_an_earlier_attempt_is_picked_up_and_replayed() -> None:
    """The failure this whole thing exists to stop.

    A branch is named after the ticket's ID, so every attempt asks for the same
    one: a session that failed, or a pull request nobody merged, used to leave a
    branch that refused that ticket for ever — “already exists — ticket already
    handled?” on every pass, until somebody ran `clean` by hand. It is checked
    out again and rebased onto the newest base instead.
    """
    made, commands = _worktree_for(
        refs=("main", "origin/main", "refs/heads/ticket/le-header-9d2cb790"), commits=2
    )
    assert isinstance(made, git_module.Worktree) and made.reused, (
        "the push that follows is not a fast-forward any more"
    )
    note = voice.Voice().branch_note(made)
    assert "2 commit(s)" in note and "rebased onto `origin/main`" in note
    said = voice.Voice("fr").branch_note(made)
    assert said.startswith("La branche `ticket/le-header-9d2cb790` existait déjà"), said
    assert "rejouée sur `origin/main`" in said, "and the comment says it in its own voice"
    added = _one(commands, ["worktree", "add"])
    assert added[-1] == "ticket/le-header-9d2cb790", "checked out, not drawn again"
    assert "-b" not in added
    assert commands[-1] == ["rebase", "--autostash", "origin/main"]


@case
def a_branch_that_only_exists_on_origin_comes_back_with_its_commits() -> None:
    """A push that landed and a run that died after it: the work is on origin.

    Checking out a fresh branch of the same name would silently drop it — and
    the pull request open on it would sit there, describing commits nobody can
    see any more.
    """
    made, commands = _worktree_for(
        refs=("main", "origin/main", "refs/remotes/origin/ticket/le-header-9d2cb790"), commits=1
    )
    assert isinstance(made, git_module.Worktree) and made.reused
    note = voice.Voice().branch_note(made)
    assert "it was pushed but never merged" in note
    added = _one(commands, ["worktree", "add"])
    assert added[:4] == ["worktree", "add", "--track", "-b"]
    assert added[-1] == "origin/ticket/le-header-9d2cb790"


@case
def a_worktree_kept_for_a_post_mortem_is_worked_in_again() -> None:
    """`keep_worktree_on_failure` leaves the directory *and* the branch in it.

    Nothing needs creating there — the branch is already checked out where the
    ticket wants it. Asking git for it again would only be told that it is.
    """

    made, commands = _worktree_for(
        refs=("main", "origin/main", "refs/heads/ticket/le-header-9d2cb790"),
        held_here=True,
        path_exists=True,
    )
    assert isinstance(made, git_module.Worktree) and made.reused
    note = voice.Voice().branch_note(made)
    assert "its worktree was still there" in note
    assert not any(command[:2] == ["worktree", "add"] for command in commands)
    assert commands[-1] == ["rebase", "--autostash", "origin/main"]


@case
def a_branch_held_by_another_worktree_is_never_taken_from_it() -> None:
    """The one case that still stops the ticket, and it should.

    Two runs of the same ticket at once, or a worktree kept somewhere else: what
    is in there is someone's work in progress, and moving its branch out from
    under it would break both. The message says where it is and how to let go.
    """

    made, _commands = _worktree_for(
        refs=("main", "origin/main", "refs/heads/ticket/le-header-9d2cb790"),
        held="/somewhere/else",
    )
    assert isinstance(made, git_module.GitError)
    assert "/somewhere/else" in str(made) and "worktree remove" in str(made)


@case
def a_rebase_that_conflicts_is_undone_and_the_session_runs_anyway() -> None:
    """A conflict is not a reason to refuse the ticket a second time.

    The branch goes back to exactly what it was — an agent that opened on a
    half-applied rebase would spend its session resolving somebody else's merge
    — the session runs on it, and the comment says what it is behind on.
    """
    made, commands = _worktree_for(
        refs=("main", "origin/main", "refs/heads/ticket/le-header-9d2cb790"),
        commits=1,
        rebase="src/app.py",
    )
    assert isinstance(made, git_module.Worktree) and made.reused
    note = voice.Voice().branch_note(made)
    assert "reused as it stands" in note and "src/app.py" in note
    assert commands[-1] == ["rebase", "--abort"], "nothing is left half-applied"


@case
def a_replay_still_happens_where_git_has_no_identity_of_its_own() -> None:
    """The CI runner, the container, the server nobody configured.

    A rebase writes commits, and git refuses to write one where it cannot tell
    who is writing. The replay failed there for that, the failure read as the
    branch refusing to move, and the ticket landed in Blocked saying the pull
    request would not merge — true, and not the reason. The identity is a
    fallback: a machine that has one of its own keeps committing under it.
    """

    with tempfile.TemporaryDirectory() as home:
        repo = Path(home) / "repo"
        repo.mkdir()
        subprocess.run(["git", "init", "--quiet"], cwd=repo, check=True)

        bare = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull}
        with _patched_environ(bare):
            lent = git_module.identity(repo)
            assert lent["GIT_COMMITTER_EMAIL"], "a machine with no identity is lent one"
            assert lent["GIT_AUTHOR_NAME"] == lent["GIT_COMMITTER_NAME"]

            subprocess.run(
                ["git", "config", "user.email", "someone@example.invalid"], cwd=repo, check=True
            )
            assert git_module.identity(repo) == {}, "an identity of its own is left alone"


@contextmanager
def _patched_environ(values: dict[str, str]) -> Iterator[None]:
    previous = dict(os.environ)
    os.environ.clear()
    os.environ.update(values)
    try:
        yield
    finally:
        os.environ.clear()
        os.environ.update(previous)


@case
def a_repository_is_worked_under_the_account_its_owner_names() -> None:
    """Two GitHubs on one machine, and the command that goes out as the right one.

    Everything the runner asks `gh` about a repository — its name, its pull
    request, its merge — has to go out as the account that can see it. What
    designates it is the owner, read off whatever the caller has in hand: a
    remote, a pull request URL, or `owner/name` as a project page spells it.
    """

    for reference in (
        "https://github.com/Northwind/site/pull/12",
        "git@github.com:northwind/site.git",
        "https://github.com/northwind/site",
        "northwind/site",
    ):
        assert git_module.owner(reference) == "northwind", reference
    assert git_module.owner("site") == "", "a name alone designates no owner"

    asked: list[str] = []

    def token(account: str) -> str:
        asked.append(account)
        return f"gho-{account}" if account != "nobody" else ""

    accounts = {"northwind": "dev-northwind", "hermez-agency": "hermez-bot"}
    with _git_answering(account_token=token):
        assert git_module.token_for("northwind/site", accounts) == "gho-dev-northwind"
        assert (
            git_module.token_for("https://github.com/hermez-agency/x/pull/1", accounts)
            == "gho-hermez-bot"
        )
        # An owner nobody named, and a machine that names nobody: both are the
        # account `gh` is signed in as, which is what one GitHub always did.
        assert git_module.token_for("someone-else/x", accounts) == ""
        assert git_module.token_for("northwind/site", {}) == ""
        # And an account `gh` is not signed in as is not a ticket's problem:
        # `doctor` says so, the command runs as whoever is active.
        assert git_module.token_for("x/y", {"x": "nobody"}) == ""
    assert asked == ["dev-northwind", "hermez-bot", "nobody"], asked


@case
def a_gh_call_about_a_repository_carries_that_account_and_nothing_else() -> None:
    """The token reaches the command, and only through the environment.

    `GH_TOKEN` is what `gh` reads before anything on disk — and what the
    credential helper it installs reads too, which is how the push and the pull
    request that follows it go out as the same account.
    """

    seen: list[dict[str, Any]] = []

    class _Done:
        returncode, stdout, stderr = 0, "OPEN", ""

    def fake(
        args: list[str],
        cwd: Any = None,
        capture_output: bool = True,
        text: bool = True,
        timeout: int = 300,
        env: dict[str, str] | None = None,
    ) -> _Done:
        seen.append({"args": list(args), "env": env})
        return _Done()

    # `gh` is looked for before it is asked anything: a machine without it —
    # a CI runner, most of all — would otherwise skip the very call under test.
    original, original_which = subprocess.run, shutil.which
    subprocess.run = fake  # type: ignore[assignment]  # a double: what `gh` was given is kept
    shutil.which = lambda name, *rest, **kept: f"/usr/bin/{name}"  # type: ignore[assignment]  # a double: `gh` is there
    try:
        with _git_answering(account_token=lambda account: "gho-secret"):
            git_module.pull_request_state(
                "https://github.com/northwind/site/pull/3", {"northwind": "dev-northwind"}
            )
            git_module.pull_request_state("https://github.com/x/y/pull/3", {})
    finally:
        subprocess.run = original
        shutil.which = original_which

    assert seen[0]["env"]["GH_TOKEN"] == "gho-secret"
    assert seen[0]["env"]["GITHUB_TOKEN"] == "gho-secret"
    assert "--json" in seen[0]["args"], seen[0]["args"]
    assert seen[1]["env"] is None, "no account named, no environment touched"


@case
def only_a_merge_a_rebase_could_answer_is_retried() -> None:
    """A refusal about the branch, told apart from a refusal about the work.

    A base branch that moved is what replaying answers. A check still red, a
    review still missing, a branch whose policy forbids this merge: pushing the
    branch again would spend a CI run to be refused in the same words.
    """

    for refusal in (
        "gh pr merge: Pull request is not mergeable: the merge commit cannot be cleanly created",
        "GraphQL: Base branch was modified. Review and try the merge again.",
        "the head branch is out of date",
    ):
        assert git_module.is_behind(refusal), refusal
    for refusal in (
        "gh pr merge: Pull request is not mergeable: the base branch policy prohibits the merge",
        "GraphQL: 1 approving review is required by reviewers with write access",
        "Required status check “ci” is expected",
    ):
        assert not git_module.is_behind(refusal), refusal


@case
def a_merge_refused_for_being_behind_is_replayed_and_asked_again() -> None:
    """The gesture you would make by hand, and nobody should make ten times a day.

    A pull request opened this morning is behind by noon on a repository that
    takes ten tickets a day. The refusal is about the branch, not about the
    work, so the branch is replayed onto its base, pushed, and the merge is
    asked once more — and the ticket says so rather than coming back as a
    question.
    """

    runner = _board_runner([_reviewed("pbehind", "validated", "https://github.com/x/y/pull/1")], {})
    runner.config.runner.rebase = True
    runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project
    attempts: list[str] = []
    replayed: list[tuple[Any, ...]] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        attempts.append(url)
        if len(attempts) == 1:
            raise git_module.GitError("gh pr merge: Pull request is not mergeable")
        return "merged"

    def replay(
        repo: Path,
        branch: str,
        onto: str,
        workdir: Path,
        accounts: Any = None,
        settle: Any = None,
    ) -> str:
        replayed.append((repo, branch, onto))
        return ""

    with (
        _state_home(),
        _github({"https://github.com/x/y/pull/1": "OPEN"}, merge=merge),
        _git_answering(
            pull_request_branches=lambda url, accounts=None: ("ticket/le-header-9d2cb790", "main"),
            replay_pushed=replay,
        ),
    ):
        results = runner.deliver()

    assert len(attempts) == 2, "the merge was not asked again"
    assert replayed == [(Path("/repo"), "ticket/le-header-9d2cb790", "main")], replayed
    assert results[0]["status"] == "done", results
    said = _client(runner).comments_written[-1]
    assert "replayed onto" in said, said


@case
def a_replay_pushed_on_a_repository_with_ci_is_not_merged_before_its_checks(
    state_home: Path,
) -> None:
    """The commit just pushed has no check yet: an empty list is not a green one.

    GitHub takes a few seconds to declare the checks of a new head, and
    `merge_pull_request` read that silence as nothing red and nothing running —
    on a branch nobody protects, the replayed commit landed on `main` untested.
    So the ticket stays validated, and the next pass merges what CI has seen.
    """
    url = "https://github.com/x/y/pull/1"
    repo = state_home / "repo"
    (repo / ".github" / "workflows").mkdir(parents=True)
    runner = _board_runner([_reviewed("pfresh", "validated", url)], {})
    runner.config.runner.rebase = True
    runner._project_of = lambda ticket: projects.Project("Site", repo)  # type: ignore[method-assign]  # a double: the ticket\'s project
    attempts: list[str] = []
    replayed: list[tuple[Any, ...]] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        attempts.append(url)
        if len(attempts) == 1:
            raise git_module.GitError("gh pr merge: Pull request is not mergeable")
        return "merged"

    with (
        _github({url: "OPEN"}, merge=merge),
        _git_answering(
            pull_request_branches=lambda url, accounts=None: ("ticket/x-9d2cb790", "main"),
            replay_pushed=lambda *args, **kwargs: replayed.append(args) or "",  # type: ignore[func-returns-value]  # kept, and nothing to say
        ),
    ):
        first = runner.deliver()
        assert len(replayed) == 1 and len(attempts) == 1, (replayed, attempts)
        assert first == [], "merged in the same breath as the push"
        second = runner.deliver()

    assert len(replayed) == 1, "the next pass replays nothing GitHub did not refuse"
    assert second[0]["status"] == "done", second


@case
def a_merge_refused_for_anything_else_is_still_a_question() -> None:
    """Nothing is pushed again to answer a review that has not happened."""

    runner = _board_runner([_reviewed("preview", "validated", "https://github.com/x/y/pull/1")], {})
    runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project
    replayed: list[tuple[Any, ...]] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        raise git_module.GitError("gh pr merge: 1 approving review is required")

    with (
        _github({"https://github.com/x/y/pull/1": "OPEN"}, merge=merge),
        _git_answering(
            replay_pushed=lambda *args, **kwargs: replayed.append(args) or "",  # type: ignore[func-returns-value]  # kept, and nothing to say
        ),
    ):
        results = runner.deliver()

    assert not replayed, "a review that has not happened is not a stale branch"
    assert results[0]["status"] == "blocked", results


@case
def a_replay_that_conflicts_leaves_the_merge_refused() -> None:
    """The branch goes back as it was, and the ticket asks rather than guesses."""

    runner = _board_runner(
        [_reviewed("pconflict", "validated", "https://github.com/x/y/pull/1")], {}
    )
    # Resolution off: what is under test is the replay giving up, as it did
    # before conflicts were handed to a session — and as it still does then.
    runner.config.runner.resolve_conflicts = False
    runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project
    attempts: list[str] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        attempts.append(url)
        raise git_module.GitError("gh pr merge: Pull request is not mergeable")

    with (
        _state_home(),
        _github({"https://github.com/x/y/pull/1": "OPEN"}, merge=merge),
        _git_answering(
            pull_request_branches=lambda url, accounts=None: ("ticket/le-header-9d2cb790", "main"),
            replay_pushed=lambda *args, **kwargs: "CONFLICT (content): src/app.py",
        ),
    ):
        results = runner.deliver()

    assert len(attempts) == 1, "the merge is not asked again on a branch nothing moved"
    assert results[0]["status"] == "blocked", results


@case
def github_calling_a_pull_request_conflicting_is_heard_before_any_merge() -> None:
    """Asked first, rather than read in a refusal.

    A pull request GitHub already calls conflicting — or behind, on a
    repository that wants branches up to date — is replayed before the merge is
    asked at all: asking would only earn the refusal it has already announced.
    """

    url = "https://github.com/x/y/pull/1"
    runner = _board_runner([_reviewed("pdirty", "validated", url)], {})
    runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project
    attempts: list[str] = []
    replayed: list[tuple[Any, ...]] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        attempts.append(url)
        return "merged"

    with (
        _state_home(),
        _github({url: "OPEN"}, merge=merge, blockers={url: "BEHIND"}),
        _git_answering(
            pull_request_branches=lambda url, accounts=None: ("ticket/le-header-9d2cb790", "main"),
            replay_pushed=lambda *args, **kwargs: replayed.append(args) or "",  # type: ignore[func-returns-value]  # kept, and nothing to say
        ),
    ):
        results = runner.deliver()

    assert len(replayed) == 1 and len(attempts) == 1, (replayed, attempts)
    assert results[0]["status"] == "done", results

    for refusal in (
        "gh pr merge: GraphQL: Pull Request has merge conflicts (mergePullRequest)",
        "gh pr merge: the head branch is not up to date with the base branch",
    ):
        assert git_module.is_behind(refusal), refusal


@case
def a_replay_that_conflicts_is_handed_to_a_session_rather_than_to_you() -> None:
    """The conflict takes a place, like a publication; a project left out asks.

    Nothing is merged and nothing is blocked while the column is read: the
    ticket is named for a session — `_carry_out` — and the pass runs it at the
    next free place. A project named in `resolve_conflicts_except` keeps the
    old answer: the ticket asks.
    """
    url = "https://github.com/x/y/pull/1"
    for left_out, expected in (("", "session"), ("Autre, site ", "blocked")):
        runner = _board_runner([_reviewed("pconflict", "validated", url)], {})
        runner.config.runner.resolve_conflicts_except = left_out
        runner.under_reserve = lambda: 0.0  # type: ignore[method-assign]  # a double: credit to spare
        runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project

        def merge(
            url: str, method: str = "squash", accounts: Any = None, signed: bool = True
        ) -> str:
            raise AssertionError("a pull request GitHub calls conflicting is not merged as is")

        with (
            _state_home(),
            _github({url: "OPEN"}, merge=merge, blockers={url: "CONFLICTING"}),
            _git_answering(
                pull_request_branches=lambda url, accounts=None: (
                    "ticket/le-header-9d2cb790",
                    "main",
                ),
                replay_pushed=lambda *args, **kwargs: "CONFLICT in src/app.py",
            ),
        ):
            settled, sessions = runner.delivering()

        if expected == "session":
            assert not settled, settled
            assert [ticket.id for ticket, _ in sessions] == ["pconflict"], sessions
        else:
            assert not sessions, sessions
            assert settled[0]["status"] == "blocked", settled
            assert "src/app.py" in _client(runner).comments_written[-1]


@case
def a_base_that_keeps_moving_is_replayed_twice_then_asked_about(state_home: Path) -> None:
    """Two replays, and then a question rather than a third.

    A repository merging every ten minutes can move its base between the push
    and the merge, every time. The runner replays, pushes, is refused again —
    leaves the ticket validated for the next pass — and on the second refusal
    stops chasing: the ticket asks, and says why.
    """
    from ponos import delivery

    url = "https://github.com/x/y/pull/1"
    page = _reviewed("pmoving", "validated", url)
    replayed: list[tuple[Any, ...]] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:

        raise git_module.GitError("gh pr merge: Pull Request is not mergeable")

    passes: list[list[dict[str, Any]]] = []
    for _ in range(3):
        runner = _board_runner([page], {"blocked": "blocked"})
        runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project
        with (
            _github({url: "OPEN"}, merge=merge),
            _git_answering(
                pull_request_branches=lambda url, accounts=None: ("ticket/x-9d2cb790", "main"),
                replay_pushed=lambda *args, **kwargs: replayed.append(args) or "",  # type: ignore[func-returns-value]  # kept, and nothing to say
            ),
        ):
            passes.append(runner.deliver())
        if passes[-1]:
            break

    assert len(replayed) == delivery.MOST_REBASES == 2, replayed
    assert passes[0] == [], "the first refusal leaves it validated for the next pass"
    assert passes[-1][0]["status"] == "blocked", passes
    said = _client(runner).comments_written[-1]
    assert "2 times" in said and "`main`" in said, said


@case
def a_base_moved_by_the_runners_own_merges_is_not_held_against_the_ticket(state_home: Path) -> None:
    """Ten pull requests validated on one repository: the queue is not "a base that keeps moving".

    Each merge the runner makes leaves the others behind. Between two replays
    of this ticket the runner merged a sibling into the same repository, so the
    replay is owed to its own queue and the count starts again: the ticket is
    replayed a third time and merged, not blocked. With nothing merged by the
    runner in between, the limit holds — see the case above.
    """
    url = "https://github.com/x/y/pull/1"
    page = _reviewed("pqueued", "validated", url)
    replayed: list[tuple[Any, ...]] = []
    refusals = ["not mergeable"] * 5

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:

        if refusals:
            raise git_module.GitError(f"gh pr merge: Pull Request is {refusals.pop()}")
        return "merged"

    runner = _board_runner([page], {"blocked": "blocked"})
    runner._project_of = lambda ticket: projects.Project("Site", Path("/repo"))  # type: ignore[method-assign]  # a double: the ticket\'s project
    passes: list[list[dict[str, Any]]] = []
    for sibling in (2, 3, 4):
        with (
            _github({url: "OPEN"}, merge=merge),
            _git_answering(
                pull_request_branches=lambda url, accounts=None: ("ticket/x-9d2cb790", "main"),
                replay_pushed=lambda *args, **kwargs: replayed.append(args) or "",  # type: ignore[func-returns-value]  # kept, and nothing to say
            ),
        ):
            passes.append(runner.deliver())
        if passes[-1]:
            break
        # A sibling of the same repository, merged by this runner meanwhile.
        runner._landed_in(f"https://github.com/x/y/pull/{sibling}")

    assert len(replayed) == 3, (replayed, passes)
    assert passes[-1][0]["status"] == "done", passes


def _reading_checks(
    verdicts: list[str],
    failing: list[list[str]],
    on_base: list[str],
    rerun: bool = True,
    unstarted: str = "",
) -> tuple[str, str, list[str]]:
    """`_checked` against a CI that answers `verdicts` in turn, and what it was asked."""
    url = "https://github.com/x/y/pull/1"
    runner = _board_runner([], {})
    asked: list[str] = []
    verdicts, failing = list(verdicts), list(failing)

    def wait(url: str, worktree: Path, minutes: int, accounts: Any = None) -> str:
        asked.append("wait")
        return verdicts.pop(0)

    def again(url: str, accounts: Any = None) -> bool:
        asked.append("rerun")
        return rerun

    with _git_answering(
        wait_for_checks=wait,
        failing_checks=lambda url, accounts=None: failing.pop(0) if failing else [],
        unstarted_checks=lambda url, accounts=None: unstarted,
        rerun_failed_checks=again,
        failing_on=lambda url, base, accounts=None: asked.append(f"base {base}") or on_base,  # type: ignore[func-returns-value]  # asked, then answered
    ):
        checks, said = runner._checked(
            ticket_module.Ticket(_reviewed("t-1", "progress", "")), url, Path("/work"), "main"
        )
    return checks, said, asked


@case
def a_check_that_goes_green_once_run_again_is_a_flake_not_a_question() -> None:
    """The failed jobs are run again once, and the second verdict is the one kept."""
    checks, said, asked = _reading_checks(["failed", "passed"], [["frontend"]], [])
    assert checks == "passed", checks
    assert asked == ["wait", "rerun", "wait"], asked
    assert "`frontend`" in said and "flaky" in said, said

    checks, said, asked = _reading_checks(["passed"], [], [])
    assert (checks, asked) == ("passed", ["wait"]), "a green CI is not run again"


@case
def a_check_main_fails_too_is_the_bases_red_and_not_the_pull_requests() -> None:
    """Red twice, but red on the base as well: not the pull request's doing."""
    checks, said, asked = _reading_checks(
        ["failed", "failed"], [["frontend"], ["frontend"]], ["frontend", "core (3.11)"]
    )
    assert checks == "base-red", checks
    assert asked == ["wait", "rerun", "wait", "base main"], asked
    assert "`frontend`" in said and "`main`" in said, said


@case
def a_check_red_only_here_still_stops_the_merge_and_is_named() -> None:
    """The one red that is a question — and it says which checks, not “CI: red”."""
    checks, said, _ = _reading_checks(
        ["failed", "failed"], [["frontend"], ["core (3.11)", "frontend"]], ["frontend"]
    )
    assert checks == "failed", "one check red on main does not excuse another"
    assert "`core (3.11)`" in said and "`main`" in said, said

    # Nothing to run again (a check another app posts) and nothing gh can name:
    # red, as before — never green for want of knowing.
    checks, said, asked = _reading_checks(["failed"], [[]], ["frontend"], rerun=False)
    assert checks == "failed" and said == "CI: red.", (checks, said)
    assert asked == ["wait", "rerun"], asked


_NOT_STARTED = (
    "The job was not started because recent account payments have failed or your "
    "spending limit needs to be increased."
)


@case
def a_ci_github_never_started_is_said_as_such_and_not_run_again() -> None:
    """Red in two seconds, every job refused by GitHub's billing: nothing ran.

    It used to read “its checks fail” on every pull request of a private
    repository, and a forced merge stopped there without saying the one thing
    that mattered — not the code, the account. Running the jobs again would be
    refused the same way, so it is not asked.
    """
    with _state_home():
        checks, said, asked = _reading_checks(
            ["failed"], [["Tests", "Lint"]], [], unstarted=_NOT_STARTED
        )
        assert [hold["account"] for hold in state.billing_holds()] == ["x"]
    assert checks == "billing", checks
    assert asked == ["wait"], "neither run again nor compared with the base"
    assert said == (
        "CI: not started — GitHub Actions is blocked by the billing of the x account. "
        "The merge waits until it is settled."
    ), said

    # Refused for anything else, GitHub's own words are all there is to say.
    other = "The job was not started because the workflow was disabled."
    checks, said, asked = _reading_checks(["failed"], [["Tests"]], [], unstarted=other)
    assert (checks, asked) == ("unstarted", ["wait"]), (checks, asked)
    assert said == f"CI: did not start — GitHub says: {other}", said


@case
def only_the_accounts_billing_is_read_as_a_billing_refusal() -> None:
    from ponos import ci

    assert ci.billing(_NOT_STARTED)
    assert ci.billing(_NOT_STARTED.upper()), "whatever GitHub's case"
    assert not ci.billing("The job was not started because the workflow was disabled.")
    assert not ci.billing("")


@case
def a_forced_merge_says_on_the_ticket_why_the_ci_stopped_it() -> None:
    """The sentence `_checked` wrote, not a generic “its checks fail”."""
    from types import SimpleNamespace

    url = "https://github.com/x/y/pull/1"
    for checks, sentence in (
        ("failed", "CI: red on `core (3.11)`, where `main` is not."),
        ("unstarted", f"CI: did not start — GitHub says: {_NOT_STARTED}"),
        ("billing", "CI: not started — GitHub Actions is blocked by the billing of the x account."),
    ):
        runner = _board_runner([], {})
        runner._checked = lambda ticket, url, workdir, base, said=(checks, sentence): said  # type: ignore[method-assign, misc]  # a double: what the CI said
        job = SimpleNamespace(
            ticket=SimpleNamespace(id="p-forced"), workdir=Path("/work"), base="main"
        )
        merges: list[str] = []
        with (
            _state_home(),
            _github({}, merge=lambda *args, merges=merges, **kept: merges.append(args) or "merged"),
        ):
            why, later = runner._force_merge(job, url)  # type: ignore[arg-type]  # the three fields it reads of a job
        # Refused by the billing, it waits in validated with the account's other merges.
        expected: tuple[str, bool, list[str]] = (sentence, checks == "billing", [])
        assert (why, later, merges) == expected, (checks, why, later, merges)


@case
def the_files_of_a_pull_request_are_read_with_their_lines_and_nothing_when_gh_cannot_say() -> None:
    """What the Decide tab lists in place of the diff: each path, its lines added and removed."""
    said = {
        "files": [
            {"path": "src/a.py", "additions": 12, "deletions": 3},
            {"path": "docs/b.md", "additions": 0, "deletions": 7},
            {"path": "", "additions": 1, "deletions": 1},
        ]
    }
    answer = git_module.Result(0, json.dumps(said), "")

    def run(args: list[str], *rest: Any, **kept: Any) -> git_module.Result:
        assert args[:3] == ["gh", "pr", "view"] and args[-2:] == ["--json", "files"], args
        return answer

    original_which = shutil.which
    shutil.which = lambda name, *rest, **kept: f"/usr/bin/{name}"  # type: ignore[assignment]  # a double: every tool is there
    try:
        with _git_answering(run=run, token_for=lambda reference, accounts=None: ""):
            url = "https://github.com/x/y/pull/1"
            assert git_module.pull_request_files(url) == [
                {"path": "src/a.py", "additions": 12, "deletions": 3},
                {"path": "docs/b.md", "additions": 0, "deletions": 7},
            ]
            answer = git_module.Result(1, "", "no network")
            assert git_module.pull_request_files(url) == []
            answer = git_module.Result(0, "not json", "")
            assert git_module.pull_request_files(url) == []
    finally:
        shutil.which = original_which


@case
def an_older_gh_reads_the_checks_from_the_pull_request_itself() -> None:
    """`gh pr checks --json` is gh 2.48 and later; Ubuntu ships 2.46.

    Without the fallback every check read as unknown on such a machine — no
    names, nothing run again, no comparison with the base, and nothing the
    console could show — and a forced merge only ever said “its checks fail”.
    """

    rollup = {
        "statusCheckRollup": [
            {
                "__typename": "CheckRun",
                "name": "Tests",
                "status": "COMPLETED",
                "conclusion": "FAILURE",
                "detailsUrl": "https://github.com/x/y/actions/runs/38/job/116",
            },
            {
                "__typename": "CheckRun",
                "name": "Lint",
                "status": "COMPLETED",
                "conclusion": "SUCCESS",
                "detailsUrl": "https://github.com/x/y/actions/runs/38/job/117",
            },
            {
                "__typename": "CheckRun",
                "name": "Build",
                "status": "IN_PROGRESS",
                "conclusion": "",
                "detailsUrl": "https://github.com/x/y/actions/runs/38/job/118",
            },
            {
                "__typename": "StatusContext",
                "context": "GitGuardian",
                "state": "SUCCESS",
                "targetUrl": "https://dashboard.gitguardian.com",
            },
        ]
    }
    annotations = {"116": _NOT_STARTED, "117": ""}
    asked: list[list[str]] = []

    def run(args: list[str], *rest: Any, **kept: Any) -> git_module.Result:
        asked.append(args)
        if args[:3] == ["gh", "pr", "checks"]:
            return git_module.Result(1, "", "unknown flag: --json\n\nUsage:  gh pr checks")
        if args[:3] == ["gh", "pr", "view"] and "statusCheckRollup" in args:
            return git_module.Result(0, json.dumps(rollup), "")
        if args[:2] == ["gh", "api"]:
            job = next(part for part in args if "check-runs/" in part).split("/")[-2]
            return git_module.Result(0, annotations.get(job, ""), "")
        return git_module.Result(1, "", "")

    original_which = shutil.which
    shutil.which = lambda name, *rest, **kept: f"/usr/bin/{name}"  # type: ignore[assignment]  # a double: every tool is there
    try:
        with _git_answering(run=run, token_for=lambda reference, accounts=None: ""):
            url = "https://github.com/x/y/pull/1"
            listed = github_checks.checks(url)
            assert [(one["name"], one["bucket"]) for one in listed] == [
                ("Tests", "fail"),
                ("Lint", "pass"),
                ("Build", "pending"),
                ("GitGuardian", "pass"),
            ], listed
            assert listed[0]["link"].endswith("/actions/runs/38/job/116"), listed[0]
            assert github_checks.failing_checks(url) == ["Tests"]
            assert github_checks.unstarted_checks(url) == _NOT_STARTED
            assert any(
                "repos/x/y/check-runs/116/annotations" in part for one in asked for part in one
            )

            # One red check that did run is enough: that red is the code's.
            rollup["statusCheckRollup"][1]["conclusion"] = "FAILURE"
            assert github_checks.unstarted_checks(url) == ""
    finally:
        shutil.which = original_which


def _forcing(
    checks: str, refuses: str = "", blocker: str = "", options: list[str] | None = None
) -> tuple[tuple[str, bool], list[str]]:
    """`_force_merge` after a CI that said `checks`: what it answered, and the merges asked."""
    from types import SimpleNamespace

    url = "https://github.com/x/y/pull/1"
    runner = _board_runner([], {}, options)
    runner._checked = lambda ticket, url, workdir, base: (checks, "")  # type: ignore[method-assign]  # a double: what the CI said
    job = SimpleNamespace(ticket=SimpleNamespace(id="p-forced"), workdir=Path("/work"), base="main")
    merges: list[str] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        merges.append(url)
        if refuses:
            raise git_module.GitError(f"gh pr merge: {refuses}")
        return "merged"

    with _state_home(), _github({}, merge=merge, blockers={url: blocker} if blocker else {}):
        return runner._force_merge(job, url), merges  # type: ignore[arg-type]  # the fields it reads of a job


@case
def a_forced_merge_that_is_only_not_yet_is_left_to_the_validated_column() -> None:
    """Behind, conflicting, CI still running: postponed, never a question in review."""
    (why, later), merges = _forcing("passed", refuses="Head branch is out of date")
    assert later and "out of date" in why and len(merges) == 1, (why, later, merges)

    (why, later), merges = _forcing("pending", refuses="the base branch policy prohibits the merge")
    assert later and "still running" in why, (why, later)

    # GitHub already says so: not even asked.
    (why, later), merges = _forcing("passed", blocker="CONFLICTING")
    assert later and merges == [] and "conflicts with its base" in why, (why, later, merges)

    (why, later), _ = _forcing("passed")
    assert (why, later) == ("", False), "a merge that went through is not postponed"


@case
def a_forced_merge_that_is_a_question_still_waits_in_review() -> None:
    """Red here and only here, a rule of the branch, or no validated column to wait in."""
    (why, later), merges = _forcing("failed", blocker="BEHIND")
    assert not later and merges == [] and why == "its checks fail", (why, later, merges)

    (why, later), _ = _forcing("passed", refuses="the base branch policy prohibits the merge")
    assert not later and "policy" in why, (why, later)

    (why, later), merges = _forcing(
        "pending",
        refuses="Head branch is out of date",
        blocker="BEHIND",
        options=["review", "done"],
    )
    assert not later and len(merges) == 1, "without the column, nothing changes"


@case
def the_checks_gh_lists_are_read_into_names_and_runs_to_start_again() -> None:
    """`gh pr checks --json` and `gh run rerun`, as the runner asks them."""

    listed = [
        {
            "name": "frontend",
            "bucket": "fail",
            "link": "https://github.com/x/y/actions/runs/36840080436/job/110296847197",
        },
        {
            "name": "core (3.11)",
            "bucket": "pass",
            "link": "https://github.com/x/y/actions/runs/36840080436/job/110296847663",
        },
        {"name": "GitGuardian", "bucket": "fail", "link": "https://dashboard.gitguardian.com"},
    ]
    asked: list[list[str]] = []

    def run(args: list[str], *rest: Any, **kept: Any) -> git_module.Result:
        asked.append(args)
        if args[:3] == ["gh", "pr", "checks"]:
            # Exit 1, as gh answers with a check red — and the list printed all the same.
            return git_module.Result(1, json.dumps(listed), "")
        if args[:2] == ["gh", "api"]:
            return git_module.Result(0, "frontend\nfrontend\n", "")
        return git_module.Result(0, "", "")

    original_which, original_sleep = shutil.which, time.sleep
    shutil.which = lambda name, *rest, **kept: f"/usr/bin/{name}"  # type: ignore[assignment]  # a double: every tool is there
    time.sleep = lambda seconds: None
    try:
        with _git_answering(run=run, token_for=lambda reference, accounts=None: ""):
            url = "https://github.com/x/y/pull/1"
            assert github_checks.failing_checks(url) == ["GitGuardian", "frontend"]
            assert github_checks.rerun_failed_checks(url)
            assert [
                "gh",
                "run",
                "rerun",
                "36840080436",
                "--failed",
                "-R",
                "github.com/x/y",
            ] in asked
            assert len([one for one in asked if one[:3] == ["gh", "run", "rerun"]]) == 1
            assert github_checks.failing_on(url, "main") == ["frontend"]
            assert any("repos/x/y/commits/main/check-runs" in part for one in asked for part in one)
        with _git_answering(
            run=lambda *args, **kept: git_module.Result(1, "unknown flag: --json", "")
        ):
            assert github_checks.failing_checks("https://github.com/x/y/pull/1") == []
    finally:
        shutil.which = original_which
        time.sleep = original_sleep


_REPAIR_RUN = "https://github.com/x/y/actions/runs/7"


def _red_base(*, names: tuple[str, ...] = ("frontend",)) -> AbstractContextManager[None]:
    """`gh`, answering that the newest commit of the base fails these checks."""
    return _git_answering(
        base_failures=lambda url, base, accounts=None: [(name, _REPAIR_RUN) for name in names],
        failing_on=lambda url, base, accounts=None: list(names),
    )


def _forced_on_red_base(
    runner: Runner, page: store.Page, url: str
) -> tuple[tuple[str, bool], list[str]]:
    from types import SimpleNamespace

    runner._checked = lambda ticket, url, workdir, base: ("base-red", "")  # type: ignore[method-assign]  # a double: the base is red
    job = SimpleNamespace(
        ticket=ticket_module.Ticket(page),
        project=projects.Project("Site", Path("/repo")),
        workdir=Path("/work"),
        base="main",
    )
    merges: list[str] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        merges.append(url)
        return ""

    with _github({}, merge=merge):
        return runner._force_merge(job, url), merges  # type: ignore[arg-type]  # the fields it reads of a job


@case
def a_red_base_sets_the_pull_request_aside_and_opens_one_repair_for_all_of_them(
    state_home: Path,
) -> None:
    """Base red: no merge, no question, the card says so — and one ticket to repair it."""
    first, second = "https://github.com/x/y/pull/1", "https://github.com/x/y/pull/2"
    pages = [_reviewed("p1", "progress", first), _reviewed("p2", "progress", second)]
    with _red_base():
        runner = _board_runner(pages, {})
        (why, later), merges = _forced_on_red_base(runner, pages[0], first)
        assert later and merges == [] and "base is red" in why, (why, later, merges)
        assert state.waiting_for_base("p1") == ("main", first, ["frontend"])

        (why, later), merges = _forced_on_red_base(runner, pages[1], second)
        assert later and merges == [], (later, merges)
        assert state.waiting_for_base("p2")

    assert len(_client(runner).created) == 1, _client(runner).created
    title, values = _client(runner).created[0]
    assert title == "Repair main of Site", title
    assert values["statut"] == "ready" and values["Priorité"] == 75, values
    assert "`frontend`" in _client(runner).bodies[0] and _REPAIR_RUN in _client(runner).bodies[0]


@case
def the_repair_of_a_base_is_a_high_priority_code_bug(state_home: Path) -> None:
    url = "https://github.com/x/y/pull/1"
    page = _reviewed("p1", "progress", url)
    with _red_base():
        runner = _board_runner([page], {})
        _forced_on_red_base(runner, page, url)
    _, values = _client(runner).created[0]
    assert values["Type"] == "Code" and values["Sous-type"] == "Bug", values
    assert values["Priorité"] == 75, values


@case
def the_pull_request_of_a_repair_is_validated_without_waiting_for_a_review(
    state_home: Path,
) -> None:
    """A repair opened by the runner is merged once green; any other code ticket still waits."""
    project = projects.Project("Site", Path("/repo"))
    runner = _board_runner([], {})
    other = ticket_module.Ticket(_reviewed("p-other", "progress", ""))
    repair = ticket_module.Ticket(_reviewed("t-1", "progress", ""))
    state.repairing("x/y", "main", "t-1")  # the board spells ids with dashes
    assert runner._forced("code", project, other) == ""
    assert runner._forced("code", project, repair)
    assert runner._forced("writing", project, repair) == ""


@case
def a_repair_that_is_done_is_followed_by_a_new_one_if_the_base_is_red_again(
    state_home: Path,
) -> None:
    url = "https://github.com/x/y/pull/1"
    page = _reviewed("p1", "progress", url)
    with _red_base():
        runner = _board_runner([page], {})
        _forced_on_red_base(runner, page, url)
        _client(runner)._pages[-1].properties["statut"] = {
            "type": "status",
            "status": {"name": "done"},
        }
        _forced_on_red_base(runner, page, url)
    assert len(_client(runner).created) == 2, _client(runner).created


@case
def a_green_base_with_a_red_pull_request_keeps_the_pull_request_blocked() -> None:
    """Base green, the red is the pull request's: today's behaviour, nothing set aside."""
    checks, said, _ = _reading_checks(["failed", "failed"], [["frontend"], ["frontend"]], [])
    assert checks == "failed", "red here and not on the base is still the pull request's"


def _repairing(
    heads: list[str], ok: bool = True, then: str = "passed", pushed: list[Any] | None = None
) -> tuple[tuple[str, str, Any], tuple[str, str, Any] | None, list[tuple[Any, ...]], list[Any]]:
    """`_mend` of a pull request red by its own fault: what it answered, and the sessions sent.

    `heads` is what the branch is on in turn — before the session, after it —
    and `then` what the CI says once the fix is pushed.
    """
    from types import SimpleNamespace

    from ponos import session as session_module

    url = "https://github.com/x/y/pull/1"
    page = _reviewed("p1", "progress", url)
    runner = _board_runner([page], {})
    runner._body = lambda ticket, done=False: "Le titre est faux."  # type: ignore[method-assign, misc]  # a double: the ticket's body
    runner._add_cost = lambda *args: None  # type: ignore[method-assign]  # a double: nothing paid
    sessions: list[tuple[Any, ...]] = []
    heads = list(heads)

    def work(
        job: ticket_module.Job,
        template: str,
        subtype: bool = False,
        phase: str = "session",
        detail: str = "",
    ) -> session_module.Outcome:
        sessions.append((job.body, template))
        return session_module.Outcome(
            ok=ok,
            blocked=not ok,
            session_id="s",
            summary="done" if ok else "unsure",
            log=Path("/log"),
            answer="- `settings.spec.ts` : locator exact\n\nRESULT: ok — x",
        )

    runner._run_session = work  # type: ignore[method-assign]  # a double: the repair's session
    runner._checked = lambda ticket, url, workdir, base: (then, "CI: " + then)  # type: ignore[method-assign]  # a double: the CI once pushed
    job = SimpleNamespace(
        ticket=ticket_module.Ticket(page),
        workdir=Path("/work"),
        base="main",
        branch="ticket/x",
    )
    job_copy = ticket_module.Job(
        ticket_module.Ticket(page),
        projects.Project("Site", Path("/repo")),
        branch="ticket/x",
        base="main",
        workdir=Path("/work"),
    )
    pushed = [] if pushed is None else pushed
    with (
        _state_home(),
        _git_answering(
            head=lambda workdir: heads.pop(0) if len(heads) > 1 else heads[0],
            failing_checks=lambda url, accounts=None: ["frontend"],
            failed_log=lambda url, accounts=None, most=6000: (
                "Error: locator resolved to 2 elements"
            ),
            pull_request_body=lambda url, accounts=None: "La PR.",
            rebasing=lambda workdir: False,
            is_dirty=lambda workdir: False,
            push_leased=lambda workdir, branch, was, accounts=None: (
                pushed.append((branch, was)) or ""  # type: ignore[func-returns-value]  # kept, then pushed
            ),
            comment_pull_request=lambda *args, **kwargs: None,
        ),
    ):
        first = runner._mend(job_copy, url, "CI: red.")
        second = runner._mend(job_copy, url, "CI: red.") if len(heads) else None
    del job
    return first, second, sessions, pushed


@case
def a_pull_request_red_by_its_own_fault_is_repaired_by_a_session_and_goes_on() -> None:
    """The log reaches the session; its fix is pushed on the branch; a green CI lets the merge go on."""
    from ponos import prompt as prompt_module

    (checks, said, outcome), _, sessions, pushed = _repairing(
        ["aaa", "bbb"], then="passed", pushed=[]
    )
    assert checks == "passed" and outcome is not None, (checks, said)
    assert pushed == [("ticket/x", "aaa")], pushed
    assert len(sessions) == 1 and sessions[0][1] is prompt_module.REPAIR, sessions
    brief = sessions[0][0]
    assert "`frontend`" in brief and "locator resolved to 2 elements" in brief, brief
    assert "locator exact" in said and "réparé" in said or "repaired" in said, said


@case
def a_pull_request_still_red_after_its_repair_is_blocked_once_without_a_second_session() -> None:
    """Red again after the fix: `failed` is returned, and the same red never costs two sessions."""
    pushed: list[Any] = []
    (checks, said, _), _, sessions, _ = _repairing(["aaa", "bbb"], then="failed", pushed=pushed)
    assert checks == "failed" and "still red" in said, (checks, said)
    assert len(sessions) == 1

    # The head the repair pushed, and the one it started from, are both spent.
    runner_heads = ["aaa", "bbb"]
    (_, _, _), second, sessions, _ = _repairing(["aaa", "bbb", "bbb"], then="failed", pushed=[])
    assert second is not None and second[0] == "failed" and second[2] is None, second
    assert len(sessions) == 1, "a second session was sent after the same red"
    del runner_heads


@case
def a_repair_that_answers_blocked_or_commits_nothing_pushes_nothing() -> None:
    (checks, said, outcome), _, sessions, pushed = _repairing(["aaa"], ok=False, pushed=[])
    assert checks == "failed" and outcome is not None and not pushed, (checks, pushed)
    assert "unsure" in said and "locator exact" in said, said

    (checks, said, _), _, sessions, pushed = _repairing(["aaa"], ok=True, pushed=[])
    assert checks == "failed" and not pushed and "committed nothing" in said, (said, pushed)


@case
def a_merge_that_took_a_repair_carries_its_cost_into_the_history(state_home: Path) -> None:
    """The repair is paid on top of the merge: the line written for it says so."""
    from ponos import session as session_module

    url = "https://github.com/x/y/pull/1"
    page = _reviewed("p1", "progress", url)
    runner = _board_runner([page], {})
    repair = session_module.Outcome(
        ok=True,
        blocked=False,
        session_id="s-repair",
        summary="",
        log=Path("/log"),
        seconds=30.0,
        cost_usd=0.4,
    )
    runner._checked = lambda ticket, url, workdir, base: ("failed", "CI: red.")  # type: ignore[method-assign]  # a double: red
    runner._mend = lambda job, url, checked: ("passed", "CI: passed.", repair)  # type: ignore[method-assign]  # a double: mended
    job = ticket_module.Job(
        ticket_module.Ticket(page),
        projects.Project("Site", Path("/repo")),
        branch="ticket/x",
        base="main",
        workdir=Path("/work"),
    )
    with _git_answering(
        begin_replay=lambda repo, branch, base, workdir, settle=None: git_module.Replay(
            workdir, was="aaa", onto="bbb", conflicts=[]
        ),
        push_leased=lambda workdir, branch, was, accounts=None: "",
        comment_pull_request=lambda *args, **kwargs: None,
        merge_pull_request=lambda url, method="squash", accounts=None, signed=True: "merged",
    ):
        done = runner._resolved(job, url)
    assert done is not None and done["status"] == "done", done
    assert done["cost_usd"] == 0.4, done


@case
def the_repair_attempts_of_a_ticket_are_kept_by_head_commit(state_home: Path) -> None:
    assert not state.mended("p1", "aaa")
    state.mending("p1", "aaa")
    assert state.mended("p1", "aaa") and not state.mended("p1", "bbb")
    assert not state.mended("p2", "aaa")
    state.forget_mending("p1", "aaa")
    assert not state.mended("p1", "aaa")


@case
def a_pull_request_set_aside_waits_for_a_green_base_then_goes_on_its_own(state_home: Path) -> None:
    """Still red: left alone, no merge asked. Green again: merged, and the card says so."""
    url = "https://github.com/x/y/pull/1"
    page = _reviewed("p1", "validated", url)
    merges: list[str] = []

    def merge(url: str, method: str = "squash", accounts: Any = None, signed: bool = True) -> str:
        merges.append(url)
        return "merged"

    state.wait_for_base("p1", "main", url, ["frontend"])
    runner = _board_runner([page], {})
    with (
        _github({url: "OPEN"}, merge=merge),
        _git_answering(failing_on=lambda url, base, accounts=None: ["frontend", "lint"]),
    ):
        assert runner.deliver() == [] and merges == []
        assert _client(runner).comments_written == [], "waiting is not said again at every pass"
    with (
        _github({url: "OPEN"}, merge=merge),
        _git_answering(failing_on=lambda url, base, accounts=None: []),
    ):
        done = runner.deliver()
    assert merges == [url] and done[0]["status"] == "done", (merges, done)
    assert state.waiting_for_base("p1") is None
    assert any("green again" in text for text in _client(runner).comments_written)


@case
def a_resolved_pull_request_on_a_red_base_goes_back_to_validated_without_a_question(
    state_home: Path,
) -> None:
    url = "https://github.com/x/y/pull/1"
    page = _reviewed("p1", "progress", url)
    with _red_base():
        runner = _board_runner([page], {})
        done = runner._left_for_base(
            ticket_module.Ticket(page),
            projects.Project("Site", Path("/repo")),
            url,
            "main",
            "record",
        )
        assert state.waiting_for_base("p1")
    assert done["status"] == "waiting" and done["reason"] == "merge.base-red", done
    status = [values["statut"] for _, values in _client(runner).written if "statut" in values]
    assert status == ["validated"], status
    assert "the base is red, it is not this pull request" in _client(runner).comments_written[-1]
    assert "Repair main of Site" in _client(runner).comments_written[-1]


@case
def the_failures_of_a_base_and_its_ci_at_push_are_read_from_gh() -> None:

    def answering(out: str, ok: bool = True) -> Callable[..., git_module.Result]:
        return lambda args, *rest, **kept: git_module.Result(0 if ok else 1, out, "")

    original_which = shutil.which
    shutil.which = lambda name, *rest, **kept: f"/usr/bin/{name}"  # type: ignore[assignment]  # a double: every tool is there
    try:
        url = "https://github.com/x/y/pull/1"
        with _git_answering(
            run=answering("frontend\thttps://github.com/x/y/runs/1\nlint\t"),
            token_for=lambda reference, accounts=None: "",
        ):
            assert github_checks.base_failures(url, "main") == [
                ("frontend", "https://github.com/x/y/runs/1"),
                ("lint", ""),
            ]
        repo = Path("/repo")
        for out, wanted in (
            ("[]", "none"),
            ('[{"conclusion": "skipped"}, {"conclusion": "skipped"}]', "skipped"),
            ('[{"conclusion": "skipped"}, {"conclusion": "failure"}]', "ran"),
            ("not json", ""),
        ):
            with _git_answering(
                run=answering(out),
                remote_url=lambda repo: "git@github.com:x/y.git",
                token_for=lambda reference, accounts=None: "",
            ):
                assert github_checks.ci_at_push(repo, "main") == wanted, (out, wanted)
        with _git_answering(
            run=answering("", ok=False),
            remote_url=lambda repo: "git@github.com:x/y.git",
            token_for=lambda reference, accounts=None: "",
        ):
            assert github_checks.ci_at_push(repo, "main") == "", "a question GitHub did not answer"
    finally:
        shutil.which = original_which


@case
def doctor_says_when_a_base_has_no_ci_at_push() -> None:
    from ponos import health

    with _git_answering(
        default_branch=lambda repo: "dev", ci_at_push=lambda repo, base, accounts=None: "none"
    ):
        assert "dev has no CI run at push" in health.base_without_ci(Path("/repo"))
    with _git_answering(
        default_branch=lambda repo: "dev", ci_at_push=lambda repo, base, accounts=None: "skipped"
    ):
        assert "only skipped" in health.base_without_ci(Path("/repo"))
    for found in ("ran", ""):
        with _git_answering(
            default_branch=lambda repo: "dev",
            ci_at_push=lambda repo, base, accounts=None, found=found: found,
        ):
            assert health.base_without_ci(Path("/repo")) == ""


@case
def a_resolution_report_is_what_the_session_wrote_above_its_verdict() -> None:
    from ponos import delivery

    answer = "- `a.py` : les deux gardés\nTests : verts.\n\n**RESULT: ok — résolu**"
    assert delivery._report_of(answer) == "- `a.py` : les deux gardés\nTests : verts."
    assert delivery._report_of("RESULT: ok — rien à dire") == ""


@case
def conflicts_are_resolved_everywhere_but_where_the_file_says_not() -> None:
    config = _config(resolve_conflicts_except="Northwind, Site vitrine")
    assert not config.runner.resolves_conflicts("site vitrine")
    assert config.runner.resolves_conflicts("Trader IA")
    off = _config(resolve_conflicts=False).runner
    assert not off.resolves_conflicts("Trader IA")


@case
def a_directory_holding_work_is_not_cleared_to_make_room() -> None:
    """Uncommitted changes under the ticket's path outrank the ticket."""

    made, _commands = _worktree_for(commits=0, dirty=True, path_exists=True)
    assert isinstance(made, git_module.GitError)
    assert "still holds work" in str(made) and "clean --force" in str(made)


@case
def a_residue_that_cannot_be_deleted_is_moved_aside_and_the_worktree_is_made(
    state_home: Path,
) -> None:
    """Files a container made as root: no right to delete them, still a ticket to run."""

    original = (shutil.rmtree, shutil.which)
    with tempfile.TemporaryDirectory() as home:
        root = Path(home)
        path = root / "worktrees" / "leadz-9d2cb790"
        (path / "vendor" / "lib").mkdir(parents=True)
        (path / "vendor" / "lib" / "a.php").write_text("x")
        (path / "vendor").chmod(0o500)  # nothing in it can be unlinked, as non-root
        try:
            # The deletion refused whatever the user is, and no Docker to ask.
            shutil.rmtree = lambda *_args, **_kept: None  # type: ignore[assignment]  # a double: refused
            shutil.which = lambda _name: None  # type: ignore[assignment]  # a double: no Docker
            aside = git_module.discard(path)
            assert not path.exists() and Path(aside).is_dir()
            assert Path(aside).parent == state_home / "leftovers"
            # Nothing but a directory git cannot be asked about: a fresh one is made.
            path.mkdir()
            made, _commands = _worktree_for(commits=0, path_exists=True)
            assert not isinstance(made, git_module.GitError)
        finally:
            shutil.rmtree, shutil.which = original
            for top in (root, state_home):
                for directory, _names, _files in os.walk(top):
                    os.chmod(directory, 0o700)


@case
def a_residue_is_emptied_by_a_container_when_docker_is_there() -> None:

    sent: list[list[str]] = []
    original = (shutil.rmtree, shutil.which, git_module.run)
    with tempfile.TemporaryDirectory() as home:
        path = Path(home) / "leadz-9d2cb790"
        path.mkdir()
        (path / "var").mkdir()

        def docker(args: list[str], *_rest: Any, **_kept: Any) -> git_module.Result:
            sent.append(list(args))
            original[0](path / "var")
            return git_module.Result(0, "", "")

        try:
            shutil.rmtree = lambda *_args, **_kept: None  # type: ignore[assignment]  # a double: refused
            shutil.which = lambda _name: "/usr/bin/docker"  # type: ignore[assignment]  # a double: Docker is there
            git_module.run = docker
            assert git_module.discard(path) == ""
        finally:
            shutil.rmtree, shutil.which, git_module.run = original
        assert not path.exists()
    assert sent and sent[0][:2] == ["docker", "run"] and "sh" not in sent[0] and "-c" not in sent[0]
    assert sent[0][-5:] == ["find", "/w", "-mindepth", "1", "-delete"]


@case
def a_directory_with_a_git_is_never_a_residue() -> None:

    with tempfile.TemporaryDirectory() as home:
        worktrees = Path(home) / "worktrees"
        # A clone: its `.git` is a directory, and nothing an orphan is made of either.
        (worktrees / "real-11111111" / ".git").mkdir(parents=True)
        (worktrees / "left-22222222" / "vendor").mkdir(parents=True)
        assert git_module.residues(worktrees) == [worktrees / "left-22222222"]
        assert git_module.discard(worktrees / "real-11111111") == ""
        assert (worktrees / "real-11111111" / ".git").exists()


@case
def clean_removes_a_residue_and_leaves_a_real_worktree() -> None:
    from ponos import __main__ as cli

    with tempfile.TemporaryDirectory() as home:
        root = Path(home)
        repo, worktrees = root / "repo", root / "ponos" / "worktrees"
        repo.mkdir()
        for args in (["init", "-q", "-b", "main"], ["commit", "-q", "--allow-empty", "-m", "x"]):
            subprocess.run(
                ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
                cwd=repo,
                check=True,
                capture_output=True,
            )
        real = worktrees / "real-11111111"
        worktrees.mkdir(parents=True)
        subprocess.run(
            ["git", "worktree", "add", "-q", str(real)], cwd=repo, check=True, capture_output=True
        )
        (worktrees / "left-22222222" / ".phpunit.cache").mkdir(parents=True)
        kept = cli._clear_residues(sorted(worktrees.iterdir()))
        assert not (worktrees / "left-22222222").exists()
        assert (real / ".git").exists() and kept == [real]


def _ticket_worktree(root: Path, branch: str = "ticket/le-header-9d2cb790") -> tuple[Path, Path]:
    """A real repository, and the ticket's worktree on its own branch, as `add_worktree` makes it."""
    repo, path = root / "repo", root / "worktrees" / "leadz-9d2cb790"
    repo.mkdir(parents=True)
    for args in (["init", "-q", "-b", "main"], ["commit", "-q", "--allow-empty", "-m", "x"]):
        subprocess.run(
            ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
            cwd=repo,
            check=True,
            capture_output=True,
        )
    (repo / "app.php").write_text("<?php\n")
    for args in (["add", "app.php"], ["commit", "-q", "-m", "app"]):
        subprocess.run(
            ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
            cwd=repo,
            check=True,
            capture_output=True,
        )
    git_module.add_worktree(repo, path, branch, "main")
    # What a project's tests in Docker leave, as root: nothing in it can be
    # unlinked by the runner's user.
    (path / "vendor" / "lib").mkdir(parents=True)
    (path / "vendor" / "lib" / "a.php").write_text("x")
    (path / "vendor").chmod(0o500)
    return repo, path


def _orphaned(repo: Path, path: Path) -> None:
    """What `git worktree remove --force` leaves when it stops half-way: the
    worktree's `.git` file, pointing at a registration that is no more."""
    marker = (path / ".git").read_text()
    shutil.rmtree(repo / ".git" / "worktrees")
    (path / ".git").write_text(marker)


def _writable(*tops: Path) -> None:
    for top in tops:
        for directory, _names, _files in os.walk(top):
            os.chmod(directory, 0o700)


@case
def a_worktree_that_cannot_be_emptied_leaves_no_orphan_behind(state_home: Path) -> None:
    """`git worktree remove --force` drops the registration and stops at the
    first file it cannot delete: what it leaves is put aside, never left in place."""

    original = shutil.which
    root = state_home / "ponos"
    try:
        shutil.which = lambda _name: None  # type: ignore[assignment]  # a double: no Docker
        repo, path = _ticket_worktree(root)
        git_module.remove_worktree(repo, path)
        assert not path.exists()
        aside = list((state_home / "leftovers").iterdir())
        assert [entry.name.startswith(path.name) for entry in aside] == [True]
        assert not git_module.is_orphan(aside[0]) and not (aside[0] / ".git").exists()
    finally:
        shutil.which = original
        _writable(state_home)


@case
def an_orphaned_worktree_is_cleared_and_the_ticket_gets_its_worktree(state_home: Path) -> None:
    """LN-389: a `.git` pointing at a registration git had already removed, and
    root's files under it — seven attempts refused with « already exists »."""

    original = shutil.which
    root = state_home / "ponos"
    branch = "ticket/le-header-9d2cb790"
    try:
        shutil.which = lambda _name: None  # type: ignore[assignment]  # a double: no Docker
        repo, path = _ticket_worktree(root, branch)
        _orphaned(repo, path)
        assert git_module.is_orphan(path)
        made = git_module.add_worktree(repo, path, branch, "main")
        assert made.cleared and (path / "app.php").exists()
        assert not git_module.is_orphan(path) and git_module.repository_of(path) == repo
    finally:
        shutil.which = original
        _writable(state_home)


@case
def an_orphaned_worktree_with_changes_stops_the_ticket_and_says_where(state_home: Path) -> None:

    original = shutil.which
    root = state_home / "ponos"
    branch = "ticket/le-header-9d2cb790"
    try:
        shutil.which = lambda _name: None  # type: ignore[assignment]  # a double: no Docker
        repo, path = _ticket_worktree(root, branch)
        (path / "app.php").write_text("<?php echo 'not committed';\n")
        _orphaned(repo, path)
        try:
            git_module.add_worktree(repo, path, branch, "main")
        except git_module.GitError as error:
            assert str(path) in str(error) and "mv " in str(error)
        else:
            raise AssertionError("an orphan holding changes was cleared")
        assert "not committed" in (path / "app.php").read_text()
        assert (path / "vendor" / "lib" / "a.php").exists() and git_module.is_orphan(path)
        assert not (state_home / "leftovers").exists()
    finally:
        shutil.which = original
        _writable(state_home)


@case
def a_clone_is_never_an_orphan() -> None:

    with tempfile.TemporaryDirectory() as home:
        clone = Path(home) / "leadz-9d2cb790"
        subprocess.run(["git", "init", "-q", str(clone)], check=True, capture_output=True)
        assert not git_module.is_orphan(clone)
        assert git_module.discard(clone) == "" and (clone / ".git").is_dir()
        # Nor a worktree whose registration is where it says, pointing back at it.
        registration = Path(home) / "repo" / ".git" / "worktrees" / "leadz"
        registration.mkdir(parents=True)
        worktree = Path(home) / "worktree"
        worktree.mkdir()
        (worktree / ".git").write_text(f"gitdir: {registration}\n")
        (registration / "gitdir").write_text(f"{worktree / '.git'}\n")
        assert not git_module.is_orphan(worktree)
        (registration / "gitdir").write_text(f"{Path(home) / 'elsewhere' / '.git'}\n")
        assert git_module.is_orphan(worktree)


@case
def a_ticket_branch_is_found_by_its_short_id_whatever_its_title() -> None:
    with tempfile.TemporaryDirectory() as home:
        repo = Path(home)
        for args in (["init", "-q", "-b", "main"], ["commit", "-q", "--allow-empty", "-m", "x"]):
            subprocess.run(
                ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
                cwd=repo,
                check=True,
                capture_output=True,
            )
        assert git_module.ticket_branch(repo, "ticket/", "9d2cb790") == ""
        for name in (
            "refs/remotes/origin/ticket/un-titre-pousse-9d2cb790",
            "refs/heads/ponos/backup/9d2cb790-20261024-101010",
            "refs/heads/ticket/un-autre-ticket-11111111",
        ):
            subprocess.run(["git", "update-ref", name, "HEAD"], cwd=repo, check=True)
        found = git_module.ticket_branch(repo, "ticket/", "9d2cb790")
        assert found == "ticket/un-titre-pousse-9d2cb790", "only pushed: found on origin"
        subprocess.run(
            ["git", "update-ref", "refs/heads/ticket/l-ancien-titre-9d2cb790", "HEAD"],
            cwd=repo,
            check=True,
        )
        found = git_module.ticket_branch(repo, "ticket/", "9d2cb790")
        assert found == "ticket/l-ancien-titre-9d2cb790", "the local one holds unpushed work"


@case
def only_a_replayed_branch_is_ever_force_pushed() -> None:
    """A rebase rewrites what origin already has, so the push stops being a

    fast-forward — and a ticket that came back with “the push was refused” for
    doing exactly what it was told to do would be the same dead end one step
    later. `--force-with-lease`, never `--force`: origin moving under us is
    still a refusal.
    """

    sent: list[list[str]] = []

    def fake(
        args: list[str], cwd: Path | str, timeout: int = 300, token: str = ""
    ) -> git_module.Result:
        sent.append(list(args))
        return git_module.Result(0, "", "")

    with _git_answering(git=fake):
        git_module.push(Path("/nowhere"), "ticket/le-header-9d2cb790")
        git_module.push(Path("/nowhere"), "ticket/le-header-9d2cb790", force=True)
    # Only the pushes: a push also asks the worktree which remote it is on, to
    # know which GitHub account it goes out under.
    pushes = [args for args in sent if args[0] == "push"]
    assert "--force-with-lease" not in pushes[0]
    assert "--force-with-lease" in pushes[1] and "--force" not in pushes[1]


@case
def two_tickets_of_one_repository_never_write_its_git_directory_at_once() -> None:
    """The pool runs two sessions of one project side by side, by default.

    Each one fetches, prunes and adds its worktree in the shared `.git`, and
    git takes a lock file for every one of those: two at once ended on
    "cannot lock ref", "could not lock config file", or a prune that took
    away a worktree still being made. Every command that writes there waits for
    the other ticket's to be done.
    """

    import threading

    busy: dict[str, int] = {}
    most: list[int] = []
    counting = threading.Lock()

    def fake(args: list[str], cwd: Path | str, timeout: int = 300, **_: Any) -> git_module.Result:
        where = str(cwd)
        with counting:
            busy[where] = busy.get(where, 0) + 1
            most.append(busy[where])
        time.sleep(0.005)
        with counting:
            busy[where] -= 1
        if args[:3] == ["rev-parse", "--verify", "--quiet"]:
            return git_module.Result(0 if args[3] == "origin/main" else 1, "", "")
        return git_module.Result(0, "", "")

    with tempfile.TemporaryDirectory() as home:
        repo = Path(home) / "repo"

        def one(index: int) -> None:
            path = Path(home) / "worktrees" / f"site-{index}"
            git_module.fetch(repo)
            git_module.add_worktree(repo, path, f"ticket/t-{index}", "main")
            git_module.remove_worktree(repo, path)

        with _git_answering(git=fake):
            threads = [threading.Thread(target=one, args=(index,)) for index in range(4)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
    assert max(most) == 1, f"{max(most)} git commands ran at once in the same repository"


@case
def four_worktrees_made_at_once_on_one_repository_all_come_out() -> None:
    """The load the pool puts on one repository, with a real git.

    Four tickets whose branches only exist on origin: each one fetches, then
    adds its worktree with `--track`, which writes `.git/config` — the one
    file two of them cannot hold at the same time.
    """

    from concurrent.futures import ThreadPoolExecutor

    with tempfile.TemporaryDirectory() as home:
        origin, repo = Path(home) / "origin.git", Path(home) / "repo"
        assert git_module.git(["init", "-q", "--bare", "-b", "main", str(origin)], home).ok
        assert git_module.git(["clone", "-q", str(origin), str(repo)], home).ok
        for step in (
            ["config", "user.email", "t@t"],
            ["config", "user.name", "t"],
            ["commit", "-q", "--allow-empty", "-m", "first"],
            ["push", "-q", "origin", "main"],
        ):
            assert git_module.git(step, repo).ok, step
        for index in range(4):
            assert git_module.git(
                ["push", "-q", "origin", f"main:refs/heads/ticket/t-{index}"], repo
            ).ok
        assert git_module.git(["fetch", "-q", "origin"], repo).ok
        for index in range(4):
            git_module.git(["update-ref", "-d", f"refs/remotes/origin/ticket/t-{index}"], repo)

        def one(index: int) -> Path:
            path = Path(home) / "worktrees" / f"site-{index}"
            git_module.fetch(repo)
            git_module.add_worktree(repo, path, f"ticket/t-{index}", "main")
            return path

        for _ in range(5):
            with ThreadPoolExecutor(4) as pool:
                made = list(pool.map(one, range(4)))
            assert all((path / ".git").is_file() for path in made)
            listed = git_module.git(["worktree", "list", "--porcelain"], repo).out
            assert all(f"branch refs/heads/ticket/t-{index}" in listed for index in range(4))
            for index, path in enumerate(made):
                git_module.remove_worktree(repo, path)
                git_module.delete_branch(repo, f"ticket/t-{index}")
                git_module.git(["config", "--remove-section", f"branch.ticket/t-{index}"], repo)


@case
def claude_codes_signature_is_taken_out_and_nothing_else() -> None:
    """The two lines Claude Code signs with go, in any model and case; the rest stays put."""
    body = (
        "Fix the header\n"
        "\n"
        "Claude Code was used to read the logs.\n"
        "Co-Authored-By: Bob <bob@example.com>\n"
        "\n"
        "🤖 Generated with [Claude Code](https://claude.com/claude-code)\n"
        "\n"
        "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n"
        "co-authored-by: Claude Sonnet 4.5 <noreply@anthropic.com>\n"
    )
    assert git_module.unsigned(body) == (
        "Fix the header\n"
        "\n"
        "Claude Code was used to read the logs.\n"
        "Co-Authored-By: Bob <bob@example.com>\n"
    )
    assert git_module.unsigned("Summary\n\nGenerated with Claude Code\n\n## Review\nok") == (
        "Summary\n\n## Review\nok"
    )
    untouched = "Nothing here\n\n\n\nCo-Authored-By: Ann <ann@example.com>\n"
    assert git_module.unsigned(untouched) is untouched


@case
def an_unsigned_pull_request_is_opened_without_the_signature() -> None:
    """Off: the body sent is cleaned, and a pull request already there is edited; on: as given."""
    asked: list[list[str]] = []

    def gh(command: list[str], **_: Any) -> git_module.Result:
        asked.append(command)
        if command[:3] == ["gh", "pr", "create"]:
            return git_module.Result(0, "https://github.com/x/y/pull/7", "")
        return git_module.Result(0, "", "")

    body = "Did it.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n"
    with tempfile.TemporaryDirectory() as directory:
        worktree = Path(directory)
        which = shutil.which
        shutil.which = lambda name: "/usr/bin/gh"  # type: ignore[assignment]  # a double: `gh` is there
        try:
            with _git_answering(
                run=gh, remote_url=lambda worktree: "", token_for=lambda *_, **__: ""
            ):
                git_module.open_pull_request(worktree, "feat: x", body, "main", signed=False)
                git_module.open_pull_request(worktree, "feat: x", body, "main")
        finally:
            shutil.which = which
    unsigned, signed = (command[command.index("--body") + 1] for command in asked)
    assert unsigned == "Did it.\n" and signed == body

    edited: list[list[str]] = []

    def existing(command: list[str], **_: Any) -> git_module.Result:
        edited.append(command)
        if command[:3] == ["gh", "pr", "view"] and "body" in command:
            return git_module.Result(
                0, "Done.\n\nCo-Authored-By: Claude <noreply@anthropic.com>", ""
            )
        return git_module.Result(0, "", "")

    with _git_answering(run=existing, token_for=lambda *_, **__: ""):
        assert git_module.unsign_pull_request("https://github.com/x/y/pull/7")
    assert edited[-1] == ["gh", "pr", "edit", "https://github.com/x/y/pull/7", "--body", "Done."]


@case
def the_logs_ceiling_spares_the_tickets_in_use(state_home: Path) -> None:
    """The ticket: `logs/` never goes over `log_max_mb`; the logs of a ticket that
    is running, blocked, in review or validated stay even past it, and the
    service journal with them."""
    pages = [
        _aged_page("page-aaaaaaa1", "blocked", 1),
        _aged_page("page-aaaaaaa2", "done", 1),
        _aged_page("page-aaaaaaa3", "validated", 1),
    ]
    logs = state_home / "logs"
    blocked = _aged(logs / "20261101-000001-aaaaaaa1.jsonl", 20, directory=False)
    validated = _aged(logs / "20261101-000002-aaaaaaa3.jsonl", 19, directory=False)
    done = _aged(logs / "20261101-000003-aaaaaaa2.jsonl", 10, directory=False)
    service = _aged(logs / "ponos.log", 30, directory=False)
    for path in (blocked, validated, done, service):
        path.write_bytes(b"x" * 600_000)
    runner = _tidying(pages)
    runner.config.runner.log_max_mb = 1
    found = runner.rotate_logs()
    assert found is not None and found.removed == 1 and found.blocked
    assert not done.exists()
    assert blocked.exists() and validated.exists() and service.exists()
