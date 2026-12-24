"""The console's API: what the page reads and writes, once the door is passed.

Every route here is behind the guard `app.py` puts in front of the whole
application — the token or a sign-in, the `Host` it was reached under, and on
a write the header no page elsewhere can set. Nothing in this module checks
any of it again, and nothing here may be reached without it: a route added
here is a route added behind the door.

Two things are said once, here, rather than in each route:

- **What a failure answers.** The `Api` raises what it raises — a `LookupError`
  for a ticket that is not there, a `RuntimeError` for a write that came too
  late — and `Answered` turns it into the status the page has always read,
  the same mapping for every route of a method. A read and a write do not
  map alike: a read has no "too late".
- **What a body is.** JSON, whatever the `Content-Type` said: the page and the
  scripts that post here never sent anything else, and a client that labelled
  it `application/x-www-form-urlencoded` — `urllib` does, by default — was
  understood. The models below say which fields a write reads, for the
  OpenAPI schema the page's types come from; they are lenient about the rest,
  as the dictionaries they replace were.

Every route is a plain `def`: the `Api` waits on the board, git and processes,
and FastAPI runs such a route on a thread of its own — which is what
`http.server` did for every request.
"""

from __future__ import annotations

import hmac
import importlib
import json
import logging
import queue
import re
from collections.abc import Callable, Coroutine, Iterator
from typing import Any, Literal
from urllib.parse import unquote

from fastapi import APIRouter, Body, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import StreamingResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from starlette.concurrency import run_in_threadpool
from starlette.convertors import Convertor, register_url_convertor

from .. import (
    activity,
    browser,
    environment,
    journal,
    notifications,
    orca,
    page_files,
    preview,
    projectless,
    push,
    speech,
    store,
    transfer,
    update,
    vault,
    vault_store,
    voice,
)
from .. import config as config_module
from .. import tickets as tickets_module
from .. import triggers as triggers_module
from . import accounts, agui, answers, creation, github, mcp_setup, sessions, setup
from . import attempts as attempts_module
from .api import Api

logger = logging.getLogger(__name__)

# Bodies are small — a ticket, a message, a command. Anything larger is a
# mistake, and reading it would be the mistake becoming ours.
MAX_BODY = 256 * 1024
# The chat's door reads only the last user message of what it is posted, but
# another AG-UI client sends the whole thread each turn: it gets room for it.
MAX_RUN_BODY = 32 * 1024 * 1024
TOO_LARGE = (
    "this request is too large for the console: send files as attachments, not inside the message"
)

# Except a picture, which is a file and not a message: the console shrinks it
# before sending, and this is the board's own ceiling for one piece.
MAX_PICTURE = 20 * 1024 * 1024

# What a picture is served under. It is drawn by an <img> and never run: an SVG
# opened on its own, at this origin, would otherwise be a page with a script.
PICTURE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox"


class _Pattern(Convertor[str]):
    """A path segment matched against a pattern, handed over as it is.

    The routes' identifiers are matched as `http.server` matched them: a path
    whose segment is not a page id is no route at all — a 404 — rather than a
    route that refuses its argument.
    """

    def __init__(self, regex: str) -> None:
        self.regex = regex  # type: ignore[misc]  # one pattern per route, not per class

    def convert(self, value: str) -> str:
        return value

    def to_string(self, value: str) -> str:
        return value


# A page, with or without its dashes; a file of the conversation; a
# picture's slot; a log file's name.
register_url_convertor("page", _Pattern(r"[0-9a-fA-F-]{32,36}"))


class _TicketReference(_Pattern):
    """A ticket as a person names it: `PON-142` in any case, the eight last characters, or its id.

    Handed over as the id of thirty-two characters, so that every route below
    works with the id and none of them has to know the other forms. A reference
    no ticket answers to is left as it was, and the route says it is not there.
    """

    def convert(self, value: str) -> str:
        found = tickets_module.resolve(value)
        return found.id if found else value


register_url_convertor(
    "ticket", _TicketReference(r"[0-9a-fA-F-]{32,36}|[A-Za-z][A-Za-z0-9]*-[0-9]+|[0-9a-fA-F]{8}")
)
register_url_convertor("attachment", _Pattern(r"[0-9a-f]{12}"))
register_url_convertor("slot", _Pattern(r"\w+"))
register_url_convertor("log", _Pattern(r"[\w.\-]+"))


def answer(payload: Any, code: int = 200) -> Response:
    """Every answer of the API, masked on its way to the page: see vault.py."""
    return Response(
        json.dumps(vault.masked(payload), ensure_ascii=False).encode(),
        status_code=code,
        media_type="application/json",
    )


def fail(code: int, message: str) -> Response:
    return answer({"error": message}, code)


def _first_line(error: BaseException) -> str:
    return (str(error).splitlines() or [""])[0]


def failure(error: Exception, request: Request) -> Response:
    """What a route that raised answers: the status the page reads it by.

    Called from the `except` that caught it: a 500 leaves its trace in the
    journal, which the answer — one line of JSON — does not carry.
    """
    if request.method == "GET":
        if isinstance(error, store.StoreError):
            return fail(502, f"the board: {_first_line(error)}")
        if isinstance(error, LookupError):
            return fail(404, str(error))
        return _crashed(error, request)
    if isinstance(error, config_module.ConfigError):
        return fail(400, _first_line(error))
    if isinstance(error, projectless.UnknownProject):
        # The request was understood; the project it names is nobody's.
        return fail(422, str(error))
    if isinstance(error, ValueError):
        return fail(400, str(error))
    if isinstance(error, LookupError):
        return fail(404, str(error))
    if isinstance(error, RuntimeError):
        return fail(409, str(error))
    if isinstance(error, FileNotFoundError):
        return fail(503, str(error))
    if isinstance(error, store.StoreError):
        return fail(502, f"the board: {_first_line(error)}")
    return _crashed(error, request)


def _crashed(error: Exception, request: Request) -> Response:
    logger.exception("console: %s %s failed", request.method, request.url.path)
    return fail(500, _first_line(error))


def refusal(error: RequestValidationError) -> Response:
    """A body that is not what the route reads, said the way every refusal is."""
    for problem in error.errors():
        if problem.get("type") == "json_invalid":
            return fail(400, "the body is not JSON")
        where = ".".join(str(part) for part in problem.get("loc", ())[1:])
        said = str(problem.get("msg", "invalid"))
        return fail(400, f"{where}: {said}" if where else said)
    return fail(400, "invalid request")


def _as_json(request: Request) -> Request:
    """The same request, its body labelled JSON — see the module's docstring."""
    headers = [(name, value) for name, value in request.scope["headers"] if name != b"content-type"]
    scope = {**request.scope, "headers": [*headers, (b"content-type", b"application/json")]}
    return Request(scope, request.receive)


class Answered(APIRoute):
    """A route of the API: its failures answered, its body read as JSON."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()
        reads_body = self.body_field is not None

        async def answered(request: Request) -> Response:
            if reads_body:
                try:
                    length = int(request.headers.get("content-length") or 0)
                except ValueError:
                    length = 0
                if length > (MAX_RUN_BODY if self.path.endswith("/agui") else MAX_BODY):
                    return fail(413, TOO_LARGE)
                request = _as_json(request)
            try:
                return await handler(request)
            except HTTPException:
                raise
            except RequestValidationError as error:
                return refusal(error)
            except Exception as error:  # noqa: BLE001
                return failure(error, request)

        return answered


router = APIRouter(route_class=Answered)


def _api(request: Request) -> Api:
    api: Api = request.app.state.console.api
    return api


def _who(request: Request) -> accounts.Account | None:
    """The account a request comes from — None for the token. See `app.Asking`."""
    asking = getattr(request.state, "asking", None)
    return getattr(asking, "account", None)


def _signed(request: Request) -> str:
    """The name a comment written for this request is signed with, or "".

    Only once the console is shared: alone, the console's own sign-in is the
    only person it could be, and its comments read as they always have.
    """
    who = _who(request)
    return who.name if who and accounts.shared() else ""


def _done(request: Request, ticket: str, action: str, detail: str = "") -> None:
    """Write down, in the ticket's audit, what this request just did to it."""
    accounts.record(ticket, _who(request), action, detail)


# -- what a write carries ------------------------------------------------------


class Payload(BaseModel):
    """A body the API reads some fields of, and tolerates anything else in."""

    model_config = ConfigDict(extra="allow", coerce_numbers_to_str=True)


class NewTicket(Payload):
    title: str = ""
    body: str = ""
    project: str = ""
    ready: bool = True
    priority: Any = ""
    type: str = ""
    model: str = ""
    effort: str = ""
    """`low`, `medium`, `high`, `xhigh` or `max`; empty is Claude Code's own default."""
    subtype: str = ""
    on: str = ""
    goal: str = ""
    plan: bool = False
    attempts: Any = 1
    validation: str = ""
    scheduled: str = ""
    """Held back until then: ISO 8601, with its offset; empty runs it as soon as it may."""
    after: list[str] | str = []
    """The tickets it waits for — `PON-36` or an id; a ready ticket with unfinished ones waits."""


