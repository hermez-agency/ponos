"""The fixes a check offers, made once confirmed.

Apart from the checks because a fix writes — to somebody's clone, their
state directory — where a check only reads: the one module of the package
that changes anything.
"""

from __future__ import annotations

from .. import config as config_module
from .. import disk, git, leftovers, projects, provider, store, vault_store
from .. import workspace as workspace_module
from .board import _project_rows
from .check import PROBE_TIMEOUT, _first_line
from .installation import _spared
from .machine import LIVE_CHECKOUTS


def tighten_state() -> tuple[int, int]:
    """Close what is in the state directory to other accounts: how many entries, how many refused.

    Only modes change, and only the bits of the group and of others: a script
    keeps its owner's `x`, a link is left alone with what it points at, nothing
    is removed. The checkouts of live tickets are closed by their folder and not
    walked: a container running on one under another account would lose its
    files. Those set aside are, as nothing runs there; what a container wrote in
    them as another account is refused, and stays behind the folder's own mode.
    """
    loose = disk.open_to_others(config_module.state_dir(), LIVE_CHECKOUTS)
    tightened = sum(disk.tighten(path) for path in loose)
    return tightened, len(loose) - tightened


def fix(
    config: config_module.Config,
    client: store.Store,
    action: str,
    target: str = "",
    *,
    confirmed: bool = False,
    by: str = "",
) -> str:
    """Make one of the fixes a check offered, and say what was done.

    Refuses without `confirmed`: a fix changes somebody's clone or their
    machine, and the console asks first, but this does not rely on it.
    """
    if not confirmed:
        raise PermissionError("a fix is made only once it is confirmed")
    if action == "state_private":
        tightened, _ = tighten_state()
        return f"{tightened} entries tightened"
    if action == "stray_processes":
        root = leftovers.worktrees()
        worktree = root / target
        # Asked again: the ticket may have been taken up since the band was drawn.
        if not target or worktree.parent != root or worktree in _spared():
            raise LookupError("that worktree is not one left behind")
        pids = [pid for pid, _ in leftovers.processes(worktree)]
        leftovers.kill(pids)
        return f"{len(pids)} process(es) stopped"
    if action == "project_branch":
        space = workspace_module.resolve(client, config.board)
        row = next((row for row in _project_rows(client, space) if row["id"] == target), None)
        if row is None:
            raise LookupError("that project is not on the board")
        resolver = projects.Resolver(config.runner.workspace_root, config.github)
        path = resolver.locate(row["name"], row["path"], row["repository"], row["id"])
        if path is None:
            raise LookupError("that project has no local copy")
        result = git.git(["remote", "set-head", "origin", "--auto"], path, timeout=PROBE_TIMEOUT)
        if not result.ok:
            raise RuntimeError(
                _first_line(result.err or result.out) or "git remote set-head failed"
            )
        return git.default_branch(path)
    if action == "vault_every_project":
        # Asked again: an entry given projects since the band was drawn keeps them.
        alone = {entry["name"] for entry in vault_store.listing() if not entry["projects"]} & set(
            target.split(",")
        )
        for name in sorted(alone):
            vault_store.change(name, projects=[vault_store.EVERY], by=by)
        return f"{len(alone)} entr{'y' if len(alone) == 1 else 'ies'} given to every project"
    if action == "use_provider":
        # Asked again: signed in since the band was drawn, the subscription stays.
        if target != provider.spare(config) or provider.cli_login().ok:
            raise LookupError("Claude Code answers the sessions: there is nothing to change")
        check = (
            provider.openrouter_key(config.openrouter.key, config.openrouter.base_url)
            if target == "openrouter"
            else provider.api_key(config.claude.api_key)
        )
        if not check.ok:
            raise ValueError(check.said)
        config_module.edit(config.path, [("claude", "provider", target)])
        return f"the sessions run on {provider.NAMES[target]}"
    raise ValueError(f"unknown fix: {action}")
