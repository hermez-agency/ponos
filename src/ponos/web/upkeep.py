"""The health of the installation, and the room it takes on this disk.

What the top of the dashboard warns about, the fixes a check offers, and the
daily tidy run on request. Both write — a fix changes the board, a tidy removes
worktrees — so both are made only once they are asked for in so many words: a
fix confirmed, a tidy that leaves the tickets in flight alone.
"""

from __future__ import annotations

import logging
import threading
import time
from datetime import UTC, datetime
from typing import Any

from .. import cleanup, health, resources
from .. import config as config_module
from .base import Base

logger = logging.getLogger(__name__)

# Measuring the state directory walks every file of every worktree — 25 GB of
# them on the day the console started showing it. Once in a while is plenty: it
# grows by the ticket, not by the second.
DISK_TTL = 600

# The checks start `claude --version` and `gh auth status` (which asks GitHub),
# read the board and look through every project: ten seconds on a busy
# day, and the band asks each time the tickets page is drawn. What they find
# changes when somebody mends it — a fix, a saved setting, "Recheck" — and those
# ask afresh; the rest of the time a few minutes old is the same answer.
HEALTH_TTL = 300

# Who is checking again in the background, so that ten pages opened on an
# expired answer start one check, not ten. See `Upkeep.health`.
_RECHECKING = threading.Lock()


class Upkeep(Base):
    def disk(self, *, fresh: bool = False) -> dict[str, Any]:
        """The room the runner takes on this machine, and what keeps it in check."""
        held = getattr(self, "_disk", None)
        if fresh or held is None or time.time() - held[0] > DISK_TTL:
            worktrees = cleanup.worktree_sizes()
            sizes = cleanup.sizes({"worktrees": sum(size for _, size in worktrees)})
            held = (time.time(), sizes, worktrees)
            self._disk = held
        measured, sizes, worktrees = held
        settings = self.config.runner
        # Read every time, unlike the sizes: it is one call, and a console that
        # says the disk has room when it just filled up is worse than none.
        room = resources.disk_mb(config_module.state_dir())
        free = room[0] if room else None
        return {
            "sizes": sizes,
            "worktrees": [{"name": name, "size": size} for name, size in worktrees[:20]],
            "free_mb": free,
            "disk_mb": room[1] if room else None,
            "min_free_disk_mb": settings.min_free_disk_mb,
            "short": resources.short_of_disk(settings.min_free_disk_mb, config_module.state_dir())
            is not None,
            "stale_worktree_days": settings.stale_worktree_days,
            "total": sum(sizes.values()),
            "measured_at": datetime.fromtimestamp(measured, UTC).isoformat(),
            "tidied_at": (
                datetime.fromtimestamp(cleanup.tidied_at(), UTC).isoformat()
                if cleanup.tidied_at()
                else ""
            ),
            "retention_days": settings.log_retention_days,
            "logs_max_mb": settings.log_max_mb,
            "clean_done_worktrees": settings.clean_done_worktrees,
        }

    def health(self, *, fresh: bool = False) -> dict[str, Any]:
        """What is wrong with the installation, for the top of the dashboard. See `health.py`.

        An answer past its time is still the one given: whoever opened the
        dashboard then waited the whole check — eighteen seconds, measured —
        for a band that most days says nothing. It is checked again behind the
        answer, and what that finds reaches the page on the stream (`health`).
        Only "Recheck", a fix or a saved setting — nothing held — wait for it.
        """
        held: tuple[float, dict[str, Any]] | None = getattr(self, "_health", None)
        if fresh or held is None:
            return self._check_health()
        if time.time() - held[0] > HEALTH_TTL:
            self._recheck_health()
        return held[1]

    def _check_health(self) -> dict[str, Any]:
        checks = health.run(self.config, self.runner.client)
        report = {
            "checks": [check.asdict() for check in checks],
            "problems": health.problems(checks),
            "checked_at": datetime.now(UTC).isoformat(),
        }
        self._health = (time.time(), report)
        return report

    def _recheck_health(self) -> None:
        with _RECHECKING:
            if getattr(self, "_health_rechecking", False):
                return
            self._health_rechecking = True

        def work() -> None:
            try:
                report = self._check_health()
            except Exception:
                # The answer held stays, and the next page tries again.
                logger.exception("health: the background check failed")
                return
            finally:
                self._health_rechecking = False
            self.hub.publish("health", **report)

        threading.Thread(target=work, name="ponos-health", daemon=True).start()

    def fix_health(self, payload: dict[str, Any], by: str = "") -> dict[str, Any]:
        """One fix a check offered, once the page says it was confirmed."""
        if payload.get("confirmed") is not True:
            raise ValueError("a fix is made only once it is confirmed")
        done = health.fix(
            self.config,
            self.runner.client,
            str(payload.get("action") or ""),
            str(payload.get("target") or ""),
            confirmed=True,
            by=by,
        )
        if payload.get("action") == "use_provider":
            # The file changed: everything read under the old answer goes, as after a save.
            self.forget()
            self.hub.publish("settings", saved=["claude.provider"])
            self.watch.nudge()
        # The board's shape just changed under the cache that reads it.
        self.forget_projects()
        return {"done": done, **self.health(fresh=True)}

    def clean(self) -> dict[str, Any]:
        """The daily tidy, now. The worktrees of the tickets in flight are left
        alone by the tidy itself — see `state.going`."""
        tidied = self.runner.tidy(now=True)
        return {
            "removed": len(tidied.removed) if tidied else 0,
            "logs": tidied.logs if tidied else 0,
            "freed": tidied.freed if tidied else 0,
            **self.disk(fresh=True),
        }
