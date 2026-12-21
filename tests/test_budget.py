"""`budget.py`: the daily limit proposed, and what says there is none."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

from support import _config, case

from ponos import budget, db


def _spent(days_ago: int, cost: float) -> None:
    at = datetime.now().astimezone().replace(hour=12) - timedelta(days=days_ago)
    with db.transaction() as connection:
        connection.execute(
            "INSERT INTO spending (at, ticket, cost_usd) VALUES (?, '', ?)",
            (at.astimezone(UTC).isoformat(timespec="seconds"), cost),
        )


@case
def the_proposal_is_the_highest_ordinary_day_with_headroom() -> None:
    proposed = budget.from_days([20.0, 40.0, 30.0, 50.0, 0.0, 100.0, 600.0])
    assert proposed is not None
    assert (proposed.days, proposed.discarded, proposed.highest) == (5, 1, 100.0), proposed
    assert proposed.daily_usd == 120.0, "100 $ and 20 %, on a step of 5"
    assert proposed.fence < 600.0


@case
def too_few_days_propose_nothing() -> None:
    assert budget.from_days([10.0, 10.0, 10.0, 10.0, 0.0]) is None


@case
def the_proposal_reads_thirty_days_and_leaves_today_out(state_home: Path) -> None:
    for days_ago, cost in enumerate((900.0, 10.0, 10.0, 6.0, 4.0, 10.0)):
        _spent(days_ago, cost)
    _spent(3, 5.0)
    _spent(31, 500.0)
    proposed = budget.proposal()
    assert proposed is not None
    assert (proposed.days, proposed.highest, proposed.daily_usd) == (5, 11.0, 15.0), proposed


@case
def health_says_there_is_no_limit_and_proposes_one(state_home: Path) -> None:
    from ponos import health
    from ponos.health.settings import _budget

    (check,) = _budget(_config(""))
    assert check.state == health.WARN and "No spending limit" in check.said
    assert "{{least}} days" in check.steps[0]
    for days_ago in range(1, 6):
        _spent(days_ago, 10.0)
    (check,) = _budget(_config("[budget]\nper_ticket_usd = 2\n"))
    assert check.state == health.WARN and "only ${{ticket}} a session" in check.said
    assert check.params["proposed"] == "15"
    assert "reports" in check.cause, "the amounts are the CLI's"
    (check,) = _budget(_config("[budget]\ndaily_usd = 15\n"))
    assert check.state == health.OK and check.params["daily"] == "15.00"
