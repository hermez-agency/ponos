"""The little bit of git and gh the runner needs.

One rule, and it is not negotiable: **a ticket is never worked on in the main
repository**. Every ticket gets a `git worktree` on its own branch, which lets
two tickets of the same project move at once and leaves your working copy
exactly as you left it.

A second rule follows from the first: **a ticket that has run before is picked
up, not refused**. Its branch is named after its ID, so the branch a failed
session left behind is the same one the next attempt asks for — that branch is
checked out again and replayed on top of the newest base, rather than standing
in the way of the ticket for good.

A third holds for the `gh` half: **a repository is worked under the account it
belongs to**. One machine may answer to two GitHubs — your own and a client's —
and `gh` only ever has one of them active at a time, so a pull request on the
other one is refused for reasons that read like a bug. `[github]` in the
configuration says which owner is whose account, and every command that leaves
the machine is run with that account's token. A machine with one account
configures nothing and nothing changes: `gh` answers as whoever it is signed in
as, exactly as before. A GitHub App connected from the console comes before
both, for the owners it is installed on — see github_app.py. A personal access
token (github_token.py) takes the same door: after the App, or before it when
`[github_access] mode` says so.

And a last one for the threads: **one repository, one writer at a time**. The
pool runs two tickets of the same project side by side, and every fetch,
worktree add, remove or prune takes a lock file in the `.git` they share — a
ref, `.git/config` with `--track`, the worktrees' registry. git does not wait
for those, it fails: "cannot lock ref", "could not lock config file", a
prune that takes a worktree still being made. `_writing` makes the second one
wait instead.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from . import github_app, github_token, vault
from .config import state_dir

logger = logging.getLogger(__name__)


class GitError(Exception):
    pass


@dataclass
class Result:
    code: int
    out: str
    err: str

    @property
    def ok(self) -> bool:
        return self.code == 0


def run(
    args: list[str],
    cwd: Path | str | None = None,
    timeout: int = 300,
    token: str = "",
    environment: dict[str, str] | None = None,
) -> Result:
    """One command, and the GitHub account it runs as when there is a choice.

    `token` is what makes a second account possible: `gh` reads `GH_TOKEN`
    before anything it has on disk, and so does the credential helper it
    installs — which is how a `git push` goes out under the same account as the
    pull request that follows it. Empty leaves the environment alone, and the
    command answers as whoever `gh` is signed in as.
    """
    if args and Path(args[0]).name == "gh":
        # What `gh` is handed is published — a pull request's title and body,
        # a comment, a reply to a review —, and goes out masked like any
        # other text the runner writes: see vault.py. Its token is in the
        # environment, never among the arguments.
        args = [args[0], *(vault.mask(argument) for argument in args[1:])]
    extra = dict(environment or {})
    environment = {**os.environ, **extra} if extra else None
    if token:
        # Both names: `gh` prefers GH_TOKEN, and setting only that one would
        # leave a GITHUB_TOKEN inherited from elsewhere to answer for the tools
        # that read it instead.
        environment = {**(environment or os.environ), "GH_TOKEN": token, "GITHUB_TOKEN": token}
        # An app's token, or the machine's own, opens github.com over HTTPS,
        # and git asks for it there: told how by the environment, never by
        # `.git/config`.
        if github_app.issued(token) or github_token.holds(token):
            environment.update(github_app.git_environment(base=environment))
    try:
        process = subprocess.run(
            args,
            cwd=str(cwd) if cwd else None,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=environment,
        )
    except subprocess.TimeoutExpired as error:
        # An answer like any other, and the one `timeout` itself gives: every
        # caller already knows what to do with a command that failed, and none
        # of them was written to catch this — a fetch that hung on a dead remote
        # used to take the whole pass down with it.
        said = _decoded(error.stderr) or _decoded(error.stdout)
        why = f"{' '.join(args[:3])}: timed out after {timeout}s"
        return Result(TIMED_OUT, _decoded(error.stdout), f"{why}\n{said}" if said else why)
    return Result(process.returncode, process.stdout.strip(), process.stderr.strip())


# What `timeout(1)` answers for a command it had to stop, and what `run` answers
# for one that outlived its own.
TIMED_OUT = 124


def _decoded(output: str | bytes | None) -> str:
    """What a stopped command had said, whichever type `subprocess` kept it as."""
    if isinstance(output, bytes):
        return output.decode(errors="replace").strip()
    return (output or "").strip()


def git(
    args: list[str],
    cwd: Path | str,
    timeout: int = 300,
    token: str = "",
    environment: dict[str, str] | None = None,
) -> Result:
    return run(["git", *args], cwd=cwd, timeout=timeout, token=token, environment=environment)


# Which GitHub account a repository is worked under, by the owner it belongs to:
# `[github]` in the configuration, read as `owner = "the gh account"`. An empty
# mapping is one account and the whole of the old behaviour.
Accounts = dict[str, str]

# Asked of `gh` once per account and kept: a token is not something that changes
# under a run, and a board with forty tickets would otherwise spawn forty `gh
# auth token` on the way to the same answer. A refusal is kept too, but only for
# a minute: the console lives for weeks, and a `gh auth login` typed after one
# failed lookup has to be heard without anybody restarting it.
_TOKENS: dict[str, tuple[str, float]] = {}
FAILED_TOKEN_SECONDS = 60


def reference_parts(reference: str) -> list[str]:
    """A repository reference cut into its path, the host first when it has one.

    The one reading of the shapes the runner holds — the `origin` of a clone
    (`git@github.com:owner/name.git`), the URL of a pull request, and what a
    project page declares (`owner/name`) — shared by `owner` and by the project
    index, so that the two can never disagree about where a name starts.
    """
    text = str(reference).strip().removesuffix(".git")
    text = re.sub(r"^[a-z]+://", "", text)  # https://github.com/owner/name
    text = re.sub(r"^[^@/]+@", "", text)  # git@github.com:owner/name
    return [part for part in text.replace(":", "/", 1).split("/") if part]


def owner(reference: str) -> str:
    """Who a repository belongs to, from a URL, a remote or `owner/name`.

    The three shapes the runner actually holds: the `origin` of a clone, the
    URL of a pull request, and what a project page declares.
    """
    parts = reference_parts(reference)
    if len(parts) < 2:
        return ""
    # A host is the part with a dot in it; `owner/name` has none.
    return parts[1].lower() if "." in parts[0] else parts[0].lower()


def account_token(account: str) -> str:
    """The token `gh` holds for that account, or nothing — see `token_for`."""
    held = _TOKENS.get(account)
    if held and (held[0] or time.monotonic() < held[1]):
        return held[0]
    result = (
        run(["gh", "auth", "token", "--user", account], timeout=60)
        if shutil.which("gh")
        else Result(1, "", "gh not found")
    )
    token = result.out if result.ok else ""
    _TOKENS[account] = (token, time.monotonic() + FAILED_TOKEN_SECONDS)
    return token


def token_for(reference: str, accounts: Accounts | None) -> str:
    """Which account that repository is worked under, as a token to run with.

    Nothing means "whoever `gh` is signed in as", and it means it for three
    different reasons on purpose: no account is configured at all, none is
    configured for that owner, or `gh` is not signed in as the one that is
    named. The first two are the ordinary machine, and the third is `doctor`'s
    to report — a ticket has no business failing over a line of configuration
    that names an account nobody logged in.

    Before any of it, a GitHub App installed on that owner or a personal access
    token, as `[github_access] mode` orders them (the App first when it does
    not): either wins over every `gh` account, since connecting it was the later
    decision.
    """
    if granted := github_token.for_owner(owner(reference)):
        return granted
    if not accounts:
        return ""
    account = accounts.get(owner(reference))
    return account_token(account) if account else ""


# What a repository named on a page may look like before it reaches a
# command line: GitHub's own shape, `owner/name`, and nothing `gh` or `git`
# could read as an option, a path or a URL of somebody else's. A project page
# is anybody's to edit who can edit the board.
REPOSITORY = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}")


def is_repository(name: str) -> bool:
    """`name` is an `owner/name` that can be handed to `gh` and `git` as it is."""
    return bool(REPOSITORY.fullmatch(name)) and name.rsplit("/", 1)[-1] not in (".", "..")


def is_repo(path: Path) -> bool:
    return (path / ".git").exists()


def remote_url(repo: Path) -> str:
    result = git(["remote", "get-url", "origin"], repo)
    return result.out if result.ok else ""


def clone(repository: str, into: Path, accounts: Accounts | None = None) -> None:
    """Fetch `owner/name` into a folder this machine does not have yet.

    Through `gh` when it is there, because that is already what knows how to
    reach a private repository — the same authentication the pull requests go
    out under. Plain HTTPS otherwise, which covers a public repository on a
    machine with no `gh` at all.

    Ten minutes, rather than the five a git command usually gets: this is the
    one that may be pulling down a repository's whole history over a domestic
    line, and a ticket refused because the clone was big is not a better
    outcome than a ticket that started late.
    """
    if not is_repository(repository):
        raise GitError(f"{repository!r} is not a GitHub repository name, owner/name — not cloned")
    into.parent.mkdir(parents=True, exist_ok=True)
    token = token_for(repository, accounts)
    # `--` before the name, whatever it was checked against: past it, nothing
    # is read as an option.
    if shutil.which("gh"):
        result = run(["gh", "repo", "clone", "--", repository, str(into)], timeout=600, token=token)
    else:
        result = run(
            ["git", "clone", "--", f"https://github.com/{repository}.git", str(into)],
            timeout=600,
            token=token,
        )
    if not result.ok:
        lines = [
            line.strip() for line in (result.err + "\n" + result.out).splitlines() if line.strip()
        ]
        why = lines[-1] if lines else "no reason given"
        raise GitError(f"{repository} could not be cloned into {into} — {why}")


def default_branch(repo: Path) -> str:
    """The branch the origin declares as default, else main/master."""
    result = git(["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], repo)
    if result.ok and "/" in result.out:
        return result.out.rsplit("/", 1)[-1]
    for candidate in ("main", "master"):
        if git(["rev-parse", "--verify", "--quiet", candidate], repo).ok:
            return candidate
    result = git(["rev-parse", "--abbrev-ref", "HEAD"], repo)
    return result.out or "main"


# One per repository, by its resolved path. Reentrant: `add_worktree` makes room
# with `remove_worktree`, and `replay_pushed` fetches before it adds.
_writers: dict[Path, threading.RLock] = {}
_writers_lock = threading.Lock()


@contextmanager
def _writing(repo: Path) -> Iterator[None]:
    """`repo`'s `.git`, held by this thread until the block is done."""
    with _writers_lock:
        held = _writers.setdefault(Path(os.path.realpath(repo)), threading.RLock())
    with held:
        yield


