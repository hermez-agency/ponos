"""`ponos clean`: what failures left behind."""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

from .. import config as config_module
from .. import conversation, git, github_checks, health, leftovers, state
from ..ticket import short_id
from .terminal import DIM, RESET, bad, ok, title, warn


def _branch_kept(
    repo: Path, worktree: Path, branch: str, base: str, accounts: dict[str, str] | None = None
) -> str:
    """Why this branch must outlive its worktree — empty when nothing is lost.

    A branch is named after the ticket's ID, so it is the same one on every
    attempt: one left behind by a failure makes `add_worktree` refuse the ticket
    for good. Removing it is therefore the point of `clean` — but that refusal
    is also what protects a session's work, so the branch only goes when it is
    established that nobody else holds what is on it.
    """
    if git.has_ref(repo, f"origin/{branch}"):
        url = github_checks.pull_request_on(repo, branch, accounts)
        if url:
            return f"it is pushed and its pull request is open — {url}"
    if not git.has_ref(repo, f"origin/{base}") and not git.has_ref(repo, base):
        return f"there is no {base} here to compare it against"
    ahead = git.commits_ahead(worktree, base)
    if ahead:
        return f"{ahead} commit(s) of its own are absent from {base}"
    if git.is_dirty(worktree):
        return "the worktree has changes that were never committed"
    return ""


def _sweep(directories: list[Path]) -> None:
    """Remove what `clean --force` was asked to — none of it in flight."""
    try:
        configuration = config_module.load()
        configured_base, accounts = configuration.runner.base_branch, configuration.github
    except config_module.ConfigError:
        configured_base, accounts = "", {}
    for directory in directories:
        if git.is_orphan(directory):
            # `_clear_residues` has weighed every orphan already, and said why
            # this one holds changes: only moving it aside by hand saves them.
            warn(f"{directory} kept — an orphaned worktree holding changes, see above")
            continue
        # Only a repository that lists this directory as one of its worktrees
        # is touched — see `git.repository_of`. Anything else is a directory,
        # and goes as one.
        repo = git.repository_of(directory)
        if not (repo and repo.exists()):
            if (directory / ".git").exists():
                # A clone a session made: git has nothing to say about it.
                shutil.rmtree(directory, ignore_errors=True)
                _said_gone(directory, "")
                continue
            _discard(directory)
            continue
        branch = git.git(["rev-parse", "--abbrev-ref", "HEAD"], directory).out
        # A detached HEAD names no branch — `HEAD` is what git answers then, and
        # there is nothing to remove afterwards.
        branch = "" if branch == "HEAD" else branch
        kept = (
            _branch_kept(
                repo, directory, branch, configured_base or git.default_branch(repo), accounts
            )
            if branch
            else ""
        )
        try:
            aside = git.remove_worktree(repo, directory)
        except git.GitError as error:
            warn(str(error))
            continue
        if not _said_gone(directory, aside) or not branch:
            continue
        if kept:
            warn(f"branch {branch} kept — {kept}")
            print(
                f"    {DIM}that ticket cannot run again while it is there:"
                f" git -C {repo} branch -D {branch}{RESET}"
            )
            continue
        dropped = git.delete_branch(repo, branch)
        if dropped.ok:
            print(f"  removed branch {branch}")
        else:
            warn(f"branch {branch} kept — {dropped.err or dropped.out}")


def _said_gone(directory: Path, aside: str) -> bool:
    """Say what became of a directory `clean` took away — what is true, not what was meant.

    `removed` only once it is no longer there, `moved to` when it was put aside,
    and what is left of it otherwise. Whether it is out of the way.
    """
    if aside:
        print(f"  moved {directory} to {aside}")
        print(f"    {DIM}not deletable by this user — remove it with sudo when convenient{RESET}")
        return True
    if not directory.exists():
        print(f"  removed {directory}")
        return True
    left = sorted(str(entry) for entry in directory.iterdir()) if directory.is_dir() else []
    shown = ", ".join(left[:5]) + (f" … {len(left)} in all" if len(left) > 5 else "")
    warn(f"{directory} could not be removed — still there: {shown or 'the directory itself'}")
    return False


def _discard(directory: Path) -> bool:
    """`git.discard`, said: residue and orphans only. Whether it is out of the way."""
    try:
        aside = git.discard(directory)
    except git.GitError as error:
        warn(str(error))
        return False
    return _said_gone(directory, aside)


def _orphan_held(directory: Path, prefix: str) -> bool:
    """Whether an orphaned worktree holds changes nobody committed — said, with what to do."""
    changed = git.orphan_changes(directory, prefix)
    if not changed:
        return False
    shown = ", ".join(changed[:5]) + (f" (+{len(changed) - 5})" if len(changed) > 5 else "")
    aside = config_module.state_dir() / "orphans"
    warn(f"{directory} kept — an orphaned worktree holding changes never committed: {shown}")
    print(f"    {DIM}mkdir -p {aside} && mv {directory} {aside}/   puts it aside{RESET}")
    return True


