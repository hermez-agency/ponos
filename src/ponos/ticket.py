"""A ticket, and the work it becomes once a run has taken it on.

Two nouns and three readings of them, and nothing that does anything: this is
the bottom of the runner. Every module that does a piece of a run — claiming,
executing, delivering, answering — passes a `Ticket` or a `Job` to the next
one, so they have to live somewhere that none of those modules owns, or the
first one to import the second would be importing the whole run back.

`Ticket` is a page read the way a run reads it; `Job` is that ticket
once a run has decided where it will happen — which branch, which worktree,
which session, in whose voice — and is filled in as the run learns the rest.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

from . import agents, goals, store
from .projects import Project

if TYPE_CHECKING:
    from .forks import Fork
    from .local_ci import Checked


@dataclass
class Ticket:
    page: store.Page

    @property
    def id(self) -> str:
        return self.page.id.replace("-", "")

    @property
    def title(self) -> str:
        return self.page.title or "(untitled ticket)"

    @property
    def url(self) -> str:
        return self.page.url

    @property
    def public_id(self) -> str:
        """`PON-142`, the id said out loud — see public_ids.py; empty for a page that has none."""
        return str(self.page.raw.get("public_id") or "")

    @property
    def address(self) -> str:
        """What a prompt says of where the ticket is: its page, and the id to name it by."""
        if not self.public_id:
            return self.url
        return (
            f"{self.url}\n- Public id: {self.public_id} — name the ticket by it in your "
            "messages, not by its long id"
        )


@dataclass
class Job:
    ticket: Ticket
    project: Project
    branch: str
    base: str
    workdir: Path
    body: str = ""
    session_id: str = ""
    log: Path | None = None
    session_home: Path | None = None
    model: str = ""
    # The effort of its session, "" for Claude Code's default — see effort.py.
    effort: str = ""
    # Whether `model` was chosen by the runner rather than read off the ticket,
    # and whether that choice was one level up from a run that failed — see
    # models.py. Written into the run's journal, which is where the next
    # attempt reads them back.
    chosen: bool = False
    escalated: bool = False
    agent: agents.Agent = field(default_factory=agents.Agent)
    goal: goals.Goal = field(default_factory=goals.Goal)
    comments: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    resumed: bool = False
    # The branch an interrupted worktree of this ticket was saved to, if one was.
    backup: str = ""
    # What the session is told when the project's setup command has run in its
    # worktree: that it has, and that it is not to install again.
    prepared: str = ""
    # The test workers its session is held to, decided as it is launched and said
    # to it twice — its prompt and its environment. See resources.share.
    workers: int = 0
    # Which of the four types the ticket was run as — see kinds.py — and the
    # repository it is not worked in but may read, when the type took it off
    # one. Both empty for a ticket run the way every ticket used to be.
    kind: str = ""
    reference: Path | None = None
    # Whether its session may push a branch and open a pull request: false for
    # a ticket that is not code, unless its mission says so — see
    # `kinds.delivers`, and guards.py for what holds it to that.
    delivers: bool = True
    # What kind of change a code ticket is — see subtypes.py — "" for none.
    subtype: str = ""
    # The browser an external ticket acts in, once the run has chosen: "ponos"
    # for Ponos's own (browser.py), "" for Claude in Chrome as before.
    browser: str = ""
    # The browser profiles its session holds, and is given as `browser-<name>`
    # servers — see profiles.py. Empty for every ticket that named none.
    profiles: tuple[str, ...] = ()
    # Whether `session_id` names a conversation Claude Code already has, to be
    # carried on rather than opened. Only ever true for a ticket that came back
    # ticked as waiting for credit — see `prepare`.
    resume: bool = False
    # The step of an earlier run this job's session starts from, asked from the
    # console (« Relancer depuis ici »): a copy of that session cut there, told
    # what the person added — see forks.py. None for every other session.
    fork: Fork | None = None
    # The project's secrets, read from `[vault]` once per session and handed to
    # it as environment variables — see vault.py. Never written anywhere.
    secrets: dict[str, str] = field(default_factory=dict)
    # Which of them are the addresses of the vault's entries (`<NAME>_URL`):
    # given beside the keys, and no secret — see vault_store.addresses.
    addresses: list[str] = field(default_factory=list)
    # « Plan d'abord » — see planning.py. "propose" for a session that only
    # plans (and `plan` holds the one it amends, if any), "carry" for one that
    # carries out the plan approved in `plan`, with the `answer` that approved
    # it; "" for an ordinary session.
    planning: str = ""
    plan: str = ""
    answer: str = ""
    # What the self-review raised and what became of it, as the pull request
    # says it under the session's summary — see review.py. "" for nothing to say.
    review: str = ""
    # The local CI of this run, once somebody asked about it: the self-review
    # is told it, and `Execution._local_ci` does not run the same commit twice.
    ci: Checked | None = None
    # Whether the worktree was an earlier attempt's branch, picked up — which
    # makes its push a forced one. Kept on the job so that a session adopted
    # after a restart pushes the way the one that started it would have.
    reused: bool = False
    # The run this job writes into the local journal, once opened — see
    # journal.py — so that an adopted session goes on writing into the same one.
    run: int | None = None
    # Whether this job's session is the ticket's own — the one a restart
    # adopts and carries on (adoption.py) — and the session a runner before
    # this one started, when it is being carried on: a `session.Handle`, typed
    # loosely so that this module still depends on nothing.
    adoptable: bool = False
    adopted: object = None


def named(ticket: Ticket) -> str:
    """The title, then the id said out loud: what a notification calls the ticket."""
    public = str(ticket.page.raw.get("public_id") or "")
    return f"{ticket.title} ({public})" if public else ticket.title


def short_id(page_id: str) -> str:
    """Eight characters that actually tell two tickets apart.

    Page IDs are time-ordered: two tickets created the same day share a
    long *prefix*. Taking the first eight gave both of the first two tickets
    written for this tool the same short id — which would have had them fight
    over one scratch directory. The tail is where the entropy is.
    """
    return page_id.replace("-", "")[-8:]


def is_blank(body: str) -> bool:
    """A ticket body that says nothing, template headings included.

    A database template fills a new page with empty headings. They are not
    blank text, so they would travel into the prompt as noise and — worse —
    stop the "everything is in the title" fallback from firing on a ticket
    whose whole content is its title.
    """
    for line in body.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and set(stripped) != {"-"}:
            return False
    return True


def slugify(text: str, limit: int = 40) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return (text[:limit].rstrip("-")) or "ticket"