def fetch(repo: Path) -> None:
    with _writing(repo):
        git(["fetch", "--quiet", "origin"], repo, timeout=180)


@dataclass
class Worktree:
    """What making the ticket's worktree took, when it took anything.

    `reused` says the branch was already there: whatever is under it now is a
    history the last attempt left, replayed, so the push that follows is no
    longer a fast-forward of what origin holds. Unset when the branch was drawn
    fresh — which is the ordinary case, and says nothing worth reading.

    The rest is what the ticket's comment says about it, as facts rather than
    as a sentence: `voice.Voice.branch_note` writes the sentence, in the
    language the run speaks. `why` is `held` (its worktree was still there),
    `left` (an earlier attempt left the branch) or `pushed` (on origin, never
    merged); `failure` is why it could not be replayed onto `start`, if it
    could not.
    """

    reused: bool = False
    branch: str = ""
    why: str = ""
    carried: int = 0
    start: str = ""
    failure: str = ""
    # The local branch an interrupted worktree was saved to before it was given
    # up — see `rescue`. Independent of `reused`: the ticket may have had no
    # branch of its own worth keeping, and the backup is still there to read.
    backup: str = ""
    # What was cleared from the ticket's directory to make room: "" when it
    # was empty or a worktree git knew, else a sentence saying what was done
    # with what an earlier attempt left there — see `_make_room`.
    cleared: str = ""


def _held_at(repo: Path, branch: str) -> str:
    """The worktree that has this branch checked out, as git spells the path."""
    result = git(["worktree", "list", "--porcelain"], repo)
    if not result.ok:
        return ""
    path = ""
    for line in result.out.splitlines():
        if line.startswith("worktree "):
            path = line.split(" ", 1)[1]
        elif line == f"branch refs/heads/{branch}":
            return path
    return ""


def _same(one: str, other: Path) -> bool:
    try:
        return Path(one).resolve() == other.resolve()
    except OSError:  # a path nobody can resolve is not the one we are after
        return False


def identity(worktree: Path | str) -> dict[str, str]:
    """An identity for git on a machine that has none, nothing on one that has.

    A rebase writes commits, and git refuses to write one where it cannot tell
    who is writing — a CI runner, a container, a server nobody ever configured.
    The replay then fails on an identity, that failure reads as the branch
    refusing to move, and the ticket lands in Blocked saying the pull request
    would not merge. Which is true, and not the reason.

    Carried in the environment rather than as `-c` so the command stays the
    command, and a fallback rather than a rule: a machine with an identity of
    its own keeps committing under it, so the replay of your branch stays yours.
    The author of a replayed commit is git's to restore either way.
    """
    resolved = git(["config", "--get", "user.email"], worktree)
    if resolved.ok and resolved.out:
        return {}
    return {
        "GIT_AUTHOR_NAME": "ponos",
        "GIT_AUTHOR_EMAIL": "ponos@localhost",
        "GIT_COMMITTER_NAME": "ponos",
        "GIT_COMMITTER_EMAIL": "ponos@localhost",
    }


# What carries a stopped rebase as far as it can: given the worktree and the ref
# it is replayed onto, it says why it failed, or nothing. See generated.py.
Settle = Callable[[Path, str], str]


def rebase(worktree: Path, onto: str, settle: Settle | None = None) -> str:
    """Replay the branch on top of `onto`. Says why it could not, or nothing.

    `--autostash` because a worktree kept from a failed session usually holds
    changes that were never committed, and those are exactly what the next
    session is meant to carry on from — refusing to rebase over them would put
    us back where we started.

    A rebase that stops is aborted rather than left half-applied: an agent that
    opens on a conflicted index reads it as the state of the world and starts
    resolving somebody else's merge instead of doing the ticket. The branch goes
    back to what it was, the session runs on it, and the conflict is a line in
    the ticket's comment.

    `settle` is offered the rebase where it stops on a conflict, before it is
    given up on: what it settles by itself (see generated.py) is not a conflict
    worth abandoning the replay for. If it carries the rebase to its end, that
    is a replay like any other.
    """
    result = git(["rebase", "--autostash", onto], worktree, environment=identity(worktree))
    if result.ok:
        return ""
    if settle and conflicted(worktree):
        failure = settle(worktree, onto)
        if not rebasing(worktree):
            return failure
    # Read off the index rather than off what git printed: git speaks the
    # machine's language, and a `CONFLIT` is as much a conflict as a `CONFLICT`.
    unmerged = conflicted(worktree)
    git(["rebase", "--abort"], worktree)
    if unmerged:
        return f"CONFLICT in {', '.join(unmerged)}"
    lines = [line.strip() for line in (result.out + "\n" + result.err).splitlines() if line.strip()]
    conflict = next((line for line in lines if line.startswith("CONFLICT")), "")
    return conflict or (lines[0] if lines else f"git rebase {onto} failed")


def exclusions(setting: str) -> list[str]:
    """`runner.worktree_exclude` as the directories it names, slashes dropped."""
    names = (name.strip().strip("/") for name in setting.split(","))
    return [name for name in names if name]


