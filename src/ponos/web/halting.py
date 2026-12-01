"""Ponos paused and resumed from the console, the CLI and the MCP — one road for the three.

The pause itself is a file (pause.py), read by the daemon; what is done here is
what the daemon cannot do alone. Pausing *now* stops the sessions in flight,
and that is the console's own path (`set_status` → `_stop`: the run that holds
the session is asked, the worktree saved, the ticket commented and moved) —
the very path of a ticket's « Pause » button, taken for each of them, side by
side rather than one after the other, since each may wait for its session up to
`STOP_WAIT_SECONDS`. Resuming puts the tickets the pause stopped back in Ready
the same way, and wakes the daemon, so that the first ready ticket starts in
the seconds that follow rather than at its next look.

The phones are told by the daemon, which sees the file change whoever changed
it — a pause typed in a terminal and one clicked in the console are one
event — and which alone sees a pause reach its end.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .. import pause, store, tickets
from .base import Base

logger = logging.getLogger(__name__)


def shown(held: pause.Pause | None = None) -> dict[str, Any] | None:
    """The pause in force as the header and the band read it; None when there is none."""
    held = held if held is not None else pause.current()
    return held.as_dict() if held is not None else None


class Halting(Base):
    def runner_pause(self) -> dict[str, Any]:
        """Whether Ponos is paused, since when, by whom, until when — and how many ready tickets wait."""
        ready = self.config.board.state("ready")
        return {
            "pause": shown(),
            "ready": len(tickets.listing(status=ready)),
        }

    def pause_runner(
        self, mode: str = pause.DRAIN, until: str = "", by: str = ""
    ) -> dict[str, Any]:
        """Pause Ponos — or change the pause in force — and, `now`, the sessions in flight too.

        Written before anything is stopped: the daemon must not hand a place
        freed by a stopped session to the next ticket of the queue.
        """
        held = pause.begin(mode, until, by)
        _wake()
        if held.mode == pause.NOW:
            pause.stopped(self._stop_all())
        return self.runner_pause()

    def resume_runner(self) -> dict[str, Any]:
        """End the pause: the tickets it stopped back in Ready, and the daemon woken."""
        held = pause.end()
        if held is not None:
            settings = self.config.board
            for ticket in held.stopped:
                # Only a ticket still where the pause put it: one moved by hand since stays.
                if self._status_of_now(ticket) != settings.state("paused"):
                    continue
                try:
                    self.set_status(ticket, "ready", settings.state("paused"))
                except (ValueError, LookupError, store.StoreError) as error:
                    logger.warning("%s: not put back in Ready after the pause: %s", ticket, error)
        _wake()
        return self.runner_pause()

    def _stop_all(self) -> list[str]:
        """Pause every session in flight, side by side; the tickets that were."""
        settings = self.config.board
        running = settings.state("running")
        going = [record.id for record in tickets.listing(status=running)]
        if not going:
            return []

        def stopped(ticket: str) -> str:
            try:
                self.set_status(ticket, "paused", running)
            except (ValueError, LookupError, store.StoreError) as error:
                logger.warning("%s: not paused with Ponos: %s", ticket, error)
                return ""
            return ticket

        with ThreadPoolExecutor(max_workers=len(going), thread_name_prefix="tr-pause") as pool:
            return [ticket for ticket in pool.map(stopped, going) if ticket]

    def _status_of_now(self, ticket: str) -> str:
        """A ticket's status as `ponos.db` says it now, rather than as the console last drew it."""
        found = tickets.get(ticket)
        return found.status if found is not None else ""


def _wake() -> None:
    """The daemon told to look now — nothing, when none runs."""
    from .. import daemon

    daemon.nudge()