class On(Payload):
    on: str = ""


class Scheduled(Payload):
    scheduled: str = ""
    """ISO 8601, with its offset; empty removes the date."""


class After(Payload):
    after: list[str] | str = []
    """The tickets it waits for, all of them — `PON-36` or an id; empty waits for none."""


class Halting(Payload):
    mode: str = "drain"
    """`drain`: the sessions in flight finish; `now`: they are paused too."""
    until: str = ""
    """When to resume on its own — ISO 8601, "+1h", "demain 9h"; empty: by hand."""


class Move(Payload):
    column: str = ""
    # The column the page last saw the ticket in: a move from a board that is
    # out of date is refused rather than applied.
    seen: str | None = Field(default=None, alias="from")


class Text(Payload):
    text: str = ""


class Branch(Text):
    position: int = 0
    """The step of the run the new session starts from, as the journal numbers it."""


class Spoken(Text):
    mode: str = ""
    """To a session that runs: `steer` (a correction, the default) or `follow` (when it has finished)."""


class Chosen(Payload):
    key: str = ""
    number: int | None = 0
    text: str = ""
    model: str = ""
    titles: list[str] | None = None


class Line(Payload):
    line: str = ""


class Sent(Payload):
    text: str = ""
    attachments: list[str] | None = None


class Model(Payload):
    model: str = ""


class NewChat(Payload):
    """The conversation the page leaves: the new one starts on its model."""

    like: str = ""


class RunAgentInput(Payload):
    """What an AG-UI client posts to start a run: see `run_chat`."""

    threadId: str = ""  # noqa: N815 — AG-UI's own names
    runId: str = ""  # noqa: N815
    messages: list[Any] = Field(default_factory=list)
    forwardedProps: dict[str, Any] | None = None  # noqa: N815


class Say(Payload):
    """A reply, or a part of one, to be read aloud — see `speech.plan`."""

    text: str = ""
    lang: str = ""
    final: bool = True


class Title(Payload):
    title: str = ""


class ProjectLink(Payload):
    project: str = ""


class Scope(Payload):
    # Absent is every scope; "" is the workspace's.
    project: str | None = None


class Organisation(Payload):
    organisation: str = ""
    origin: Literal["setup", "settings"] = "settings"


class Slug(Payload):
    slug: str = ""


class Picture(Payload):
    url: str = ""
    emoji: str = ""
    remove: bool = False


class Probe(Payload):
    target: str = ""


class Read(Payload):
    # One notification, or all of them when absent.
    id: int | None = None


class Named(Payload):
    name: str = ""


class PushKeys(Payload):
    p256dh: str = ""
    auth: str = ""


class OrcaSwitch(Payload):
    on: bool


class Endpoint(Payload):
    endpoint: str = ""


class Subscribed(Payload):
    # A browser's `PushSubscription.toJSON()`, and what it says it is.
    endpoint: str = ""
    keys: PushKeys = Field(default_factory=PushKeys)
    label: str = ""


# A body passed whole to the `Api`, which reads it field by field.
Fields = dict[str, Any]


# -- the API's reads -----------------------------------------------------------


@router.get("/api/me", response_model=answers.Me)
def me(request: Request) -> Response:
    who = _who(request)
    return answer(
        {
            "email": who.email if who else "",
            "name": who.name if who else "",
            "role": who.role if who else accounts.ADMIN,
            "owner": who.owner if who else True,
            "shared": accounts.shared(),
        }
    )


@router.get("/api/accounts", response_model=answers.Accounts)
def account_list(request: Request) -> Response:
    """The console's own sign-in first, then every account, and the links not yet taken."""
    entry = request.app.state.console.entry
    first = [accounts.owner(entry.email)] if entry else []
    return answer(
        {
            "accounts": [account.as_dict() for account in [*first, *accounts.listed()]],
            "invitations": accounts.invitations(),
        }
    )


@router.get("/api/tickets/{ticket_id:ticket}/audit", response_model=answers.Audit)
def ticket_audit(ticket_id: str) -> Response:
    return answer({"entries": accounts.journal(ticket_id)})


@router.get("/api/state", response_model=answers.RunnerState)
def state(request: Request) -> Response:
    return answer(_api(request).state(local=not request.state.asking.outside()))


@router.get("/api/desktop", response_model=answers.Desktop)
def desktop(request: Request) -> Response:
    return answer(_api(request).desktop())


@router.get("/api/runner", response_model=answers.Halt)
def runner_pause(request: Request) -> Response:
    return answer(_api(request).runner_pause())


@router.post("/api/runner/pause", response_model=answers.Halt)
def pause_runner(request: Request, payload: Halting = Body(default_factory=Halting)) -> Response:
    who = _who(request)
    by = who.name if who else "console"
    return answer(_api(request).pause_runner(payload.mode, payload.until, by))


@router.post("/api/runner/resume", response_model=answers.Halt)
def resume_runner(request: Request) -> Response:
    return answer(_api(request).resume_runner())


@router.get("/api/board", response_model=answers.Board)
def board(request: Request, closed: str = "") -> Response:
    # The board the console holds, read again behind the answer when it is
    # older than the watcher's period; done and cancelled cut to their latest
    # tickets unless `closed=all`. See `Tickets.served_board`.
    return answer(_api(request).served_board(every=closed == "all"))


@router.get("/api/notifications", response_model=answers.Bell)
def recent_notifications() -> Response:
    return answer(notifications.recent())


@router.get("/api/projects", response_model=answers.Projects)
def projects(request: Request) -> Response:
    return answer(_api(request).all_projects())


@router.get("/api/projects/check", response_model=answers.ProjectCheck)
def projects_check(request: Request, repository: str = "", path: str = "") -> Response:
    return answer(_api(request).check_project(repository, path))


@router.get("/api/projects/{project_id:page}", response_model=answers.ProjectDetail)
def project(request: Request, project_id: str) -> Response:
    return answer(_api(request).project(project_id))


@router.get("/api/projects/{project_id:page}/brief", response_model=answers.ProjectBrief)
def project_brief(request: Request, project_id: str) -> Response:
    return answer(_api(request).project_brief(project_id))


@router.get("/api/projects/{project_id:page}/settings", response_model=answers.ProjectSettings)
def project_settings(request: Request, project_id: str) -> Response:
    return answer(_api(request).project_settings(project_id))


@router.get("/api/projects/{project_id:page}/notes", response_model=answers.ProjectNotes)
def project_notes(request: Request, project_id: str) -> Response:
    return answer(_api(request).project_notes(project_id))


@router.get("/api/projects/{project_id:page}/image/{slot:slot}", response_class=Response)
def project_image(request: Request, project_id: str, slot: str) -> Response:
    data, kind = _api(request).picture(project_id, slot)
    return Response(
        data,
        media_type=kind,
        headers={
            "Content-Security-Policy": PICTURE_POLICY,
            "Cache-Control": "private, max-age=86400",
        },
    )


@router.get("/api/files/{file_id:page}", response_class=Response)
def file(request: Request, file_id: str) -> Response:
    # A file a page names is served from here, or is not there at all.
    if (kept := page_files.find(file_id)) is not None:
        media, inline = page_files.served_as(kept)
        return Response(
            kept.read_bytes(),
            media_type=media,
            headers={
                "Content-Disposition": f'{"inline" if inline else "attachment"}; filename="{kept.name}"',
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'none'; sandbox",
            },
        )
    raise LookupError(f"no such file: {file_id}")


@router.get("/api/context", response_model=answers.Context)
def context(request: Request) -> Response:
    return answer(_api(request).context())


@router.get("/api/schedules", response_model=answers.Schedules)
def schedules(request: Request) -> Response:
    return answer(_api(request).schedules())


@router.get("/api/schedules/{schedule_id:page}/activity", response_model=answers.ScheduleActivity)
def schedule_activity(request: Request, schedule_id: str) -> Response:
    return answer(_api(request).schedule_activity(schedule_id))


@router.get("/api/schedules/{schedule_id:page}", response_model=answers.ScheduleDetail)
def schedule(request: Request, schedule_id: str) -> Response:
    return answer(_api(request).schedule(schedule_id))


@router.get("/api/goals", response_model=answers.Goals)
def goals(request: Request) -> Response:
    return answer(_api(request).goals())


@router.post("/api/goals", response_model=answers.GoalCreated)
def create_goal(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).create_goal(str(payload.get("name", "")), payload))


@router.post("/api/goals/{goal_id:page}/delete", response_model=answers.GoalNamed)
def delete_goal(request: Request, goal_id: str) -> Response:
    return answer(_api(request).delete_goal(goal_id))