def _leave_out(path: Path, exclude: list[str]) -> None:
    """Fill a worktree made with `--no-checkout`, minus the paths in `exclude`.

    Before the first file is written rather than after: the disk filled on a
    video being checked out, and checking it out to delete it would fail the
    same way. `sparse-checkout` is per worktree (git turns on
    `extensions.worktreeConfig` for it), so the main checkout keeps every file.
    """
    patterns = ["/*", *(f"!/{name}" for name in exclude)]
    for step in (
        ["sparse-checkout", "set", "--no-cone", *patterns],
        ["reset", "--hard", "-q", "HEAD"],
    ):
        result = git(step, path)
        if not result.ok:
            raise GitError(f"git {step[0]}: {result.err or result.out}")


def add_worktree(
    repo: Path, path: Path, branch: str, base: str, exclude: list[str] | None = None
) -> Worktree:
    """The ticket's worktree, on its own branch, off the latest state of `base`.

    A branch ends with the ticket's short ID, and an attempt asks for the one an
    earlier attempt left whatever the title says now (see `ticket_branch`), so
    every attempt at one ticket asks for the same branch — and one left behind by a session that failed, or by a
    pull request nobody merged, used to refuse that ticket for good. Refusing is
    the wrong answer to "this ticket has run before": the branch is picked up
    instead, replayed on top of the newest base, and the session carries on from
    where the last one stopped. Nothing is thrown away to make room, and nothing
    that another worktree is holding is touched.

    `exclude` names directories the worktree is made without — see `_leave_out`.
    """
    with _writing(repo):
        return _add_worktree(repo, path, branch, base, exclude)


def _add_worktree(
    repo: Path, path: Path, branch: str, base: str, exclude: list[str] | None
) -> Worktree:
    start = base
    deferred = ["--no-checkout"] if exclude else []
    if git(["rev-parse", "--verify", "--quiet", f"origin/{base}"], repo).ok:
        start = f"origin/{base}"
    # Registrations for directories somebody deleted by hand: git still counts
    # those as holding their branch, and would refuse to check it out again.
    git(["worktree", "prune"], repo)
    backup = rescue(repo, path, branch)

    local = git(["rev-parse", "--verify", "--quiet", f"refs/heads/{branch}"], repo).ok
    remote = git(["rev-parse", "--verify", "--quiet", f"refs/remotes/origin/{branch}"], repo).ok
    path.parent.mkdir(parents=True, exist_ok=True)

    if not local and not remote:
        cleared = _make_room(repo, path, base, branch)
        result = git(["worktree", "add", *deferred, "-b", branch, str(path), start], repo)
        if not result.ok:
            raise GitError(f"git worktree add: {result.err or result.out}")
        if exclude:
            _leave_out(path, exclude)
        return Worktree(backup=backup, cleared=cleared)

    held = _held_at(repo, branch)
    if held and not _same(held, path):
        raise GitError(
            f"branch {branch} is checked out in {held} — another attempt at this "
            f"ticket is either running or was kept for a post-mortem.\n"
            f"  git -C {repo} worktree remove {held}   once you are done with it"
        )
    cleared = ""
    if held:
        why = "held"
    else:
        cleared = _make_room(repo, path, base, branch)
        add = (
            ["worktree", "add", *deferred, str(path), branch]
            if local
            else [
                "worktree",
                "add",
                *deferred,
                "--track",
                "-b",
                branch,
                str(path),
                f"origin/{branch}",
            ]
        )
        result = git(add, repo)
        if not result.ok:
            raise GitError(f"git worktree add: {result.err or result.out}")
        if exclude:
            _leave_out(path, exclude)
        why = "left" if local else "pushed"

    return Worktree(
        reused=True,
        branch=branch,
        why=why,
        carried=commits_ahead(path, base),
        start=start,
        failure=rebase(path, start),
        backup=backup,
        cleared=cleared,
    )


# What a worktree can be in the middle of, by the file git leaves in its git
# directory while it is: a rebase is a directory, the others a single file.
_OPERATIONS = (
    ("rebase", "rebase-merge"),
    ("rebase", "rebase-apply"),
    ("merge", "MERGE_HEAD"),
    ("cherry-pick", "CHERRY_PICK_HEAD"),
    ("revert", "REVERT_HEAD"),
)


def interrupted(worktree: Path) -> str:
    """What a worktree was left in the middle of — '' when it is in no such state.

    A rebase, a merge, a cherry-pick or a revert still under way, or a HEAD
    that is on no branch while files have changed: what a session killed while
    it resolved conflicts leaves. Any of those makes the worktree refuse the
    ticket for good — `_make_room` reads the changes as somebody's work — and
    `rebase` on top of a rebase only fails again.
    """
    found = git(["rev-parse", "--absolute-git-dir"], worktree)
    if found.ok and found.out:
        for name, marker in _OPERATIONS:
            if (Path(found.out) / marker).exists():
                return name
    if not git(["symbolic-ref", "--quiet", "HEAD"], worktree).ok and is_dirty(worktree):
        return "detached"
    return ""


def rescue(repo: Path, path: Path, branch: str) -> str:
    """Save an interrupted worktree to a branch, give it up, and say where it went.

    `ponos/backup/<id>-<date>`, made of everything the worktree holds — `git
    add -A` and a commit with no hook: a hook that fails on half-resolved
    conflicts is exactly the reason not to run one. Then the operation is
    abandoned and the worktree removed, so that the ticket's own branch — which
    git leaves untouched until a rebase ends — is checked out again as it was.

    Nothing is given up before the backup exists: a commit that cannot be made
    stops the ticket, and the worktree with it, rather than lose the work.
    Returns the branch's name, or '' when there was nothing to save.
    """
    if not (path / ".git").exists() or is_orphan(path):
        return ""
    operation = interrupted(path)
    if not operation:
        return ""
    name = f"ponos/backup/{branch.rsplit('-', 1)[-1]}-{datetime.now():%Y%m%d-%H%M%S}"
    git(["add", "-A"], path)
    git(
        [
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "--no-verify",
            "--allow-empty",
            "-m",
            f"ponos: sauvegarde d'un worktree interrompu ({operation})",
        ],
        path,
        environment=identity(path),
    )
    saved = git(["branch", name, "HEAD"], path)
    if not saved.ok:
        raise GitError(
            f"{path} was interrupted in a {operation} and could not be saved: {saved.err}"
        )
    if operation != "detached":
        git([operation, "--abort"], path)
    remove_worktree(repo, path)
    return name


def save(worktree: Path, message: str) -> bool:
    """Commit whatever a worktree holds, so that a session stopped mid-work loses none.

    Like `rescue`, with no hook — one that fails on half-done work is the
    reason to save it — but on the ticket's own branch, which is what the next
    session picks up. Not in the middle of a rebase or a merge: a commit there
    would be taken for its resolution, and `rescue` saves that one when the
    worktree is next asked for. True when a commit was made.
    """
    if not (worktree / ".git").exists() or interrupted(worktree) or not is_dirty(worktree):
        return False
    git(["add", "-A"], worktree)
    result = git(
        ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "commit", "--no-verify"]
        + ["-m", message],
        worktree,
        environment=identity(worktree),
    )
    return result.ok


