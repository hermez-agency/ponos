"""`resources.py`: what a session is given of the machine."""

from __future__ import annotations

from pathlib import Path

from support import _bare_runner, _patched, case

from ponos import resources, state


@case
def a_session_alone_gets_more_than_one_worker() -> None:
    with _patched(resources, cores=lambda: 20, available_mb=lambda: 30_000):
        assert resources.share(0, 1, 15) == resources.WORKERS_AT_MOST
        assert resources.share(0, 1, 1) == resources.WORKERS_AT_MOST, "nobody to leave room to"


@case
def sessions_side_by_side_divide_the_cores() -> None:
    with _patched(resources, cores=lambda: 20, available_mb=lambda: 30_000):
        assert resources.share(0, 3, 15) == 5, "three, and a place for one more"
        assert resources.share(0, 4, 4) == 5, "no place left: no margin"
        assert resources.share(0, 15, 15) == 1
        assert resources.share(0, 30, 15) == 1, "started past the limit"


@case
def a_small_machine_keeps_its_workers_few() -> None:
    with _patched(resources, cores=lambda: 4, available_mb=lambda: 8_000):
        assert resources.share(0, 1, 15) == 2
        assert resources.share(0, 5, 15) == 1, "one at the least"
    with _patched(resources, cores=lambda: 20, available_mb=lambda: 3_500):
        assert resources.share(0, 1, 15) == 3, "no more than the memory holds"
    with _patched(resources, cores=lambda: 20, available_mb=lambda: 200):
        assert resources.share(0, 1, 15) == 1
    with _patched(resources, cores=lambda: 20, available_mb=lambda: None):
        assert resources.share(0, 1, 15) == resources.WORKERS_AT_MOST, "unknown memory"


@case
def a_number_written_is_the_number_given() -> None:
    with _patched(resources, cores=lambda: 4, available_mb=lambda: 200):
        assert resources.share(12, 9, 15) == 12


@case
def the_sessions_of_the_machine_are_counted_at_each_launch(state_home: Path) -> None:
    runner = _bare_runner(None)
    runner.config.runner.max_concurrent = 15
    with _patched(resources, cores=lambda: 20, available_mb=lambda: 30_000):
        assert runner.workers == resources.WORKERS_AT_MOST
        for name in ("a", "b", "c"):
            state.track_session(name, name * 32, {})
        assert runner.workers == 4, "three running, this one, and one more"
        # Places just taken, their sessions not started yet: counted all the same.
        runner.__dict__["_places"] = dict.fromkeys(range(9))
        assert runner.workers == 2