@router.post("/api/goals/{goal_id:page}", response_model=answers.GoalSaved)
def save_goal(
    request: Request, goal_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).save_goal(goal_id, payload))


@router.get("/api/workflows", response_model=answers.Workflows)
def workflows(request: Request) -> Response:
    return answer(_api(request).workflows())


def _workflow_answer(made: Callable[[], Any]) -> Response:
    """What a workflow route answers: 404 for what is not there, 400 for what cannot be done."""
    try:
        return answer(made())
    except LookupError as error:
        return fail(404, str(error))
    except ValueError as error:
        return fail(400, str(error))


@router.post("/api/workflows", response_model=answers.WorkflowDetail)
def create_workflow(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return _workflow_answer(lambda: _api(request).save_workflow("", payload))


@router.get("/api/workflows/{workflow_id:page}", response_model=answers.WorkflowDetail)
def workflow(request: Request, workflow_id: str) -> Response:
    return _workflow_answer(lambda: _api(request).workflow(workflow_id))


@router.post("/api/workflows/{workflow_id:page}", response_model=answers.WorkflowDetail)
def save_workflow(
    request: Request, workflow_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return _workflow_answer(lambda: _api(request).save_workflow(workflow_id, payload))


@router.post("/api/workflows/{workflow_id:page}/delete", response_model=answers.WorkflowNamed)
def delete_workflow(request: Request, workflow_id: str) -> Response:
    return _workflow_answer(lambda: _api(request).delete_workflow(workflow_id))


@router.post("/api/workflows/{workflow_id:page}/launch", response_model=answers.WorkflowLaunched)
def launch_workflow(request: Request, workflow_id: str) -> Response:
    return _workflow_answer(lambda: _api(request).launch_workflow(workflow_id))


@router.get("/api/workflow-runs/{run_id:page}", response_model=answers.WorkflowRun)
def workflow_run(request: Request, run_id: str) -> Response:
    return _workflow_answer(lambda: _api(request).workflow_run(run_id))


@router.post("/api/workflow-runs/{run_id:page}/stop", response_model=answers.WorkflowRun)
def stop_workflow_run(request: Request, run_id: str) -> Response:
    return _workflow_answer(lambda: _api(request).stop_workflow_run(run_id))


@router.get("/api/ideas", response_model=answers.Ideas)
def ideas(request: Request, project: str = "") -> Response:
    # No `project` is the workspace's ideas, the dashboard's.
    return answer(_api(request).proposed_ideas(project))


@router.get("/api/ideas/all", response_model=answers.IdeaList)
def ideas_all(request: Request, project: str = "", scope: str = "") -> Response:
    # `scope=all` is every project's ideas and the workspace's together.
    return answer(_api(request).every_idea(None if scope == "all" else project))


@router.get("/api/ideas/schedule", response_model=answers.IdeasPlan)
def ideas_schedule(request: Request) -> Response:
    return answer(_api(request).planned.describe())


@router.get("/api/ideas/unscored", response_model=answers.Unscored)
def ideas_unscored(request: Request, project: str = "", scope: str = "") -> Response:
    # What scoring the ideas with none would take: said before it is started.
    return answer(_api(request).unscored_ideas(None if scope == "all" else project))


@router.get("/api/activity", response_model=answers.Activity)
def activity_journal(
    project: str = "",
    type: str = "",
    since: str = "",
    until: str = "",
    page: int = 1,
    per_page: int = activity.PAGE,
) -> Response:
    """The journal of activities, newest first: `type` is a comma-separated list of kinds."""
    return answer(
        activity.events(
            project=project,
            types=[kind.strip() for kind in type.split(",")],
            since=since,
            until=until,
            page=page,
            per_page=per_page,
        )
    )


@router.get("/api/history", response_model=answers.History)
def history(request: Request) -> Response:
    return answer(_api(request).history())


@router.get("/api/disk", response_model=answers.Disk)
def disk(request: Request) -> Response:
    return answer(_api(request).disk())


@router.get("/api/health", response_model=answers.HealthReport)
def health(request: Request, fresh: bool = False) -> Response:
    # Held a few minutes, unless "Recheck" asks afresh: see `upkeep.HEALTH_TTL`.
    return answer(_api(request).health(fresh=fresh))


@router.get("/api/statistics", response_model=answers.Statistics)
def statistics(
    request: Request, start: str = Query("", alias="from"), to: str = "", project: str = ""
) -> Response:
    try:
        # No `project`, or a blank one, is the whole board.
        figures = _api(request).statistics(start, to, project or None)
    except ValueError as error:
        # A period that makes no sense, said as the page's mistake.
        return fail(400, str(error))
    return answer(figures)


@router.get("/api/spending.csv", response_class=Response)
def spending(
    request: Request,
    start: str = Query("", alias="from"),
    to: str = "",
    month: str = "",
    project: str = "",
) -> Response:
    """Every session of a project over a period, for the invoice: see `spending.py`."""
    try:
        text = _api(request).spending_csv(start, to, month, project or None)
    except ValueError as error:
        return fail(400, str(error))
    # The byte-order mark is what makes a spreadsheet read the accents as UTF-8.
    name = f"spending-{month or 'period'}.csv"
    return Response(
        ("\ufeff" + vault.masked(text)).encode(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.get("/api/chat", response_model=answers.Chat)
def chat(request: Request) -> Response:
    """The conversation spoken in last — where a browser that follows none starts."""
    talk = _api(request).chat.latest()
    return answer({"messages": talk.history(), **talk.state()})


@router.get("/api/chat/sessions", response_model=answers.ChatSessions)
def chat_sessions(request: Request, q: str = "") -> Response:
    return answer({"sessions": _api(request).chat.sessions(q)})


@router.get("/api/chat/models", response_model=answers.ChatModels)
def chat_models(request: Request, id: str = "") -> Response:  # noqa: A002
    talk = _api(request).chat
    return answer(talk.models(talk.get(id, blank=True).model if id else ""))


@router.get("/api/chat/{identifier:attachment}", response_model=answers.Chat)
def conversation(request: Request, identifier: str) -> Response:
    """One conversation: what was said in it, and where it stands. Blank when nothing was."""
    talk = _api(request).chat.get(identifier, blank=True)
    return answer({"messages": talk.history(), **talk.state()})


@router.get("/api/chat/{identifier:attachment}/agui", response_model=answers.ChatThread)
def chat_thread(request: Request, identifier: str) -> Response:
    """A conversation as `useChat` hydrates it, from Ponos's own storage."""
    return answer(_api(request).chat.get(identifier, blank=True).thread())


@router.get("/api/settings", response_model=answers.Settings)
def settings(request: Request) -> Response:
    return answer(_api(request).settings())


@router.get("/api/mcp", response_model=answers.McpOverview)
def mcp(request: Request) -> Response:
    asking = request.state.asking
    return answer(mcp_setup.overview(asking.loopback(), _api(request).config.web.url))


@router.get("/api/triggers", response_model=answers.Triggers)
def all_triggers(request: Request) -> Response:
    return answer(_api(request).all_triggers())


@router.get("/api/mcp/servers", response_model=answers.McpServers)
def mcp_servers() -> Response:
    return answer(mcp_setup.servers())


@router.get("/api/settings/folder", response_model=answers.Folder)
def settings_folder(request: Request, path: str = "") -> Response:
    try:
        return answer(_api(request).folder(path))
    except ValueError as error:
        return fail(400, str(error))


@router.get("/api/setup/summary", response_model=answers.SetupSummary)
def setup_summary(request: Request) -> Response:
    return answer(setup.summary(_api(request)))


@router.get("/api/setup/claude", response_model=answers.ClaudeLogin)
def setup_claude() -> Response:
    return answer(setup.claude_login())


@router.get("/api/setup/github", response_model=answers.SetupGithub)
def setup_github() -> Response:
    return answer(setup.github())


@router.get("/api/setup/projects", response_model=answers.ProjectChoices)
def setup_projects(request: Request) -> Response:
    return answer(setup.project_choices(_api(request)))


@router.get("/api/setup/demo", response_model=answers.Demo)
def setup_demo(request: Request, id: str = "") -> Response:  # noqa: A002
    return answer(setup.demo_state(_api(request), id))


@router.get("/api/setup/doctor", response_model=answers.Doctor)
def setup_doctor() -> Response:
    return answer(setup.doctor())


@router.get("/api/github", response_model=answers.Github)
def github_status() -> Response:
    return answer(github.status())


@router.get("/api/estimate", response_model=answers.Estimated)
def estimate(
    request: Request, project: str = "", type: str = "", subtype: str = "", model: str = ""
) -> Response:
    return answer(_api(request).estimate(project, type, subtype, model))


@router.get("/api/tickets/{ticket_id:ticket}", response_model=answers.TicketDetail)
def ticket(request: Request, ticket_id: str) -> Response:
    return answer(_api(request).ticket(ticket_id))


@router.get("/api/tickets/{ticket_id:ticket}/previews/{name:log}", response_class=Response)
def ticket_preview(ticket_id: str, name: str) -> Response:
    data = preview.read(ticket_id, name)
    if data is None:
        return fail(404, "no such capture")
    return Response(
        data,
        media_type="image/png",
        headers={
            "Content-Security-Policy": PICTURE_POLICY,
            "Cache-Control": "private, max-age=3600",
        },
    )


@router.get("/api/tickets/{ticket_id:ticket}/talk", response_model=answers.Talk)
def ticket_talk(request: Request, ticket_id: str) -> Response:
    return answer(_api(request).talk(ticket_id))


@router.get("/api/tickets/{ticket_id:ticket}/decision", response_model=answers.Decision)
def ticket_decision(request: Request, ticket_id: str) -> Response:
    try:
        return answer(_api(request).decision(ticket_id))
    except ValueError as error:
        return fail(409, str(error))


@router.get("/api/tickets/{ticket_id:ticket}/runs", response_model=answers.Runs)
def ticket_runs(request: Request, ticket_id: str) -> Response:
    return answer(_api(request).runs(ticket_id))


@router.get("/api/tickets/{ticket_id:ticket}/transitions", response_model=answers.Transitions)
def ticket_transitions(request: Request, ticket_id: str) -> Response:
    return answer(_api(request).transitions(ticket_id))


@router.get("/api/runs/{run:int}/steps", response_model=answers.RunSteps)
def run_steps(
    request: Request, run: int, before: str = "", after: str = "", limit: str = ""
) -> Response:
    try:
        pages = {
            name: int(value or 0)
            for name, value in (("before", before), ("after", after), ("limit", limit))
        }
    except ValueError:
        return fail(400, "before, after and limit are numbers")
    return answer(
        _api(request).run_steps(
            run,
            before=pages["before"],
            after=pages["after"],
            limit=pages["limit"] or journal.PAGE,
        )
    )


@router.post("/api/runs/{run:int}/fork", response_model=answers.Forked)
def fork_run(
    request: Request, run: int, payload: Branch = Body(default_factory=Branch)
) -> Response:
    """« Start again from here »: a new session of the run's ticket, from one of its steps."""
    try:
        forked = _api(request).fork(run, payload.position, payload.text)
    except LookupError as error:
        return fail(404, str(error))
    except ValueError as error:
        return fail(409, str(error))
    _done(request, forked["ticket"], "forked", f"#{run} @ {payload.position}")
    return answer(forked)


@router.get("/api/logs", response_model=answers.Logs)
def logs(request: Request, ticket: str = "") -> Response:
    return answer(_api(request).logs(ticket))


@router.get("/api/service-log", response_model=answers.ServiceLog)
def service_log(request: Request, lines: str = "500") -> Response:
    return answer(_api(request).service_log(int(lines) if lines.isdigit() else 500))


@router.get("/api/logs/{name:log}", response_model=answers.LogSteps)
def log(request: Request, name: str) -> Response:
    return answer(_api(request).log(name))


# -- the API's writes ----------------------------------------------------------


@router.post("/api/projects/{project_id:page}/image/{slot:slot}", response_model=answers.Pictures)
async def set_project_image(request: Request, project_id: str, slot: str) -> Response:
    """A picture chosen — an address, an emoji, none — or sent whole, as the body.

    Both at one address: what the body is says which. A file is the body as it
    is, its type in `Content-Type` and its name in `X-Filename`.
    """
    api = _api(request)
    if not (request.headers.get("content-type") or "").startswith("image/"):
        try:
            payload = Picture.model_validate(json.loads(await _small(request) or b"{}"))
        except ValueError as error:
            return fail(400, str(error))
        chosen = store.Picture(url=payload.url.strip(), emoji=payload.emoji.strip())
        if chosen.removed and not payload.remove:
            return fail(400, "say which picture: a url, an emoji, or remove")
        try:
            said = await run_in_threadpool(api.set_picture, project_id, slot, chosen)
        except Exception as error:  # noqa: BLE001
            return failure(error, request)
        return answer(said)
    try:
        length = int(request.headers.get("content-length") or 0)
    except ValueError:
        length = -1
    if length <= 0 or length > MAX_PICTURE:
        return fail(413, f"a picture is sent whole, and under {MAX_PICTURE // (1024 * 1024)} MB")
    data = await request.body()
    kind = (request.headers.get("content-type") or "").split(";")[0].strip()
    name = re.sub(r"[^\w.\-]+", "-", unquote(request.headers.get("x-filename") or ""))[:80]
    picture = store.Picture(data=data, type=kind, name=name)
    try:
        said = await run_in_threadpool(api.set_picture, project_id, slot, picture)
    except ValueError as error:
        return fail(400, str(error))
    except store.StoreError as error:
        return fail(502, f"the board: {_first_line(error)}")
    except Exception as error:  # noqa: BLE001
        return _crashed(error, request)
    return answer(said)


async def _small(request: Request) -> bytes:
    """The body, refused past what a message may be."""
    try:
        length = int(request.headers.get("content-length") or 0)
    except ValueError:
        length = 0
    if length > MAX_BODY:
        raise ValueError(TOO_LARGE)
    return await request.body()


@router.post("/api/setup/done", response_model=answers.Ok)
def setup_done() -> Response:
    return answer(setup.finish())


@router.post("/api/setup/provider", response_model=answers.ProviderChecked)
def setup_provider(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(setup.save_provider(_api(request), payload))


@router.post("/api/setup/demo", response_model=answers.TicketCreated)
def setup_start_demo(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(setup.demo(_api(request), payload))


@router.post("/api/setup/channels", response_model=answers.ChannelsProvisioned)
def setup_channels(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(setup.save_channels(_api(request), payload))


@router.post("/api/github/connect", response_model=answers.GithubManifest)
def github_connect(
    request: Request, payload: Organisation = Body(default_factory=Organisation)
) -> Response:
    base = request.state.asking.base()
    return answer(github.connect(base, payload.organisation, payload.origin))


@router.post("/api/github/token", response_model=answers.GithubTokenSaved)
def github_token(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(github.save_token(_api(request), payload))


@router.post("/api/github/token/forget", response_model=answers.GithubTokenForgotten)
def github_token_forget(request: Request) -> Response:
    return answer(github.forget_token(_api(request)))


@router.post("/api/github/disconnect", response_model=answers.GithubDisconnected)
def github_disconnect(payload: Slug = Body(default_factory=Slug)) -> Response:
    return answer(github.disconnect(payload.slug))


# -- Ponos's own vault -------------------------------------------------------------
#
# An admin's, reads included (`app.ADMIN_READS`): a member who cannot change a
# key has no business listing them either. Write-only: a value goes in and is
# never said again — not in an answer, not in a refusal (`refusal` quotes no
# input), not in a log (no route logs a body, uvicorn's access log is off, and
# a failure's trace goes through `vault.mask` like every line of `ponos.log`).
# Each write asks, on top of what the guard asks of every write, that this
# browser unlocked the vault with the console's password (`/api/vault/unlock`)
# and has used it since less than `sessions.UNLOCKED_FOR` ago: the proof is
# kept here, never in the page, and every write carries it further.

# Writes to the vault, per address: a person makes a few, a script that tries
# names makes many.
VAULT_WRITES = attempts_module.Quota(30, 60)


class VaultWrite(BaseModel):
    """What a write to the vault carries: `SecretStr` for what must never be printed."""

    model_config = ConfigDict(extra="ignore", coerce_numbers_to_str=True, hide_input_in_errors=True)

    value: SecretStr | None = None
    user: SecretStr | None = None
    password: SecretStr | None = None
    confirm: SecretStr = SecretStr("")
    """The console's password, again — or its token, on a console opened with it alone.

    The page never sends it: it unlocks the vault once (`/api/vault/unlock`).
    A script may, and the write unlocks the vault on the way.
    """

    def values(self) -> dict[str, str]:
        given = {"value": self.value, "user": self.user, "password": self.password}
        values = {field: held.get_secret_value() for field, held in given.items() if held}
        # Masked from now on, wherever this process writes — a failure's trace included.
        for value in values.values():
            vault.remember(value.strip())
        return values


class VaultNew(VaultWrite):
    name: str = ""
    kind: str = vault_store.TOKEN
    # Left out, every project (`["*"]`, those added later too); given, as given — `[]` is none.
    projects: list[str] | None = None
    description: str = ""
    expires: str = ""
    url: str = ""


class VaultChange(VaultWrite):
    projects: list[str] | None = None
    description: str | None = None
    expires: str | None = None
    url: str | None = None


class VaultRevoke(BaseModel):
    model_config = ConfigDict(extra="ignore", hide_input_in_errors=True)

    confirm: SecretStr = SecretStr("")


class VaultUnlock(BaseModel):
    model_config = ConfigDict(extra="ignore", hide_input_in_errors=True)

    password: SecretStr = SecretStr("")
    """The console's password — or its token, on a console opened with it alone."""


def _vault_refused(error: vault_store.Refused) -> Response:
    said = str(error)
    return answer(
        {"error": said, "violations": [{"propertyPath": error.field, "message": said}]}, 400
    )


def _password_is(request: Request, typed: str) -> bool:
    """`typed` is the password of whoever sent this — the token, for the token."""
    console = request.app.state.console
    who = _who(request)
    if who is None:
        return hmac.compare_digest(typed.encode(), str(console.secret).encode())
    if who.owner:
        entry = console.entry
        return entry is not None and bool(entry.opens(entry.email, typed))
    return accounts.signing_in(who.email, typed) is not None


def _unproven(request: Request, typed: str) -> Response | None:
    """Why this write to the vault is refused before it is read — or None, and it goes on."""
    asking = request.state.asking
    console = request.app.state.console
    if not asking.same_origin():
        return fail(403, "this request did not come from the console")
    knocker = asking.knocker()
    if wait := VAULT_WRITES.take(knocker):
        return _waited(wait)
    held = asking.presented()
    if not typed:
        if held and sessions.proven(held):
            # Used: open a quarter of an hour more from now.
            sessions.prove(held)
            return None
        return answer(
            {
                "error": "the vault is locked: unlock it with the console's password",
                "locked": True,
                "reauthenticate": True,
                "violations": [{"propertyPath": "confirm", "message": "the password, again"}],
            },
            403,
        )
    if wait := console.attempts.admit(knocker):
        return _waited(wait)
    if not _password_is(request, typed):
        return answer(
            {
                "error": "wrong password",
                "reauthenticate": True,
                "violations": [{"propertyPath": "confirm", "message": "wrong password"}],
            },
            403,
        )
    console.attempts.forgive(knocker)
    if held:
        sessions.prove(held)
    return None


def _waited(wait: float) -> Response:
    seconds = max(1, int(wait + 0.999))
    refused = fail(429, f"too many attempts — try again in {seconds} s")
    refused.headers["Retry-After"] = str(seconds)
    return refused


def _by(request: Request) -> str:
    who = _who(request)
    return who.name if who else "token"


def _unlocked(request: Request) -> dict[str, Any]:
    """Whether this browser's vault is open now, and how long it stays so unused."""
    held = request.state.asking.presented()
    return {
        "proven": bool(held) and sessions.proven(held),
        "relocks_after": sessions.UNLOCKED_FOR,
    }


@router.get("/api/vault", response_model=answers.Vault)
def vault_entries(request: Request) -> Response:
    names = sorted(
        {str(project["name"]) for project in _api(request).projects().values()}, key=str.casefold
    )
    return answer(
        {
            "entries": vault_store.listing(),
            "key": vault_store.whereabouts(),
            "projects": names,
            "reserved": sorted(vault_store.reserved()),
            **_unlocked(request),
        }
    )


@router.post("/api/vault/unlock", response_model=answers.VaultLock)
def vault_unlock(
    request: Request, payload: VaultUnlock = Body(default_factory=VaultUnlock)
) -> Response:
    """The password typed once, and the vault open for this browser — see `_unproven`."""
    typed = payload.password.get_secret_value()
    if not typed:
        return answer(
            {
                "error": "type the console's password to unlock the vault",
                "violations": [{"propertyPath": "password", "message": "the password"}],
            },
            400,
        )
    refused = _unproven(request, typed)
    if refused is not None:
        return refused
    return answer(_unlocked(request))


@router.post("/api/vault/lock", response_model=answers.VaultLock)
def vault_lock(request: Request) -> Response:
    """The vault closed now, for this browser: the next write asks for the password."""
    held = request.state.asking.presented()
    if held:
        sessions.forget(held)
    return answer(_unlocked(request))


@router.get("/api/vault/{entry_id}/history", response_model=answers.VaultHistory)
def vault_history(entry_id: str) -> Response:
    try:
        return answer({"entries": vault_store.history(entry_id)})
    except LookupError as error:
        return fail(404, str(error))


@router.post("/api/vault", response_model=answers.VaultEntry)
def vault_create(request: Request, payload: VaultNew = Body(default_factory=VaultNew)) -> Response:
    refused = _unproven(request, payload.confirm.get_secret_value())
    if refused is not None:
        return refused
    try:
        made = vault_store.create(
            payload.name,
            payload.kind,
            payload.values(),
            [vault_store.EVERY] if payload.projects is None else payload.projects,
            description=payload.description,
            expires=payload.expires,
            by=_by(request),
            url=payload.url,
        )
    except vault_store.Refused as error:
        return _vault_refused(error)
    return answer(made)


@router.put("/api/vault/{entry_id}", response_model=answers.VaultEntry)
def vault_change(
    request: Request, entry_id: str, payload: VaultChange = Body(default_factory=VaultChange)
) -> Response:
    refused = _unproven(request, payload.confirm.get_secret_value())
    if refused is not None:
        return refused
    try:
        return answer(
            vault_store.change(
                entry_id,
                values=payload.values() or None,
                projects=payload.projects,
                description=payload.description,
                expires=payload.expires,
                by=_by(request),
                url=payload.url,
            )
        )
    except vault_store.Refused as error:
        return _vault_refused(error)
    except LookupError as error:
        return fail(404, str(error))


@router.delete("/api/vault/{entry_id}", response_model=answers.VaultEntry)
def vault_revoke(
    request: Request, entry_id: str, payload: VaultRevoke = Body(default_factory=VaultRevoke)
) -> Response:
    refused = _unproven(request, payload.confirm.get_secret_value())
    if refused is not None:
        return refused
    try:
        return answer(vault_store.revoke(entry_id, by=_by(request)))
    except LookupError as error:
        return fail(404, str(error))


# -- Ponos's browser ---------------------------------------------------------------


class BrowserReset(BaseModel):
    model_config = ConfigDict(extra="ignore")

    project: str = ""


class BrowserOpen(BaseModel):
    model_config = ConfigDict(extra="ignore")

    project: str = ""
    url: str = ""


class BrowserAction(BaseModel):
    model_config = ConfigDict(extra="ignore")

    action: str = ""
    x: float = 0
    y: float = 0
    text: str = ""
    key: str = ""
    url: str = ""


def _browser(request: Request) -> dict[str, Any]:
    """What the Browser page shows: its profiles by project, and the browsers running."""
    names = {
        browser.slug(str(project["name"])): str(project["name"])
        for project in _api(request).projects().values()
    }
    return {
        "missing": browser.missing(),
        "install": browser.install_commands(),
        "profiles": [
            {**profile, "project": names.get(profile["slug"], "")} for profile in browser.profiles()
        ],
        "live": [
            {
                "id": item["id"],
                "project": str(item.get("project", "")),
                "ticket": str(item.get("ticket", "")),
                "url": str(item.get("url", "")),
                "title": str(item.get("title", "")),
                "at": str(item.get("at", "")),
                "person": bool(item.get("person")),
                "waiting": str(item.get("waiting", "")),
            }
            for item in browser.live()
        ],
    }


@router.get("/api/browser", response_model=answers.Browser)
def browser_state(request: Request) -> Response:
    return answer(_browser(request))


@router.post("/api/browser/reset", response_model=answers.Browser)
def browser_reset(
    request: Request, payload: BrowserReset = Body(default_factory=BrowserReset)
) -> Response:
    if not payload.project.strip():
        return fail(400, "say which project's profile to reset")
    browser.reset(payload.project)
    return answer(_browser(request))


@router.post("/api/browser/live", response_model=answers.BrowserOpened)
def browser_open(
    request: Request, payload: BrowserOpen = Body(default_factory=BrowserOpen)
) -> Response:
    if not payload.project.strip():
        return fail(400, "say which project's profile to open")
    try:
        opened = browser.open_for_person(_api(request).config, payload.project, payload.url)
    except ValueError as error:
        return fail(400, str(error))
    except RuntimeError as error:
        return fail(409, str(error))
    return answer({"id": opened})


@router.get("/api/browser/live/{identifier}/screen", response_class=Response)
def browser_screen(identifier: str) -> Response:
    shown = browser.screen(identifier)
    if shown is None:
        return fail(404, "no such browser")
    try:
        data = shown.read_bytes()
    except OSError:
        return fail(404, "no such browser")
    return Response(data, media_type="image/png", headers={"Cache-Control": "no-store"})


@router.post("/api/browser/live/{identifier}", response_model=answers.Ok)
def browser_act(
    identifier: str, payload: BrowserAction = Body(default_factory=BrowserAction)
) -> Response:
    try:
        browser.send(identifier, payload.model_dump())
    except ValueError as error:
        return fail(400, str(error))
    except LookupError as error:
        return fail(404, str(error))
    return answer({"ok": True})


# -- the accounts ----------------------------------------------------------------


class Invite(Payload):
    role: str = accounts.MEMBER


class Role(Payload):
    role: str = ""


@router.post("/api/invitations", response_model=answers.Invited)
def invite(request: Request, payload: Invite = Body(default_factory=Invite)) -> Response:
    """Draw a link for one account of `role`: given here once, kept only as its digest."""
    who = _who(request)
    code, drawn = accounts.invite(payload.role, by=who.name if who else "")
    base = request.state.asking.base()
    return answer({"link": f"{base}/invite?code={code}", "invitation": drawn})


@router.post("/api/invitations/{number:int}/delete", response_model=answers.Ok)
def withdraw_invitation(number: int) -> Response:
    accounts.withdraw(number)
    return answer({"ok": True})


@router.post("/api/accounts/{number:int}/role", response_model=answers.Account)
def change_role(number: int, payload: Role = Body(default_factory=Role)) -> Response:
    return answer(accounts.set_role(number, payload.role).as_dict())


@router.post("/api/accounts/{number:int}/delete", response_model=answers.Account)
def delete_account(number: int) -> Response:
    """An account gone, and every browser signed into it with it — see `sessions.holder`."""
    return answer(accounts.remove(number).as_dict())


# -- the tickets -----------------------------------------------------------------


@router.post("/api/tickets", response_model=answers.TicketCreated)
def create_ticket(
    request: Request, payload: NewTicket = Body(default_factory=NewTicket)
) -> Response:
    created = _api(request).create_ticket(
        payload.title,
        payload.body,
        payload.project,
        payload.ready,
        payload.priority,
        payload.type,
        payload.model,
        payload.subtype,
        payload.on,
        payload.goal,
        payload.plan,
        payload.attempts,
        payload.validation,
        by_hand=True,
        scheduled=payload.scheduled,
        after=payload.after,
        effort=payload.effort,
    )
    _done(request, str(created.get("id", "")), "created", "ready" if payload.ready else "draft")
    return answer(created)


@router.post("/api/tickets/{ticket_id:ticket}/scheduled", response_model=answers.TicketScheduled)
def set_ticket_scheduled(
    request: Request, ticket_id: str, payload: Scheduled = Body(default_factory=Scheduled)
) -> Response:
    """Hold a ticket back until a moment, move it, or remove it (« Launch now ») with ""."""
    done = _api(request).set_scheduled(ticket_id, payload.scheduled)
    _done(request, ticket_id, "scheduled", done["scheduled"] or "now")
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/after", response_model=answers.TicketAfter)
def set_ticket_after(
    request: Request, ticket_id: str, payload: After = Body(default_factory=After)
) -> Response:
    """Say which tickets it waits for — all of them; a loop is refused, saying it."""
    done = _api(request).set_after(ticket_id, payload.after)
    _done(request, ticket_id, "after", ", ".join(done["named"]) or "none")
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/on", response_model=answers.TicketOn)
def set_ticket_on(
    request: Request, ticket_id: str, payload: On = Body(default_factory=On)
) -> Response:
    done = _api(request).set_on(ticket_id, payload.on)
    _done(request, ticket_id, "on", payload.on)
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/result", response_model=answers.TicketResult)
def set_ticket_result(
    request: Request, ticket_id: str, payload: Text = Body(default_factory=Text)
) -> Response:
    """A new version of the ticket's result, written by hand — see results.py."""
    who = _who(request)
    done = _api(request).set_result(ticket_id, payload.text, who.name if who else "")
    _done(request, ticket_id, "result")
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/revise", response_model=answers.Decided)
def revise_ticket(
    request: Request, ticket_id: str, payload: Text = Body(default_factory=Text)
) -> Response:
    """« Request a change »: the instruction on the ticket, and the ticket back to work."""
    revised = _api(request).revise(ticket_id, payload.text, who=_signed(request))
    _done(request, ticket_id, "revise")
    return answer(revised)


@router.post("/api/tickets/{ticket_id:ticket}/priority", response_model=answers.TicketPriority)
def set_ticket_priority(
    request: Request, ticket_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    done = _api(request).set_priority(ticket_id, payload.get("priority", ""))
    _done(request, ticket_id, "priority", str(payload.get("priority", "")))
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/model", response_model=answers.TicketModel)
def set_ticket_model(
    request: Request, ticket_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    """The model the ticket's next session runs on: empty is the runner's."""
    done = _api(request).set_model(ticket_id, str(payload.get("model", "")))
    _done(request, ticket_id, "model", done["model"])
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/effort", response_model=answers.TicketEffort)
def set_ticket_effort(
    request: Request, ticket_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    """The effort of the ticket's next session: empty is Claude Code's default."""
    done = _api(request).set_effort(ticket_id, str(payload.get("effort") or ""))
    _done(request, ticket_id, "effort", done["effort"])
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/validation", response_model=answers.TicketValidation)
def set_ticket_validation(
    request: Request, ticket_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    """The ticket's own Force validated: "inherit", "forced" or "free"."""
    done = _api(request).set_validation(ticket_id, str(payload.get("validation", "")))
    _done(request, ticket_id, "validation", str(done["validation"] or "inherit"))
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/goal", response_model=answers.TicketGoal)
def set_ticket_goal(
    request: Request, ticket_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    done = _api(request).set_ticket_goal(ticket_id, str(payload.get("goal", "")))
    _done(request, ticket_id, "goal", str(payload.get("goal", "")))
    return answer(done)


@router.post("/api/tickets/{ticket_id:ticket}/project", response_model=answers.TicketProject)
def set_ticket_project(
    request: Request, ticket_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    """Another project for a ticket — a name or an id — and, with `ready`, run it again."""
    project = str(payload.get("project", ""))
    done = _api(request).set_ticket_project(ticket_id, project, bool(payload.get("ready")))
    _done(request, ticket_id, "project", done["project_name"])
    return answer(done)


class Launch(Payload):
    force: bool = False


@router.post("/api/tickets/{ticket_id:ticket}/launch", response_model=answers.Launched)
def launch_ticket(
    request: Request, ticket_id: str, payload: Launch = Body(default_factory=Launch)
) -> Response:
    launched = _api(request).launch(ticket_id, payload.force)
    if launched["status"] == "started":
        _done(request, ticket_id, "launched", "forced" if payload.force else "")
    return answer(launched)


@router.post("/api/tickets/{ticket_id:ticket}/status", response_model=answers.Moved)
def set_ticket_status(
    request: Request, ticket_id: str, payload: Move = Body(default_factory=Move)
) -> Response:
    moved = _api(request).set_status(ticket_id, payload.column, payload.seen)
    _done(request, ticket_id, "moved", payload.column)
    return answer(moved)


@router.post("/api/tickets/{ticket_id:ticket}/talk", response_model=answers.Message)
def tell_ticket(
    request: Request, ticket_id: str, payload: Spoken = Body(default_factory=Spoken)
) -> Response:
    told = _api(request).tell(ticket_id, payload.text, who=_signed(request), mode=payload.mode)
    _done(request, ticket_id, "told")
    return answer(told)


@router.post("/api/tickets/{ticket_id:ticket}/decision", response_model=answers.Decided)
def decide_ticket(
    request: Request, ticket_id: str, payload: Chosen = Body(default_factory=Chosen)
) -> Response:
    decided = _api(request).decide(
        ticket_id,
        payload.key,
        number=payload.number or 0,
        text=payload.text,
        model=payload.model,
        titles=payload.titles or [],
        who=_signed(request),
    )
    _done(request, ticket_id, "decided", payload.key)
    return answer(decided)


@router.post("/api/command", response_model=answers.CommandAccepted)
def command(request: Request, payload: Line = Body(default_factory=Line)) -> Response:
    return answer(_api(request).commands.start(payload.line))


@router.post("/api/chat/new", response_model=answers.ChatState)
def new_chat(request: Request, payload: NewChat = Body(default_factory=NewChat)) -> Response:
    """A conversation nobody has spoken in, on the model of the one the page leaves."""
    return answer(_api(request).chat.create(payload.like).state())


@router.post("/api/chat/{identifier:attachment}", response_model=answers.ChatState)
def send_chat(
    request: Request, identifier: str, payload: Sent = Body(default_factory=Sent)
) -> Response:
    talk = _api(request).chat.get(identifier, blank=True)
    return answer(talk.send(payload.text, payload.attachments or []))


@router.post("/api/chat/{identifier:attachment}/agui", response_model=answers.ChatState)
def run_chat(
    request: Request,
    identifier: str,
    payload: RunAgentInput = Body(default_factory=RunAgentInput),
) -> Response:
    """The conversation's AG-UI door: a `RunAgentInput` in, the run's events out.

    The console's own page asks for JSON and reads the events where it reads
    everything else, on `/api/events` — one stream per tab, whatever it
    watches. Any other AG-UI client asks for `text/event-stream` and is
    answered the run itself, from `RUN_STARTED` to `RUN_FINISHED`: waiting
    behind the turn in flight first, if there is one.
    """
    talk = _api(request).chat.get(identifier, blank=True)
    given = payload.model_dump()
    if "text/event-stream" not in request.headers.get("accept", ""):
        return answer(talk.run(given))
    # Named here when the client did not: the stream follows its own run, and
    # not the next one that starts.
    run_id = given["runId"] = given.get("runId") or agui.new_id("run")
    channel = talk.listen()
    try:
        talk.run(given)
    except Exception:
        talk.unlisten(channel)
        raise

    def events() -> Iterator[bytes]:
        ours = False
        try:
            while True:
                try:
                    event = channel.get(timeout=15)
                except queue.Empty:
                    yield b": still here\n\n"
                    continue
                if event.get("type") == "RUN_STARTED":
                    ours = event.get("runId") == run_id
                if not ours:
                    continue
                said = json.dumps(event, ensure_ascii=False)
                yield f"data: {vault.mask(said)}\n\n".encode()
                if event.get("type") in ("RUN_FINISHED", "RUN_ERROR"):
                    return
        finally:
            talk.unlisten(channel)

    return StreamingResponse(
        events(),
        media_type="text/event-stream; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.post(
    "/api/chat/{identifier:attachment}/attachments/{file:attachment}/remove",
    response_model=answers.Detached,
)
def remove_chat_attachment(request: Request, identifier: str, file: str) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).detach(file))


@router.post(
    "/api/chat/{identifier:attachment}/attachments/{file:attachment}/keep",
    response_model=answers.LibraryKept,
)
def keep_chat_attachment(request: Request, identifier: str, file: str) -> Response:
    """Keep a file dropped in a conversation in the library, where it does not expire."""
    found = _api(request).chat.get(identifier, blank=True).attachment(file)
    return answer(_api(request).library_keep(found.path, found.name))


@router.post("/api/chat/{identifier:attachment}/queue/send", response_model=answers.ChatState)
def send_queue(request: Request, identifier: str) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).release())


@router.post("/api/chat/{identifier:attachment}/queue/discard", response_model=answers.ChatState)
def discard_queue(request: Request, identifier: str) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).discard())


@router.post(
    "/api/chat/{identifier:attachment}/queue/{waiting:attachment}/remove",
    response_model=answers.ChatState,
)
def remove_queued(request: Request, identifier: str, waiting: str) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).unqueue(waiting))


@router.post(
    "/api/chat/{identifier:attachment}/queue/{waiting:attachment}/edit",
    response_model=answers.ChatState,
)
def edit_queued(
    request: Request, identifier: str, waiting: str, payload: Sent = Body(default_factory=Sent)
) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).amend(waiting, payload.text))


@router.post("/api/chat/{identifier:attachment}/stop", response_model=answers.ChatState)
def stop_chat(request: Request, identifier: str) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).stop())


@router.post("/api/chat/{identifier:attachment}/read", response_model=answers.ChatState)
def read_chat(request: Request, identifier: str) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).read())