def _make_room(repo: Path, path: Path, base: str, branch: str) -> str:
    """Clear the ticket's directory, unless what is in it is somebody's work.

    Only ever the leavings of an earlier attempt at this same ticket: the path
    is made of the project and the ticket's ID, and nothing else writes there.
    A worktree with commits of its own or changes never committed is not ours to
    remove, and it is the one case where the ticket still has to stop. Neither
    is one git cannot be asked about: a `rev-list` or a `status` that fails
    there says nothing about the work in it, and is never read as "clean".

    An orphan (see `is_orphan`) cannot be asked at all — its registration is
    gone with HEAD and the index — so it is compared with the ticket's branch
    instead, which the commits are safe in: see `_orphan_changes`.

    What was done, as a sentence for the ticket's journal — "" when the
    directory was not there.
    """
    if not path.exists():
        return ""
    if is_orphan(path):
        changed = _orphan_changes(repo, path, base, branch)
        if changed:
            shown = ", ".join(changed[:5]) + (f" (+{len(changed) - 5})" if len(changed) > 5 else "")
            raise GitError(
                f"{path} is what is left of a worktree git no longer knows, and it holds "
                f"changes that were never committed: {shown}.\n"
                f"  mkdir -p {state_dir() / 'orphans'} && mv {path} {state_dir() / 'orphans'}/"
                "   puts it aside, and the ticket can run again"
            )
        logger.warning("%s: orphaned worktree, with nothing uncommitted — cleared", path)
        return _said(path, discard(path))
    if (path / ".git").exists():
        ahead, dirty = _held_work(path, base)
        if ahead or dirty:
            raise GitError(
                f"{path} still holds work from an earlier attempt.\n"
                "  ponos clean --force   removes it, and says so when it would not"
            )
    return _said(path, remove_worktree(repo, path))


def _said(path: Path, aside: str) -> str:
    """What clearing the ticket's directory did, for its journal."""
    if aside:
        return f"leftovers of an earlier attempt moved aside to {aside}"
    return "" if path.exists() else "leftovers of an earlier attempt removed"


def _held_work(path: Path, base: str) -> tuple[int, bool]:
    """`commits_ahead` and `is_dirty`, for a worktree about to be thrown away.

    Those two read a git that fails as "nothing": fine for a report, not for
    deciding to delete. Here a failure is an answer of its own, and stops the
    ticket with the reason.
    """
    for reference in (f"origin/{base}", base):
        counted = git(["rev-list", "--count", f"{reference}..HEAD"], path)
        if counted.ok and counted.out.isdigit():
            ahead = int(counted.out)
            break
    else:
        raise GitError(
            f"{path} cannot be checked for commits of its own: "
            f"{counted.err or counted.out or 'git rev-list failed'}\n"
            "  ponos clean --force   removes it, and says so when it would not"
        )
    status = git(["status", "--porcelain"], path)
    if not status.ok:
        raise GitError(
            f"{path} cannot be checked for uncommitted changes: "
            f"{status.err or status.out or 'git status failed'}\n"
            "  ponos clean --force   removes it, and says so when it would not"
        )
    return ahead, bool(status.out)


def _orphan_changes(repo: Path, path: Path, base: str, branch: str) -> list[str]:
    """The tracked files an orphan holds changed, against the ticket's branch.

    No registration means no index: one is made for the occasion, in a
    temporary file, from the branch (`refs/heads/<branch>`, else
    `origin/<branch>`, else the base when the branch is gone too), and the
    directory compared with it. A file git deleted on its way out (`D`) is no
    loss, and what is not tracked — `vendor/`, `var/`, caches — never was
    anybody's work; anything else is. A comparison that cannot be made answers
    with its reason, which stops the ticket like a change would.
    """
    candidates = (
        f"refs/heads/{branch}",
        f"refs/remotes/origin/{branch}",
        f"refs/remotes/origin/{base}",
        f"refs/heads/{base}",
    )
    reference = next((name for name in candidates if has_ref(repo, name)), "")
    if not reference:
        return [f"(no {branch} nor {base} to compare it with)"]
    with tempfile.TemporaryDirectory(prefix="ponos-orphan-") as scratch:
        environment = {"GIT_INDEX_FILE": str(Path(scratch) / "index")}
        tree = ["--work-tree", str(path)]
        read = git([*tree, "read-tree", reference], repo, environment=environment)
        if not read.ok:
            return [f"(git read-tree {reference}: {read.err or read.out})"]
        # Its exit code says files differ, which is the next command's to tell.
        git([*tree, "update-index", "-q", "--refresh"], repo, environment=environment)
        compared = git([*tree, "diff-files", "--name-status"], repo, environment=environment)
    if not compared.ok:
        return [f"(git diff-files: {compared.err or compared.out})"]
    return [
        line.split("\t", 1)[-1]
        for line in compared.out.splitlines()
        if line.strip() and not line.startswith("D")
    ]


def orphan_changes(path: Path, prefix: str, base: str = "") -> list[str]:
    """`_make_room`'s check, for whoever has only the orphan: `clean`, the tidy.

    The repository is the one its `.git` file names — the registration is gone,
    the repository's own `.git` is still there — and the branch the ticket's,
    found by the short ID that ends the directory's name (`ticket_branch`).
    What `_orphan_changes` answers: nothing when the orphan can go, else the
    changed files or the reason it could not be compared. An orphan whose
    repository is gone cannot be compared with anything, and is kept.
    """
    repo = _orphan_repository(path)
    if repo is None:
        return ["(the repository it was a worktree of is gone)"]
    base = base or default_branch(repo)
    branch = ticket_branch(repo, prefix, path.name.rsplit("-", 1)[-1]) or base
    return _orphan_changes(repo, path, base, branch)


def _orphan_repository(path: Path) -> Path | None:
    """The repository an orphan's `.git` file names: `<repo>/.git/worktrees/<id>`."""
    try:
        text = (path / ".git").read_text(errors="replace").strip()
    except OSError:
        return None
    if not text.startswith("gitdir:"):
        return None
    registration = Path(text[len("gitdir:") :].strip())
    if not registration.is_absolute():
        registration = path / registration
    if registration.parent.name != "worktrees":
        return None
    common = registration.parent.parent
    if not (common / "HEAD").is_file():
        return None
    return common.parent if common.name == ".git" else common


def repository_of(worktree: Path) -> Path | None:
    """The repository `worktree` is a linked worktree of — or None.

    Asked by `clean`, of every directory the runner left under its state
    directory, and the answer decides which repository has a worktree removed
    and a branch deleted. So nothing outside that directory is ever allowed to
    answer: a scratch directory is no repository at all, and `git rev-parse`
    run inside it would climb to whatever encloses it — the home directory
    under dotfiles, a repository the state directory happens to sit in — and
    `clean` would then go and prune *that*.

    Three things have to hold. The directory carries a `.git` *file*, which is
    what a linked worktree has and a scratch directory (or a clone somebody
    made inside one) does not; git is not allowed past the directory's parent;
    and the repository it names lists this very directory among its worktrees.
    """
    if not (worktree / ".git").is_file():
        return None
    common = git(
        ["rev-parse", "--path-format=absolute", "--git-common-dir"],
        worktree,
        environment={"GIT_CEILING_DIRECTORIES": str(worktree.parent)},
    )
    if not common.ok or not common.out:
        return None
    repo = Path(common.out).parent
    listed = git(["worktree", "list", "--porcelain"], repo)
    if not listed.ok:
        return None
    for line in listed.out.splitlines():
        if line.startswith("worktree ") and _same(line.split(" ", 1)[1], worktree):
            return repo
    return None


def remove_worktree(repo: Path, path: Path) -> str:
    """Remove a worktree and its registration — and never leave an orphan behind.

    `git worktree remove --force` drops the registration even when it stops at
    the first file it cannot delete (what a project's containers wrote as root),
    and, depending on the order it reads the directory in, the `.git` file
    pointing at that registration may be left: an orphan, that no later `git`
    command can either use or remove. So whatever is still there afterwards goes
    through `discard`. "" when the directory is gone, else where it was put
    aside; a `GitError` naming it when it could be neither.
    """
    with _writing(repo):
        removed = git(["worktree", "remove", "--force", str(path)], repo)
        aside = ""
        try:
            if path.exists():
                if not removed.ok:
                    logger.warning("git worktree remove %s: %s", path, removed.err or removed.out)
                # Logs what it did, the directory moved aside included.
                aside = discard(path)
                if not aside and path.exists():
                    logger.warning("%s is still there after git worktree remove", path)
        finally:
            git(["worktree", "prune"], repo)
    return aside