def _clear_residues(directories: list[Path]) -> list[Path]:
    """Empty the worktree directories that are only residue, and the orphaned
    worktrees holding nothing uncommitted (`git.is_orphan`); the others, untouched.

    An orphan is a worktree git no longer knows: no `git` command works in it,
    so `clean --force` could never remove it as a worktree. What it holds is
    compared with the ticket's branch first — the same check a ticket makes
    before clearing its own path — and changes there keep it, with the command
    that puts it aside.
    """
    try:
        prefix = config_module.load().runner.branch_prefix
    except config_module.ConfigError:
        prefix = config_module.Runner().branch_prefix
    kept: list[Path] = []
    found = 0
    for directory in directories:
        orphan = git.is_orphan(directory)
        residue = directory.parent.name == "worktrees" and git.is_residue(directory)
        if not (orphan or residue) or (orphan and _orphan_held(directory, prefix)):
            kept.append(directory)
            continue
        if not _discard(directory):
            kept.append(directory)
            continue
        found += 1
    if found:
        print(f"  {found} residue(s) and orphaned worktree(s) emptied")
    return kept


def _stray_work() -> tuple[list[leftovers.Project], list[tuple[int, str]]]:
    """The containers and processes still running from a worktree."""
    root = leftovers.worktrees()
    spared = health._spared()
    return (
        [
            project
            for project in leftovers.compose_projects(root)
            if leftovers.worktree_of(project.directory) not in spared
        ],
        leftovers.processes(root, spared=spared),
    )


def _report_stray_work(projects: list[leftovers.Project], held: list[tuple[int, str]]) -> None:
    for project in projects:
        warn(f"compose project {project.name} still has containers — {project.directory}")
    for pid, command in held:
        warn(f"process {pid} still runs in a worktree — {command[:100]}")


def _stop_stray_work() -> int:
    """Stop what a session left running in a worktree no ticket in flight holds.

    The worktrees of the tickets in flight are spared by `_stray_work` itself
    (see `state.going`): the daemon never lets go of its place, so waiting for
    "no run in progress" would be waiting for good.
    """
    projects, held = _stray_work()
    if not projects and not held:
        return 0
    title(f"{len(projects)} compose project(s), {len(held)} process(es) left running")
    _report_stray_work(projects, held)
    for project in projects:
        if leftovers.stop_project(project):
            ok(f"compose project {project.name} brought down")
        else:
            bad(f"compose project {project.name} could not be brought down")
    leftovers.kill([pid for pid, _ in held])
    return 0


def command_clean(args: argparse.Namespace) -> int:
    """Remove what failures left behind: worktrees, branches and scratch dirs."""
    if args.force and _stop_stray_work():
        return 1
    state_root = config_module.state_dir()
    # What a ticket in progress here holds — its worktree and its scratch — is
    # not "left behind": listing it was how `clean --force` once stopped the
    # processes of a session that was running.
    going = {short_id(ticket) for ticket in state.going()}
    directories = [
        directory
        for parent in ("worktrees", "scratch")
        if (state_root / parent).exists()
        for directory in sorted((state_root / parent).iterdir())
        if directory.name.rsplit("-", 1)[-1] not in going
    ]
    # Residue first, forced or not: a directory with no `.git` holds nothing
    # git could lose, only what containers wrote there as root. Emptying it asks
    # nothing of the user, so the list below is only what could be somebody's work.
    directories = _clear_residues(directories)
    if not directories:
        if not args.force:
            _report_stray_work(*_stray_work())
        print("Nothing left behind.")
        return 0
    title(f"{len(directories)} directory(ies) kept")
    for directory in directories:
        repo = git.repository_of(directory)
        branch = git.git(["rev-parse", "--abbrev-ref", "HEAD"], directory).out if repo else ""
        print(f"  {directory}  {DIM}{branch or 'no repository'}{RESET}")
    if not args.force:
        _report_stray_work(*_stray_work())
        print(f"\n{DIM}ponos clean --force to remove them{RESET}")
        return 0
    # A worktree kept by a failure and the worktree a session is working in
    # right now sit side by side, and nothing on disk tells them apart: what
    # is in flight is asked again just before, and spared.
    going = {short_id(ticket) for ticket in state.going()}
    _sweep([path for path in directories if path.name.rsplit("-", 1)[-1] not in going])
    removed = state.prune_logs(args.days)
    if removed:
        print(f"  removed {removed} log file(s) older than {args.days} days")
    # The scratch directory a conversation runs in, for a ticket with no
    # repository. Kept while a session still answers on the ticket — that is
    # what makes the next question land in the same Claude session.
    talks = conversation.clean_talks(
        {short_id(ticket) for ticket in conversation.Threads().talked_on()}
    )
    if talks:
        print(f"  removed {talks} conversation directory(ies)")
    return 0