@router.post("/api/chat/speak/plan", response_model=answers.SpeechPlan)
def speak_plan(request: Request, payload: Say = Body(default_factory=Say)) -> Response:
    return answer(_api(request).chat.speech_plan(payload.text, payload.lang, payload.final))


@router.post("/api/chat/speak", response_class=Response)
def speak(request: Request, payload: Say = Body(default_factory=Say)) -> Response:
    """One sentence of a reply, spoken: a WAV, synthesised by Piper on this machine."""
    try:
        sound = _api(request).chat.speak(payload.text, payload.lang)
    except speech.Unavailable as error:
        return fail(503, str(error))
    except speech.SpeechError as error:
        return fail(502, str(error))
    except ValueError as error:
        return fail(400, str(error))
    return Response(sound, media_type="audio/wav", headers={"Cache-Control": "no-store"})


@router.post("/api/chat/{identifier:attachment}/model", response_model=answers.ChatState)
def choose_chat_model(
    request: Request, identifier: str, payload: Model = Body(default_factory=Model)
) -> Response:
    return answer(_api(request).chat.get(identifier, blank=True).choose(payload.model))


@router.post("/api/chat/{identifier:attachment}/rename", response_model=answers.ChatState)
def rename_chat_session(
    request: Request, identifier: str, payload: Title = Body(default_factory=Title)
) -> Response:
    return answer(_api(request).chat.rename(identifier, payload.title))