def add_base_worktree(repo: Path, path: Path, base: str) -> str:
    """A detached checkout of the latest `base`, for looking at the project as it was.

    Nothing is created in the repository but the registration, removed with
    `remove_worktree`. The error, or empty.
    """
    with _writing(repo):
        start = (
            f"origin/{base}"
            if git(["rev-parse", "--verify", "--quiet", f"origin/{base}"], repo).ok
            else base
        )
        git(["worktree", "prune"], repo)
        path.parent.mkdir(parents=True, exist_ok=True)
        result = git(["worktree", "add", "--detach", str(path), start], repo)
    return "" if result.ok else (result.err or result.out or "git worktree add failed")


# Where a directory nobody could empty is put aside. Not `tidied`: that name is
# the file `cleanup` stamps the day of its last pass with.
LEFTOVERS = "leftovers"

# Small enough to pull in seconds, and it has `find`.
DOCKER_IMAGE = "alpine"


def is_residue(path: Path) -> bool:
    """A directory that was a worktree and is now only what its containers wrote.

    No `.git` at its top: a worktree, a clone and anything git tracks has one,
    and none of those is ever ours to empty. `git worktree remove` takes the
    `.git` file first, so what is left is `vendor/`, `var/` and caches that a
    Docker container created as root — files the runner's own user cannot delete.
    """
    return path.is_dir() and not path.is_symlink() and not (path / ".git").exists()


def is_orphan(path: Path) -> bool:
    """A worktree whose registration is gone: a `.git` file pointing at nothing.

    What `git worktree remove --force` leaves when it stops at a file it cannot
    delete — the registration is removed anyway, the `.git` file may not be (LN-389).
    git can do nothing in there: every command fails with "not a git
    repository", and `worktree add` refuses the directory as already there.

    Read off the files alone, without running git in the directory: a `.git`
    *file* saying `gitdir: X`, where `X` is not there, or holds a `gitdir` that
    names another directory, or none at all while it is a worktree's
    registration (it has a `commondir`). A `.git` directory — a clone — never is
    one; nor is a submodule's checkout, whose `X` has neither file.
    """
    if not path.is_dir() or path.is_symlink():
        return False
    marker = path / ".git"
    if marker.is_symlink() or not marker.is_file():
        return False
    try:
        text = marker.read_text(errors="replace").strip()
    except OSError:
        return False
    if not text.startswith("gitdir:"):
        return False
    registration = Path(text[len("gitdir:") :].strip())
    if not registration.is_absolute():
        registration = path / registration
    if not registration.exists():
        return True
    try:
        pointed = (registration / "gitdir").read_text(errors="replace").strip()
    except FileNotFoundError:
        return (registration / "commondir").is_file()
    except OSError:
        return False
    back = Path(pointed)
    if not back.is_absolute():
        back = registration / back
    return not _same(str(back.parent), path)


def _remaining(path: Path, shown: int = 5) -> str:
    """What is still under `path`: a few of the entries, then how many in all."""
    found: list[str] = []
    for directory, names, files in os.walk(path):
        found.extend(os.path.join(directory, name) for name in (*names, *files))
    if not found:
        return "nothing"
    listed = ", ".join(found[:shown])
    return f"{listed} … {len(found)} in all" if len(found) > shown else listed


def discard(path: Path) -> str:
    """Get `path` out of the way: "" when it is gone, else where it was moved to.

    Deleted when we can; when the files belong to somebody else (root, through a
    container), by a container that can, `find -delete` run with no shell so
    nothing in the directory's name is ever interpreted; and when there is no
    Docker either, moved aside — renaming needs the right to write the parent
    directory, not the files inside it, so it works where deleting cannot, and
    the ticket gets a fresh directory instead of a refusal.

    Only for residue and orphans (`is_residue`, `is_orphan`): returns "" for any
    other directory with a `.git` — a worktree git knows, a clone — and leaves it
    exactly where it is. Each step that does not finish the job says why in the
    log, with what it left.
    """
    if not (is_residue(path) or is_orphan(path)):
        return ""
    # A first try: whatever this user may delete goes, the `.git` of an orphan
    # included — the top of the directory is ours, only what containers made is not.
    shutil.rmtree(path, ignore_errors=True)
    if not path.exists():
        return ""
    logger.warning("%s could not be deleted by this user — left: %s", path, _remaining(path))
    if shutil.which("docker"):
        emptied = run(
            [
                "docker",
                "run",
                "--rm",
                "-v",
                f"{path}:/w",
                DOCKER_IMAGE,
                "find",
                "/w",
                "-mindepth",
                "1",
                "-delete",
            ],
            timeout=600,
        )
        try:
            path.rmdir()
        except OSError:
            pass
        if not path.exists():
            return ""
        # 125 is Docker's own failure — the image could not be pulled, the
        # daemon is not there —, anything else `find`'s.
        logger.warning(
            "%s: docker run %s could not empty it (exit %d): %s — left: %s",
            path,
            DOCKER_IMAGE,
            emptied.code,
            emptied.err or emptied.out or "no output",
            _remaining(path),
        )
    else:
        logger.warning("%s: no docker on this machine to empty it with", path)
    aside = state_dir() / LEFTOVERS
    aside.mkdir(parents=True, exist_ok=True)
    target = aside / f"{path.name}-{time.strftime('%Y%m%d-%H%M%S')}"
    try:
        path.rename(target)
    except OSError as error:
        # Another filesystem, or nowhere to write: nothing better than saying so.
        logger.error("%s could not be moved aside to %s: %s", path, target, error)
        raise GitError(f"{path} cannot be emptied or moved aside — remove it by hand") from None
    logger.warning("%s: directory moved aside to %s", path, target)
    return str(target)


def residues(root: Path) -> list[Path]:
    """The directories under `root` that are only residue — see `is_residue`."""
    if not root.is_dir():
        return []
    return [directory for directory in sorted(root.iterdir()) if is_residue(directory)]


def ticket_branch(repo: Path, prefix: str, short: str) -> str:
    """The branch an earlier attempt at a ticket left, found by its short ID — '' if none.

    A branch is named after the title as well as the ID, and a title is edited
    between two attempts: asked for by its new name, the branch was a new one,
    the earlier commits left aside — and a worktree still holding them refused
    the ticket. Local first, since that is where unpushed work is; the newest
    when there are several. A repository that is not there has none: making the
    worktree is what says so, with a reason.
    """
    if not repo.is_dir():
        return ""
    for space in ("refs/heads/", "refs/remotes/origin/"):
        found = git(
            [
                "for-each-ref",
                "--sort=-committerdate",
                "--format=%(refname)",
                f"{space}{prefix}*-{short}",
            ],
            repo,
        )
        names = [line[len(space) :] for line in found.out.splitlines() if line.startswith(space)]
        if found.ok and names:
            return names[0]
    return ""


def has_ref(repo: Path, reference: str) -> bool:
    return git(["rev-parse", "--verify", "--quiet", reference], repo).ok


def delete_branch(repo: Path, branch: str) -> Result:
    """Drop a branch whose worktree has just been removed.

    Forced, because the caller has already established that the branch carries
    nothing of its own — and `--delete` alone answers a different question than
    the one that was asked: it compares the branch with whatever the main
    checkout happens to be sitting on, which is nobody's base branch in
    particular.
    """
    with _writing(repo):
        return git(["branch", "--delete", "--force", branch], repo)


def commits_ahead(worktree: Path, base: str) -> int:
    for reference in (f"origin/{base}", base):
        result = git(["rev-list", "--count", f"{reference}..HEAD"], worktree)
        if result.ok and result.out.isdigit():
            return int(result.out)
    return 0