@router.post("/api/chat/{identifier:attachment}/project", response_model=answers.ChatState)
def link_chat_session(
    request: Request, identifier: str, payload: ProjectLink = Body(default_factory=ProjectLink)
) -> Response:
    return answer(_api(request).chat.link(identifier, payload.project))


@router.post("/api/chat/{identifier:attachment}/delete", response_model=answers.Deleted)
def delete_chat_session(request: Request, identifier: str) -> Response:
    return answer(_api(request).chat.delete(identifier))


@router.post("/api/projects", response_model=answers.Project)
def create_project(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    try:
        return answer(_api(request).create_project(payload))
    except creation.Refused as error:
        # Under the field it is about, as the form draws a refusal.
        said = str(error)
        violation = {"propertyPath": error.field, "message": said}
        return answer({"error": said, "violations": [violation]}, 400)


@router.post("/api/triggers", response_model=answers.TriggerCreated)
def create_trigger(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    try:
        created = _api(request).create_trigger(payload)
    except triggers_module.Refused as error:
        said = str(error)
        return answer(
            {"error": said, "violations": [{"propertyPath": error.field, "message": said}]}, 400
        )
    # The address, in the form the tool is given: the console's own, as the page reached it.
    return answer(created)


@router.post("/api/triggers/{hook_id}/revoke", response_model=answers.TriggerRevoked)
def revoke_trigger(request: Request, hook_id: str) -> Response:
    try:
        return answer(_api(request).revoke_trigger(hook_id))
    except LookupError:
        return fail(404, "no such trigger")


@router.post("/api/projects/{project_id:page}/delete", response_model=answers.ProjectDeleted)
def delete_project(
    request: Request, project_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).delete_project(project_id, payload))


@router.post("/api/projects/{project_id:page}/settings", response_model=answers.ProjectSettings)
def save_project_settings(
    request: Request, project_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).save_project_settings(project_id, payload))


@router.post("/api/projects/{project_id:page}/notes", response_model=answers.ProjectNotes)
def save_project_notes(
    request: Request, project_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).save_project_notes(project_id, payload))


@router.post("/api/projects/{project_id:page}", response_model=answers.ProjectDetail)
def save_project(
    request: Request, project_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).save_project(project_id, payload))


@router.post("/api/settings", response_model=answers.Saved)
def save_settings(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).save_settings(payload))


@router.post("/api/context", response_model=answers.ContextSaved)
def save_context(request: Request, payload: Text = Body(default_factory=Text)) -> Response:
    return answer(_api(request).save_context(payload.text))


# -- export and import — see transfer.py ------------------------------------------


class ExportAsked(Payload):
    categories: list[str] | None = None
    """The categories to export; none said is every one ticked by default."""


@router.post("/api/export", response_class=Response)
def export(request: Request, payload: ExportAsked = Body(default_factory=ExportAsked)) -> Response:
    name, blob, _ = transfer.export(payload.categories)
    return Response(
        blob,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


# -- what Ponos remembers ----------------------------------------------------------


@router.get("/api/memories", response_model=answers.Memories)
def memories(
    request: Request, scope: str = "", kind: str = "", status: str = "", search: str = ""
) -> Response:
    return answer(_api(request).memories(scope, kind, status, search))


@router.post("/api/memories", response_model=answers.Memories)
def memory_add(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).memory_add(payload))