def local_commits(repository: Path, since: datetime, skip: str = "") -> dict[str, list[str]]:
    """The local branches holding commits made since `since` that no remote has, and their files.

    What a session that was given no branch committed anyway, in its project's
    repository or in a worktree of it — a worktree's branches are the
    repository's. Branches under `skip`, the runner's own prefix, are left
    out: they are the code tickets running beside it. Nothing when git cannot
    say: this is a report, never a reason to fail a ticket.
    """
    listed = git(["for-each-ref", "--format=%(refname:short)", "refs/heads"], repository)
    if not listed.ok:
        return {}
    found: dict[str, list[str]] = {}
    for branch in listed.out.splitlines():
        if not branch.strip() or (skip and branch.startswith(skip)):
            continue
        log = git(
            [
                "log",
                branch,
                "--not",
                "--remotes",
                f"--since={since.isoformat(timespec='seconds')}",
                "--name-only",
                "--format=",
            ],
            repository,
        )
        files = list(dict.fromkeys(line.strip() for line in log.out.splitlines() if line.strip()))
        if log.ok and files:
            found[branch] = files
    return found


def branch_diff(worktree: Path, base: str) -> str:
    """What the branch changes against its base, from where the two parted — "" when git cannot say.

    Three dots, so that what landed on the base meanwhile is not read as the
    branch taking it away: the diff a pull request shows.
    """
    for reference in (f"origin/{base}", base):
        result = git(["diff", "--no-color", "--stat", "--patch", f"{reference}...HEAD"], worktree)
        if result.ok:
            return result.out
    return ""


def diff_stat(worktree: Path, base: str) -> str:
    """`git diff --stat` of the branch against where it left its base — "" when git cannot say."""
    for reference in (f"origin/{base}", base):
        result = git(["diff", "--no-color", "--stat=100", f"{reference}...HEAD"], worktree)
        if result.ok:
            return result.out
    return ""


def unpushed(worktree: Path) -> int:
    """Commits of this worktree that no remote-tracking branch holds.

    The question a worktree is asked before it is thrown away: its commits are
    safe if some remote has them, whatever the branch is called there. -1 when
    git cannot say, which no caller reads as "nothing to lose".
    """
    result = git(["rev-list", "--count", "HEAD", "--not", "--remotes"], worktree)
    return int(result.out) if result.ok and result.out.isdigit() else -1


def current_branch(worktree: Path) -> str:
    """The branch checked out in `worktree`, '' when HEAD is detached."""
    return git(["symbolic-ref", "--quiet", "--short", "HEAD"], worktree).out


def head(worktree: Path) -> str:
    """The commit that branch is on, as a way of noticing it was replayed."""
    return git(["rev-parse", "HEAD"], worktree).out


def is_dirty(worktree: Path) -> bool:
    return bool(git(["status", "--porcelain"], worktree).out)


def push(
    worktree: Path, branch: str, force: bool = False, accounts: Accounts | None = None
) -> Result:
    """Push the ticket's branch, forcing only when its history was replayed.

    `force` comes from the branch having been picked up from an earlier attempt
    and rebased: origin holds the version from before the rebase, so an ordinary
    push is refused as not being a fast-forward. `--force-with-lease` is what
    makes that safe to answer automatically — it still refuses if origin has
    moved since the fetch this run started with, which is the only case where
    somebody else's commit could be under there.
    """
    force_flag = ["--force-with-lease"] if force else []
    return git(
        ["push", "--set-upstream", *force_flag, "origin", branch],
        worktree,
        timeout=300,
        token=token_for(remote_url(worktree), accounts),
    )


# Claude Code's own signature, in the two shapes it takes: the trailer under a
# commit (`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, whatever the
# model and the case) and the line under a pull request (« 🤖 Generated with
# [Claude Code](https://claude.com/claude-code) »). A whole line each, and only
# those: a sentence that merely mentions Claude Code is somebody's text.
_SIGNATURE = re.compile(
    r"^\s*(?:co-authored-by:[^\n]*<noreply@anthropic\.com>"
    r"|(?:\U0001f916\s*)?generated with \[?claude code\]?(?:\([^)\s]*\))?\.?)\s*$",
    re.IGNORECASE,
)


def unsigned(text: str) -> str:
    """`text` without the lines by which Claude Code signs — see `[claude] attribution`.

    The safety net under a session launched unsigned (session.UNSIGNED) that
    wrote one all the same. Nothing else moves: the blank line that only
    separated a removed line from the rest goes with it, so the end of a body
    is not left with a gap, and a text without one is returned as it came.
    """
    lines = text.split("\n")
    kept: list[str] = []
    for index, line in enumerate(lines):
        if not _SIGNATURE.match(line):
            kept.append(line)
            continue
        after = lines[index + 1] if index + 1 < len(lines) else ""
        if kept and not kept[-1].strip() and not after.strip():
            kept.pop()
    return "\n".join(kept) if len(kept) != len(lines) else text


def unsign_pull_request(url: str, accounts: Accounts | None = None) -> bool:
    """Take Claude Code's signature out of that pull request's description, if it has one.

    For a pull request opened by somebody else than the runner — the session
    itself, an earlier attempt — that it finds already there. True when the
    description was rewritten.
    """
    token = token_for(url, accounts)
    said = run(["gh", "pr", "view", url, "--json", "body", "-q", ".body"], timeout=60, token=token)
    if not said.ok or (cleaned := unsigned(said.out)) == said.out:
        return False
    return run(["gh", "pr", "edit", url, "--body", cleaned], timeout=60, token=token).ok


def open_pull_request(
    worktree: Path,
    title: str,
    body: str,
    base: str,
    accounts: Accounts | None = None,
    signed: bool = True,
) -> str:
    """Open the PR through gh and return its URL. Opening it merges nothing.

    `signed` false is `[claude] attribution` off: the description goes out
    without Claude Code's signature, and so does the one of a pull request
    the branch already had.
    """
    if not shutil.which("gh"):
        raise GitError("gh not found — cannot open the pull request")
    token = token_for(remote_url(worktree), accounts)
    if not signed:
        body = unsigned(body)
    result = run(
        ["gh", "pr", "create", "--base", base, "--title", title, "--body", body],
        cwd=worktree,
        timeout=180,
        token=token,
    )
    if result.ok:
        for line in reversed(result.out.splitlines()):
            if line.startswith("http"):
                return line.strip()
        return result.out
    existing = run(["gh", "pr", "view", "--json", "url", "-q", ".url"], cwd=worktree, token=token)
    if existing.ok and existing.out.startswith("http"):
        if not signed:
            unsign_pull_request(existing.out, accounts)
        return existing.out
    raise GitError(f"gh pr create: {result.err or result.out}")


# What GitHub says when the merge is refused *because the branch is no longer on
# top of its base* — the one refusal a rebase answers. A check still red, a
# review still missing, a branch protected: those are refusals about the work or
# about the rules, and replaying the branch would only push a second time for
# nothing. "policy" is excluded for that reason: it is the wording of a base
# branch that forbids this merge, not of one that has moved.
_BEHIND = (
    "not mergeable",
    "merge conflict",
    "base branch was modified",
    "head branch is out of date",
    "not up to date",
)


def is_behind(error: object) -> bool:
    """Is this refusal one that replaying the branch could answer?"""
    said = str(error).lower()
    return any(wording in said for wording in _BEHIND) and "policy" not in said


def pull_request_branches(url: str, accounts: Accounts | None = None) -> tuple[str, str]:
    """The branch that pull request is made from, and the one it targets.

    Empty strings where the question could not be asked — `gh` missing, not
    authenticated, no network. The caller then has nothing to replay and says
    so, rather than guessing a branch name from a ticket.
    """
    if not shutil.which("gh"):
        return "", ""
    result = run(
        [
            "gh",
            "pr",
            "view",
            url,
            "--json",
            "headRefName,baseRefName",
            "-q",
            '.headRefName + " " + .baseRefName',
        ],
        timeout=60,
        token=token_for(url, accounts),
    )
    if not result.ok or len(result.out.split()) != 2:
        return "", ""
    made_from, into = result.out.split()
    return made_from, into