@router.post("/api/memories/import", response_model=answers.MemoriesImported)
def memory_import(request: Request) -> Response:
    return answer(_api(request).memory_import())


@router.post("/api/memories/options", response_model=answers.Memories)
def memory_options(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).memory_auto_accept(payload.get("auto_accept") is True))


@router.put("/api/memories/{identifier}", response_model=answers.Memories)
def memory_change(
    request: Request, identifier: int, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).memory_change(identifier, payload))


@router.delete("/api/memories/{identifier}", response_model=answers.Memories)
def memory_delete(request: Request, identifier: int) -> Response:
    return answer(_api(request).memory_decide(identifier, "delete"))


@router.post("/api/memories/{identifier}/{action}", response_model=answers.Memories)
def memory_decide(request: Request, identifier: int, action: str) -> Response:
    return answer(_api(request).memory_decide(identifier, action))


# -- the library of reference files ------------------------------------------------


@router.get("/api/library", response_model=answers.Library)
def library_files(request: Request, project: str = "", tag: str = "", search: str = "") -> Response:
    return answer(_api(request).library(project, tag, search))


@router.put("/api/library/{identifier}", response_model=answers.Library)
def library_change(
    request: Request, identifier: int, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).library_change(identifier, payload))


@router.delete("/api/library/{identifier}", response_model=answers.Library)
def library_delete(request: Request, identifier: int) -> Response:
    return answer(_api(request).library_delete(identifier))