def replay_pushed(
    repo: Path,
    branch: str,
    onto: str,
    workdir: Path,
    accounts: Accounts | None = None,
    settle: Settle | None = None,
) -> str:
    """Replay a branch that is already on GitHub onto its base, and push it again.

    What a merge GitHub refuses for being behind asks for, and it is asked of
    the branch as origin holds it rather than of whatever this machine has: the
    ticket's own worktree is usually long gone by the time somebody validates.

    In a detached worktree of its own — the rule at the top of this module holds
    here too, and detached means the local branch is not moved either: another
    attempt at that same ticket may well have it checked out. The push is a
    lease on the very commit that was replayed, so a branch somebody pushed to
    in the meantime is left alone and the merge stays refused.

    Says why it could not, or nothing. The rebase runs outside the repository's
    lock — `settle` may build — and the push, which moves `origin/<branch>`
    here, back inside it.
    """
    with _writing(repo):
        fetch(repo)
        was = git(["rev-parse", f"origin/{branch}"], repo).out
        if not was:
            return f"origin/{branch} is not here to replay"
        if not has_ref(repo, f"origin/{onto}"):
            return f"origin/{onto} is not here to replay onto"
        git(["worktree", "prune"], repo)
        workdir.parent.mkdir(parents=True, exist_ok=True)
        added = git(["worktree", "add", "--detach", str(workdir), was], repo)
        if not added.ok:
            return f"git worktree add: {added.err or added.out}"
    try:
        if failure := rebase(workdir, f"origin/{onto}", settle):
            return failure
        with _writing(repo):
            return push_leased(workdir, branch, was, accounts)
    finally:
        remove_worktree(repo, workdir)


def is_conflict(failure: str) -> bool:
    """Did that replay stop on a conflict, rather than on anything else?

    What `rebase` answers when it could not: the `CONFLICT` line git printed
    when there was one, the first line of whatever it said otherwise.
    """
    return failure.startswith("CONFLICT")


def push_leased(worktree: Path, branch: str, was: str, accounts: Accounts | None = None) -> str:
    """Push HEAD onto `branch`, on a lease on the very commit it was replayed from.

    `--force-with-lease=<branch>:<was>`, never `--force`: a branch somebody
    pushed to since `was` is refused, and their commits stay where they are.
    Says why it could not, or nothing — `pushed_over` tells that refusal apart.
    """
    pushed = git(
        ["push", f"--force-with-lease={branch}:{was}", "origin", f"HEAD:refs/heads/{branch}"],
        worktree,
        timeout=300,
        token=token_for(remote_url(worktree), accounts),
    )
    if pushed.ok:
        return ""
    lines = [line.strip() for line in (pushed.err + "\n" + pushed.out).splitlines() if line.strip()]
    return lines[-1] if lines else f"git push {branch} failed"


def pushed_over(failure: str) -> bool:
    """Was that push refused because somebody else pushed to the branch first?"""
    said = failure.lower()
    return "stale info" in said or "fetch first" in said or "non-fast-forward" in said


def merge_blocker(url: str, accounts: Accounts | None = None) -> str:
    """What GitHub already says stands between that pull request and a merge.

    `CONFLICTING` when the branch and its base touch the same lines, `BEHIND`
    when the base has moved and the repository wants branches up to date — the
    two a replay answers, asked *before* the merge rather than read in its
    refusal. Nothing for everything else, `UNKNOWN` included: GitHub works that
    out lazily, and a merge asked on it is the old road, which already reads a
    refusal for what it is.
    """
    if not shutil.which("gh"):
        return ""
    result = run(
        [
            "gh",
            "pr",
            "view",
            url,
            "--json",
            "mergeable,mergeStateStatus",
            "-q",
            '.mergeable + " " + .mergeStateStatus',
        ],
        timeout=60,
        token=token_for(url, accounts),
    )
    if not result.ok:
        return ""
    said = result.out.split()
    if "CONFLICTING" in said or "DIRTY" in said:
        return "CONFLICTING"
    return "BEHIND" if "BEHIND" in said else ""


@dataclass
class Replay:
    """A pull request's branch, being replayed onto its base in a worktree of its own.

    Left where git stopped: `conflicts` are the files it could not merge at its
    first stop, and the rebase is still in progress in `workdir` — for a
    session to carry to its end. `error` is a replay that could not even get
    that far, and nothing else is then worth reading.
    """

    workdir: Path
    was: str = ""
    onto: str = ""
    conflicts: list[str] | None = None
    arrived: str = ""
    diff: str = ""
    error: str = ""


# How much of a pull request's diff goes into the prompt of the session that
# resolves it. The rest is one `git diff` away, and the session is told which.
DIFF_LIMIT = 40_000


def begin_replay(
    repo: Path, branch: str, onto: str, workdir: Path, settle: Settle | None = None
) -> Replay:
    """Start replaying a pushed branch onto its base, and stop where git stops.

    `replay_pushed`, without the abort: the same detached worktree on the
    branch as origin holds it — the local branch is never moved — but a rebase
    that hits a conflict is left in progress, because resolving it is the whole
    point. What the resolution needs to know comes with it: which commits
    landed on the base since the branch left it, and what the branch changes.

    What `settle` can settle is settled first, so that the files it listed are
    off the list the session is given — and a replay it carries to its end has
    no conflict left, and no session to pay for.
    """
    replay = Replay(workdir=workdir)
    with _writing(repo):
        fetch(repo)
        replay.was = git(["rev-parse", f"origin/{branch}"], repo).out
        replay.onto = git(["rev-parse", f"origin/{onto}"], repo).out
        if not replay.was or not replay.onto:
            missing = branch if not replay.was else onto
            replay.error = f"origin/{missing} is not here to replay"
            return replay
        fork = git(["merge-base", replay.was, replay.onto], repo).out
        replay.arrived = git(
            ["log", "--oneline", "--no-decorate", f"{fork}..{replay.onto}"], repo
        ).out
        diff = git(["diff", f"{fork}..{replay.was}"], repo).out
        replay.diff = diff if len(diff) <= DIFF_LIMIT else diff[:DIFF_LIMIT] + "\n[… cut]"
        git(["worktree", "prune"], repo)
        workdir.parent.mkdir(parents=True, exist_ok=True)
        if workdir.exists():
            remove_worktree(repo, workdir)
        added = git(["worktree", "add", "--detach", str(workdir), replay.was], repo)
        if not added.ok:
            replay.error = f"git worktree add: {added.err or added.out}"
            return replay
    result = git(["rebase", f"origin/{onto}"], workdir, environment=identity(workdir))
    if not result.ok and settle and conflicted(workdir):
        failure = settle(workdir, f"origin/{onto}")
        if not rebasing(workdir):
            replay.error = failure
            return replay
    replay.conflicts = conflicted(workdir)
    if not result.ok and not replay.conflicts:
        git(["rebase", "--abort"], workdir)
        lines = [
            line.strip() for line in (result.out + "\n" + result.err).splitlines() if line.strip()
        ]
        replay.error = lines[0] if lines else f"git rebase origin/{onto} failed"
    return replay


def conflicted(worktree: Path) -> list[str]:
    """The files git stopped on, unmerged in the index."""
    result = git(["diff", "--name-only", "--diff-filter=U"], worktree)
    return [line.strip() for line in result.out.splitlines() if line.strip()] if result.ok else []


def rebasing(worktree: Path) -> bool:
    """Is a rebase still in progress there — stopped, and never carried to its end?"""
    for name in ("rebase-merge", "rebase-apply"):
        found = git(["rev-parse", "--git-path", name], worktree)
        if found.ok and found.out and (Path(worktree) / found.out).exists():
            return True
    return False


def contains(worktree: Path, ancestor: str) -> bool:
    """Does HEAD carry that commit — is the branch on top of it?"""
    return git(["merge-base", "--is-ancestor", ancestor, "HEAD"], worktree).ok