# -- the skills Ponos gives its sessions --------------------------------------------


@router.get("/api/skills", response_model=answers.Skills)
def skills_list(request: Request) -> Response:
    return answer(_api(request).skills())


@router.post("/api/skills", response_model=answers.SkillOpened)
def skill_add(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).skill_add(payload))


@router.post("/api/skills/import", response_model=answers.SkillOpened)
def skill_import(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).skill_import(payload))


@router.get("/api/skills/{identifier}", response_model=answers.SkillOpened)
def skill_open(request: Request, identifier: int) -> Response:
    return answer(_api(request).skill(identifier))


@router.put("/api/skills/{identifier}", response_model=answers.SkillOpened)
def skill_change(
    request: Request, identifier: int, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).skill_change(identifier, payload))


@router.delete("/api/skills/{identifier}", response_model=answers.Ok)
def skill_delete(request: Request, identifier: int) -> Response:
    _api(request).skill_delete(identifier)
    return answer({"ok": True})


@router.post("/api/skills/{identifier}/files", response_model=answers.SkillOpened)
def skill_attach(
    request: Request, identifier: int, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).skill_attach(identifier, payload))


@router.delete("/api/skills/{identifier}/file", response_model=answers.SkillOpened)
def skill_detach(request: Request, identifier: int, path: str) -> Response:
    return answer(_api(request).skill_detach(identifier, path))


@router.post("/api/schedules", response_model=answers.ScheduleNamed)
def create_schedule(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).create_schedule(str(payload.get("name", "")), payload))


@router.post("/api/schedules/{schedule_id:page}/launch", response_model=answers.ScheduleLaunched)
def launch_schedule(request: Request, schedule_id: str) -> Response:
    return answer(_api(request).launch_schedule(schedule_id))


@router.post("/api/schedules/{schedule_id:page}/delete", response_model=answers.ScheduleNamed)
def delete_schedule(request: Request, schedule_id: str) -> Response:
    return answer(_api(request).delete_schedule(schedule_id))


@router.post("/api/schedules/{schedule_id:page}", response_model=answers.ScheduleSaved)
def save_schedule(
    request: Request, schedule_id: str, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).save_schedule(schedule_id, payload))


@router.post("/api/ideas/generate", response_model=answers.Found)
def generate_ideas(
    request: Request, payload: ProjectLink = Body(default_factory=ProjectLink)
) -> Response:
    return answer(_api(request).generate_ideas(payload.project))


@router.post("/api/ideas/schedule", response_model=answers.IdeasPlan)
def save_ideas_schedule(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).planned.save(payload))


@router.post("/api/ideas", response_model=answers.Idea)
def create_idea(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    return answer(_api(request).create_idea(payload))


@router.post("/api/ideas/score", response_model=answers.Unscored)
def score_ideas(request: Request, payload: Scope = Body(default_factory=Scope)) -> Response:
    # No `project` at all is every scope's; "" the workspace's.
    return answer(_api(request).score_unscored_ideas(payload.project))


@router.post("/api/ideas/undo", response_model=answers.Undone)
def undo_idea(request: Request, payload: Scope = Body(default_factory=Scope)) -> Response:
    # A `project` (empty for the workspace's) takes back that scope's
    # last decision; none at all, the last decision of any.
    return answer(_api(request).undo_idea(payload.project))


@router.post("/api/ideas/{number:int}", response_model=answers.Idea)
def edit_idea(
    request: Request, number: int, payload: Fields = Body(default_factory=dict)
) -> Response:
    return answer(_api(request).edit_idea(number, payload))


@router.post("/api/ideas/{number:int}/keep", response_model=answers.Idea)
def keep_idea(request: Request, number: int) -> Response:
    return answer(_api(request).keep_idea(number))


@router.post("/api/ideas/{number:int}/discard", response_model=answers.Idea)
def discard_idea(request: Request, number: int) -> Response:
    return answer(_api(request).discard_idea(number))


@router.post("/api/ideas/{number:int}/ticket", response_model=answers.Idea)
def ticket_idea(request: Request, number: int) -> Response:
    return answer(_api(request).idea_ticket(number))


@router.post("/api/ideas/{number:int}/reopen", response_model=answers.Idea)
def reopen_idea(request: Request, number: int) -> Response:
    return answer(_api(request).reopen_idea(number))


@router.post("/api/extras/{extra}", response_model=answers.Ok)
def install_extra(extra: str) -> Response:
    """`ponos extras add`, from the console: install the extra and declare it (an admin's)."""
    version = update.installed_version()
    if version is None:
        return fail(409, "this Ponos was not installed by install.sh: it has no environment")
    problem = environment.add(version, extra)
    if problem:
        return fail(502, problem)
    # The console runs in the environment it has just installed into.
    importlib.invalidate_caches()
    return answer({"ok": True})


@router.post("/api/disk/clean", response_model=answers.Cleaned)
def clean_disk(request: Request) -> Response:
    return answer(_api(request).clean())


@router.post("/api/health/fix", response_model=answers.HealthFixed)
def fix_health(request: Request, payload: Fields = Body(default_factory=dict)) -> Response:
    if payload.get("action") == "vault_every_project":
        # A write to the vault like the page's: it is open for this browser, or nothing is done.
        refused = _unproven(request, "")
        if refused is not None:
            return refused
    return answer(_api(request).fix_health(payload, by=_by(request)))


@router.post("/api/mcp/test", response_model=answers.McpTest)
def test_mcp(request: Request, payload: Probe = Body(default_factory=Probe)) -> Response:
    # The address tried is one of the two the tab offers, never one the page typed.
    web = _api(request).config.web
    address = f"{web.url.rstrip('/')}/mcp" if web.url else ""
    if payload.target != "public":
        address = f"{request.state.asking.loopback()}/mcp"
    return answer(mcp_setup.probe(address))


@router.get("/api/push", response_model=answers.Push)
def push_state() -> Response:
    # The key is drawn here, the first time a browser asks for it.
    able = push.available()
    return answer(
        {"available": able, "key": push.public_key() if able else "", "devices": push.devices()}
    )


def _orca_state() -> Response:
    found = orca.details()
    return answer(
        {
            "state": found["state"],
            "service": found.get("service", ""),
            "startup": found.get("startup", ""),
            "leased": orca.leased() if found["state"] != orca.UNAVAILABLE else False,
        }
    )


@router.get("/api/orca", response_model=answers.Orca)
def orca_state() -> Response:
    return _orca_state()


@router.post("/api/orca", response_model=answers.Orca)
def orca_switch(payload: OrcaSwitch) -> Response:
    """The user's own switch for the screen reader: it wins over what a session gives back."""
    if failed := orca.choose(payload.on):
        raise HTTPException(409, failed)
    return _orca_state()


@router.post("/api/push/subscribe", response_model=answers.Push)
def push_subscribe(request: Request, payload: Subscribed) -> Response:
    who = _who(request)
    kept = push.subscribe(
        payload.endpoint,
        payload.keys.p256dh,
        payload.keys.auth,
        label=payload.label,
        who=who.email if who else "",
    )
    if not kept:
        raise HTTPException(400, "Not a push subscription")
    return push_state()


@router.post("/api/push/unsubscribe", response_model=answers.Push)
def push_unsubscribe(payload: Endpoint) -> Response:
    push.unsubscribe(payload.endpoint)
    return push_state()


@router.post("/api/push/test", response_model=answers.PushSent)
def push_test(request: Request, payload: Endpoint) -> Response:
    """One push to the browser that asked, in the words of a real one."""
    found = [item for item in push.subscriptions() if item.endpoint == payload.endpoint]
    if not found or not push.available():
        raise HTTPException(404, "This browser is not subscribed")
    config = _api(request).config
    said = voice.Voice(config.runner.language)
    status = push.send(
        found[0],
        {
            "title": said.say("push-test-title"),
            "body": said.say("push-test-body"),
            "tag": "ponos-test",
            "kind": "test",
            "url": "/",
        },
        subject=f"mailto:{config.web.email}" if config.web.email else push.SUBJECT,
    )
    return answer({"status": status})


@router.post("/api/notifications/read", response_model=answers.Bell)
def read_notifications(request: Request, payload: Read = Body(default_factory=Read)) -> Response:
    return answer(_api(request).read_notifications(payload.id))


@router.post("/api/refresh", response_model=answers.Ok)
def refresh(request: Request) -> Response:
    _api(request).resynchronise()
    return answer({"ok": True})