def with_markers(worktree: Path, files: list[str]) -> list[str]:
    """Those of the files that still carry a conflict marker.

    Read off the files themselves: a marker committed by a resolution that
    `git add`-ed a file without resolving it is exactly what git no longer sees.
    """
    marked = []
    for name in files:
        try:
            lines = (
                (Path(worktree) / name).read_text(encoding="utf-8", errors="replace").splitlines()
            )
        except OSError:
            continue  # deleted on purpose, which is a resolution like any other
        if any(line.startswith(("<<<<<<< ", ">>>>>>> ")) or line == "<<<<<<<" for line in lines):
            marked.append(name)
    return marked


def push_aside(worktree: Path, name: str, accounts: Accounts | None = None) -> str:
    """Put HEAD on a branch of its own on origin, for somebody to look at.

    What a resolution that stopped halfway leaves behind: never the pull
    request's own branch. The name carries the commit, so pushing the same
    thing twice is the same branch and nothing is ever forced. Says why it
    could not, or nothing.
    """
    pushed = git(
        ["push", "origin", f"HEAD:refs/heads/{name}"],
        worktree,
        timeout=300,
        token=token_for(remote_url(worktree), accounts),
    )
    return "" if pushed.ok else (pushed.err or pushed.out or f"git push {name} failed")


def comment_pull_request(url: str, body: str, accounts: Accounts | None = None) -> bool:
    """Write that on the pull request. Whether it could, and never a failure."""
    if not shutil.which("gh"):
        return False
    result = run(
        ["gh", "pr", "comment", url, "--body", body[:60_000]],
        timeout=60,
        token=token_for(url, accounts),
    )
    return result.ok


def push_pictures(
    worktree: Path, name: str, files: list[Path], accounts: Accounts | None = None
) -> str:
    """Put those files on origin, alone in a commit of their own, under `refs/ponos/<name>`.

    GitHub's API takes no picture for a comment, but it shows any file of the
    repository by commit: a commit with no parent and nothing but the pictures,
    built from a throwaway index so that neither the branch, its worktree nor
    its index is touched. Outside `refs/heads/`, so it is no branch — nothing
    lists it, no CI starts on it — and the same name pushed again replaces it.
    The commit, or nothing when it could not.
    """
    with tempfile.TemporaryDirectory(prefix="ponos-pictures-") as scratch:
        index = {"GIT_INDEX_FILE": str(Path(scratch) / "index")}
        for path in files:
            blob = git(["hash-object", "-w", "--", str(path)], worktree)
            if not blob.ok:
                return ""
            added = git(
                ["update-index", "--add", "--cacheinfo", f"100644,{blob.out},{path.name}"],
                worktree,
                environment=index,
            )
            if not added.ok:
                return ""
        tree = git(["write-tree"], worktree, environment=index)
    if not tree.ok:
        return ""
    commit = git(
        ["commit-tree", tree.out, "-m", f"ponos: pictures for {name}"],
        worktree,
        environment={
            "GIT_AUTHOR_NAME": "ponos",
            "GIT_AUTHOR_EMAIL": "ponos@localhost",
            "GIT_COMMITTER_NAME": "ponos",
            "GIT_COMMITTER_EMAIL": "ponos@localhost",
        },
    )
    if not commit.ok:
        return ""
    pushed = git(
        ["push", "--force", "origin", f"{commit.out}:refs/ponos/{name}"],
        worktree,
        timeout=300,
        token=token_for(remote_url(worktree), accounts),
    )
    return commit.out if pushed.ok else ""


def pull_request_body(url: str, accounts: Accounts | None = None) -> str:
    """The description a pull request was opened with, or nothing."""
    if not shutil.which("gh"):
        return ""
    result = run(
        ["gh", "pr", "view", url, "--json", "body", "-q", ".body"],
        timeout=60,
        token=token_for(url, accounts),
    )
    return result.out if result.ok else ""


def current_name(owner_and_name: str, accounts: Accounts | None = None) -> str:
    """What GitHub calls that repository today, as `owner/name` — or nothing.

    A repository renamed on GitHub keeps answering to its old name: GitHub
    redirects, and `gh repo view old/name` reports the new one. Nothing means
    the question could not be asked or had no answer — `gh` missing, not
    authenticated, no network, or a repository that never existed under any
    name. The caller treats every one of those the same way: no rename known.
    """
    if not shutil.which("gh") or not is_repository(owner_and_name):
        return ""
    result = run(
        [
            "gh",
            "repo",
            "view",
            "--json",
            "nameWithOwner",
            "-q",
            ".nameWithOwner",
            "--",
            owner_and_name,
        ],
        timeout=60,
        token=token_for(owner_and_name, accounts),
    )
    return result.out if result.ok else ""


def pull_request_state(url: str, accounts: Accounts | None = None) -> str:
    """What GitHub says of that pull request: MERGED, OPEN, CLOSED — or nothing.

    Nothing means the question could not be asked: `gh` missing, not
    authenticated, the pull request deleted. A ticket is never moved on an
    answer we did not get — the next run asks again.

    The URL carries its repository, so this needs no worktree: the ticket's own
    one is long gone by the time anyone merges.
    """
    if not shutil.which("gh"):
        return ""
    result = run(
        ["gh", "pr", "view", url, "--json", "state", "-q", ".state"],
        timeout=60,
        token=token_for(url, accounts),
    )
    return result.out if result.ok else ""


def pull_request_unmergeable(url: str, accounts: Accounts | None = None) -> bool:
    """Does GitHub say that pull request can no longer be merged as it stands?

    A conflict (`CONFLICTING`, `DIRTY`), or a branch behind a base whose
    protection asks it to be up to date (`BEHIND`, which GitHub only reports
    then). `UNKNOWN` — GitHub has not computed it yet — and anything that could
    not be asked are not a conflict: the next reading asks again.
    """
    if not shutil.which("gh"):
        return False
    result = run(
        [
            "gh",
            "pr",
            "view",
            url,
            "--json",
            "mergeable,mergeStateStatus",
            "-q",
            '.mergeable + " " + .mergeStateStatus',
        ],
        timeout=60,
        token=token_for(url, accounts),
    )
    if not result.ok:
        return False
    said = result.out.split()
    return bool(said) and (
        said[0] == "CONFLICTING" or (len(said) > 1 and said[1] in ("DIRTY", "BEHIND"))
    )


def pull_request_head(url: str, accounts: Accounts | None = None) -> str:
    """The commit the pull request's branch is at, or nothing when GitHub cannot say.

    What tells a push from a wait: the checks are those of this commit, so a
    head that is not the one last read means they are all to be read again.
    """
    if not shutil.which("gh"):
        return ""
    result = run(
        ["gh", "pr", "view", url, "--json", "headRefOid", "-q", ".headRefOid"],
        timeout=60,
        token=token_for(url, accounts),
    )
    return result.out.strip() if result.ok else ""


def pull_request_files(
    url: str, accounts: Accounts | None = None, timeout: int = 60
) -> list[dict[str, Any]]:
    """The files the pull request touches, each with its lines added and removed.

    What a decision taken on a phone reads in place of the diff: the diff itself
    is GitHub's to show, and unreadable at that width; the list of what moved,
    and by how much, is what tells a two-line fix from a rewrite. Nothing when
    GitHub cannot say, which the console reads as not knowing.
    """
    if not shutil.which("gh"):
        return []
    result = run(
        ["gh", "pr", "view", url, "--json", "files"],
        timeout=timeout,
        token=token_for(url, accounts),
    )
    try:
        files = json.loads(result.out or "{}").get("files") if result.ok else None
    except (ValueError, AttributeError):
        return []
    return [
        {
            "path": str(one.get("path") or ""),
            "additions": int(one.get("additions") or 0),
            "deletions": int(one.get("deletions") or 0),
        }
        for one in (files if isinstance(files, list) else [])
        if isinstance(one, dict) and one.get("path")
    ]
