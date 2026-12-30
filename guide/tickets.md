# A ticket's life

[The guide](README.md) · [Ponos](../README.md)

From the discussion on a ticket to *Done*: the statuses, the review, *Validated*, and the tickets that come back on their own.

## The public id: `PON-142`

A ticket's own id is thirty-two hexadecimal characters, which nobody says out loud. Each ticket
also has a public id: its project's prefix and a number that follows — `PON-142`, `BA-37`. The
tickets of « Sans projet » are `T-12`. It is shown right after the ticket's title everywhere the
console draws one (the page, the lists, the palette) and, on a card of the board, at the right of
its first line, whatever the length of the title. A click on it copies it.

- **Numbered per project.** The prefix already says the project, so a global counter would only
  give gaps (`BA-37`, then `BA-52`). The number is written when the ticket is created, in the
  transaction that writes it: two tickets created at once — console, CLI, a schedule, an `On`
  prompt, an import — never share one. Tickets that existed before were numbered once, project by
  project, in the order of their creation.
- **A ticket that changes project keeps its id.** The counter belongs to the prefix, so the
  project it joins never gives out a number that was already given — nor does a prefix that was
  changed and taken back.
- **The prefix is a setting of the project** (the « Ticket id prefix » card of its settings tab, and `prefix` in the API).
  Unless chosen — two to six capitals or digits, a letter first, not another project's — it is
  drawn from the name the first time a ticket needs it (`Ponos` → `PON`, `Brand Assets` → `BA`) and
  kept: renaming the project does not move it, and a new prefix only numbers the next tickets.
- **Accepted wherever a ticket is named**, whatever the case: `ponos show|move|comment|logs|schedule
  pon-142`, the console's API (`/api/tickets/pon-142`), the MCP, and the `On` prompts' `ponos move`.
  The full id and the last eight characters still work. The session's prompt and the assistant's
  tools carry it, so that they name the ticket by it rather than by its long id.
- The internal id does not change: it stays the key of the database, the branches, the worktrees
  and the working directories.

## A ticket's page: the mission, the result, and the journal

Every ticket has three parts, the same for every ticket — in the console, in the MCP, in
`ponos.db` (three columns of `tickets`, `mission`, `result` and `journal`):

```markdown
## Mission

Write a LinkedIn post about shipping small.

## Résultat

Three things shipping small taught me.

1. Small pull requests get read. …

## Ce qui a été fait

**Résultat** : ✅ post written

I compared three angles and kept the shortest; not checked: the length on mobile.

### Historique

- 2026-11-06 09:00 · 12 minutes · 1,50 $ · ✅ post written · [session](…)
```

- **Mission** is yours — or the agent's that created the ticket. Ponos never rewrites it,
  and it is the only part of the page a session is told, with the answers in the
  comments: a ticket sent back to *Ready* does not hand its next session the reports of
  the last ones, nor old answers to take for instructions.
- **Result** is what the ticket delivers, ready to use: the post as it will be published,
  the article, the email; the audit's report — findings, severity, evidence,
  recommendations; for an external action, what was really done, its proofs and what is
  left for a person to do; for a code ticket, what changed and why in plain words, then
  the files the branch touches and the link to its diff, the pull request, its CI and the
  before/after captures beside it. A ticket without a repository writes it to `ANSWER.md`;
  a code session writes it in its last message, between a line `<result>` and a line
  `</result>`. **Every result is a version**: kept in `ticket_results`, never overwritten —
  by a session, by a hand in the console, by a session asked for a change. A code session
  that hands back no result is not taken for finished all the same: « No result rendered »
  is added to what is left to check, and the page says so.
- **What was done** (« Ce qui a été fait ») is the journal, and it is Ponos's. It is
  rewritten at the end of every session, **replaced and never stacked**: the outcome in
  one sentence, the pull request, the session's own report — what changed, the choices to
  validate, what was checked and what was not, what remains —, then what is left to
  check. A session that did no work — out of credit, put back in the queue, cut by the
  network — keeps the last report and only adds its line.
- **The history**, at the bottom of the journal, is one line per session: date, duration,
  cost, result, and a link to the session in the console's live tab, where every step is
  (with `[web] url` set). It is read from the run journal of `ponos.db`.

**Opening a ticket in the console** shows the mission and the result in two tabs. *Mission*
is always there: the mission whole, under one title (a « Mission » heading the text opens
with is not drawn twice; the page keeps it). *Result* comes once the work is over — in
review, validated or done —, first, and it is what such a ticket opens on; it appears by
itself when the ticket goes into review under your eyes, without moving you off the tab you
read. Each has its address (`&tab=mission`, `&tab=result`); a link to the result of a
ticket not finished yet opens its mission. A code ticket whose session wrote no result
shows its pull request there instead — the link, its CI, the diff — and what the session
said it changed. The result is drawn as Markdown (headings, lists, tables, code, images) with what one does with a
deliverable:

- **Copy** — the text (without its Markdown marks, to paste into LinkedIn or an email) or
  the Markdown;
- **Download** — `.md`, and `.pdf` for a text or a report (the browser's print, « Save as
  PDF »);
- **Edit** — retouch it by hand; saved as a new version, and **Version n** lists them all,
  shows an earlier one in place, and makes it the result again;
- **Request a change** — an instruction written on the ticket, and the ticket back in
  *Ready*: its next session reads it with the result as it stands (every session of a
  ticket that has one is handed it, to start from), and what it hands back is a new
  version, the one before kept.

The discussion, *Decide* and **Activity** — the live session, and the journal Ponos writes at
the end of each — are the other tabs. Above them, on every one: where the ticket stands and
what it waits for, with its gestures; what it is and what it cost, each under its name; and
its pull request, once, with its checks. A card in review,
validated or done shows the first lines of its result, and so do the notifications of
its end (Telegram, Slack, the phone's push). `ponos show <ticket>` prints the three parts,
`ponos show <ticket> --result` the result alone; the MCP's `get_task` answers `mission`,
`result` and `journal` apart.

**Tickets from before.** The migration that brought the result (it copies `ponos.db`
beside itself first, `ponos.db.v<n>.bak`) cut every « What was done » once: on a ticket
that ended ✅, what the session handed over — `ANSWER.md`, or its report — became the
first version of the result, and the runner's lines and the history stayed the journal.
Anything it could not tell apart stayed journal, whole.

The questions of a blocked ticket stay in the comments: that is where they are answered.
The headings are written in the language of `runner.language` and recognised in either,
at any level of heading. A ticket created by the console, the MCP connector, an agent, a
channel, an incoming trigger, a schedule or the *Repair main* ticket starts with both
headings; one written without them is all mission until its first session ends.

The open tickets of a board written before this format — *Ready*, *Blocked*, *In review*
and drafts — are put into it once, a few per round of the daemon's upkeep: the page as it stands becomes the
mission, the toggles the old live report left on it go, and « What was done » gets the
last report Ponos commented and the sessions the journal has. *Done* and *Cancelled*
tickets keep the page they ended with.

## The discussion on a ticket

The comments of a ticket go into the prompt, oldest first, which closes the loop the
`blocked` status opens: a run asks a question, you answer it in a comment — and the next
run reads your answer instead of asking again.

**Answering is the whole gesture.** The reply itself puts the ticket back in the queue:
nothing to move on the board, the runner claims it and it goes to *in progress* for as
long as the new run lasts. Which is narrow on purpose, because not every comment is an
instruction:

- only tickets **the runner has already reported on** wake up. A comment on a ticket no
  run of ours ever touched is a conversation of yours, and one handled by another machine
  is that machine's to pick up — which machine ran it is the board's *Runner* column;
- only when **someone else has had the last word** since that report. The report the next
  run posts is also what closes the ticket again;
- and never a ticket that came back with its pull request. *In review*, *Validated* and
  *Done* are all answers already: comment on one and nothing happens — the discussion
  belongs to the pull request, and a validated ticket is about to be carried out. A ticket
  already ready, or one in flight, is left where it is too.

So it is `blocked` and `failed` that come back to life, which is where a run leaves a
ticket it could not finish, and precisely where an answer is expected.

The runner's own reports are included too, trimmed to their verdict and reason; the branch
names, session IDs and log paths they carry are of no use to a session. At most the last
ten comments and 2000 characters, newest kept, so a ticket that has been round three times
does not spend more of its prompt on its own history than on the work.

## Talking to it in the comments

Running a ticket again is the right answer to *do it differently*. It is the wrong answer
to *why did you do it like that?* — which is most of what one actually wants to say to
something that has just written code on one's behalf.

So a comment can also simply be **answered**. Reply under one of its reports and it
replies, in the same thread, in the language you wrote in:

> **✅ To review — PR #12 · 2 commits · 9 minutes · $0.74**
> Removed the header from the dashboard.
> <https://github.com/…/pull/12>
>
> > **you** — pourquoi une nouvelle branche plutôt que celle d'hier ?
> >
> > **Ponos** — celle d'hier était déjà partie en revue sur la PR #11, et y
> > pousser aurait mélangé deux changements sans rapport. La nouvelle part de `main`,
> > qui contient déjà #11.

Nothing is claimed, no status moves, nothing is built. It reads the ticket, the thread,
the project's brief, the context page and — for a ticket that has a repository — the
repository itself, and it answers. Then it stops.

**It talks, it does not work.** That is not a promise made in a prompt: the session runs
under `reply_permission_mode`, which is `plan` — a mode Claude Code cannot write from. Ask
it for a change and it tells you what the change would take, which is the beginning of
your next ticket.

And it is careful about whose voice is whose. Its reports, and the answers it writes here,
are the runner speaking; an answer relayed from
[Telegram or Slack](channels.md#being-told-and-answering-with-one-word) wears the same token and is
you, so that one still wakes the ticket. Only the first kind is ever treated as the last
word.

Three rules decide when it speaks, and all three are about knowing who is being spoken to:

- **a thread it already speaks in belongs to it.** Reply under a report and it answers. A
  new remark elsewhere on the page is a conversation of yours, and stays one;
- **naming it works wherever it is looking.** `@claude`, `@ponos` or `@runner`. That
  covers every ticket it has ever reported on, whatever column that ticket is in now, and
  every ticket that is not settled — `blocked`, `failed`, or with no status at all;
- **work wins over talk.** A plain answer under the question a `blocked` run asked still
  puts the ticket back in the queue: that loop is what `blocked` is for. Naming it is how
  you ask for words instead — `@claude pourquoi tu demandes ?` gets an answer, and leaves
  the ticket exactly where it is.

And it never answers itself. Every comment it writes comes back to it on the next look, so
it compares the author of a comment with its own rather than trying to recognise its own
signature. A conversation with oneself is the one failure mode here that would never end.

A thread is one long Claude Code session, resumed: ask a second question and it lands in
the same conversation as the first, which is why the second answer knows what the first one
said. `claude --resume` in a terminal opens that very session.

The daemon looks for an answer to write as soon as a comment lands on the board, and at its
safety look (`interval_seconds`) besides: it reads the threads of the tickets most recently
commented on, straight from `ponos.db`. A ticket sitting in *Ready* that it is about to run
is the one place it does not answer — your comment goes into that run's prompt instead.

Answers never come before the work. With tickets ready, the tickets take their places
first; the answers — and the look at the blocked tickets, below — then take one place of
`max_concurrent` between them, one session after the other, so what runs at once stays
capped whatever is waiting. With every place taken, they wait for the first one that
frees.

| Where you write | What happens |
| --- | --- |
| under a report, on a `blocked` or `failed` ticket | the ticket runs again, with your answer in its prompt |
| under a report, naming it | it answers; the ticket does not move |
| under a report, on a ticket in review or done | it answers |
| a new comment naming it, on a ticket it has run or one not yet settled | it answers |
| a new comment naming it, on a ticket it has never touched | nothing — it is not looking there |
| anywhere else | nothing — not every comment is addressed to it |
| on a ticket about to run, queued, or scheduled for later | nothing: that comment is already going into its prompt |
| from Telegram or Slack | that is an answer, not a question: it wakes the ticket, as it always did |

Turn the whole thing off with `reply = false` under `[runner]`, and a comment goes back to
being only what it was: the thing that wakes a blocked ticket.

### The cap on a ticket's answers

One ticket gets 30 answers over 24 sliding hours at most. A conversation does not get there;
something that makes a thread look unanswered for good does, and the cap is what keeps it
from costing a session every few seconds. The next comment past it starts no session: the
runner says once on the ticket that it has stopped answering there, and notifies you (the
`blocked` moment of `[notify]`).

The stop is kept in `ponos.db`, so a restart does not lift it. You do, by writing
`@ponos resume` (or `@ponos reprends`) as a comment on that ticket, alone — from the console
or from Telegram or Slack. It costs no session, the count starts again from zero, and the
question that was left waiting is answered at the next look. Only the answers stop: the
ticket itself runs as before.

`reply_max_per_day` under `[runner]` — or Settings → Pace — sets the number; `0` removes the
cap.

## Correcting a ticket while it runs

A message sent to a ticket **whose session is running** is not written under it for
the next pass: it is given to the agent. From the console's ticket view, and from
Telegram or Slack when you answer on the ticket, there are two ways to say it: a box
*Give it once it has finished what it is doing* above the console's message bar (`mode` in
`POST /api/tickets/<id>/talk`), and, from a channel, a message that opens with `later`,
`after` or `après` (with or without a slash, then an optional colon):

- **`steer`** (the default), a correction — « non, pas ce fichier ». It is handed over
  after the tool call under way, at the end of the turn, and the session is not stopped;
- **`follow`**, a message for after — it is kept until the agent has finished what it was
  doing and is about to close the session, which then goes on with it before the report.

Both appear in the ticket's journal as a *Message* step, at their place among what the
agent did. They work through two hooks (`PostToolUse`, `Stop`) that Ponos adds to the
session's settings, reading a queue kept under the state directory (`steering/`): only the
ticket's own work session has one, so a conversation, an adopted session started by an
older version, or a ticket with no session running gets the comment it always got. A
message the session ended without reading is written as that comment, and the next pass
reads it.

## Starting again from one step of a session

When a ticket went wrong at its twelfth step of thirty, there is a third way between
picking its session up where it stopped and running the whole ticket again: start a new
session **from that step**. In the ticket's journal (view of the ticket, tab *Journal*),
point at a step — a sentence of the agent or a tool call — and click the branch icon,
*Start again from here*. A window asks for an optional message (« this time, do it this
way… ») and *Start again* sends the ticket back to *Ready*; its next session:

- **knows the conversation up to that step and nothing after it**. A tool call is cut
  after its result, so the new session knows what it answered. The steps a subagent took
  inside a call have no such button: their messages are not the session's own;
- **opens on your message**, or, without one, on « take another road than the one that
  was taken back »;
- is a **new run** of the ticket. The run it came from is kept as it was, readable in the
  journal. The new run says *Started again from step 12 of session #2* (a click opens it),
  the step it branched from is marked with the run's number (`#3`), and the list of runs
  shows `↳ #2·12` on it and *current branch* on the newest, the one the ticket goes on from.

**The files are not taken back.** Only the conversation is rewound: the worktree and the
ticket's branch stay as the earlier session left them, with what it changed after that
step. Nothing records the files step by step. The window says so before you confirm, and
the new session is told so too: it reads `git status`, `git log` and the diff before
writing anything, and undoes what does not fit. To start from clean files, run the
ticket again from the start instead.

It works through Claude Code itself: `claude --resume <session> --fork-session
--resume-session-at <message>`, under a new session identifier. The earlier session's
transcript is not touched. Each step of the journal records the message of the session
it ended on, so only runs written by this version or later offer the button. A run still
going does not offer it (stop the ticket first), and neither does a session that is no
longer on this machine. The request waits in `ponos.db` until the ticket's next session
starts. Asked twice, the second request replaces the first. From the API, it is `POST
/api/runs/<run>/fork` with `{"position": 12, "text": "…"}`.

## What a project learns from its blocked tickets

A ticket that was blocked, answered and then ends `RESULT: ok` may say what it
learned on one line, `LESSON: <a durable fact about the project>`, just above its
`RESULT` line. The runner does not believe it: the line becomes a *proposal* on
the project (`GET /api/projects/<id>/notes`), and nothing reaches a prompt until
somebody keeps it. A kept note — keep, edit, add by hand or delete, with
`POST /api/projects/<id>/notes` — is written under « Notes on <project> » in the
prompt of every ticket of that project, right after its brief. A proposal that is
thrown away is remembered by its words (case and punctuation aside) and is never
proposed again. To keep the prompt short, a note holds 300 characters, the kept
ones 2 000 together (a note past that is refused until another is shortened), and
ten proposals wait at most — the oldest makes room.

## Looking again at what is blocked

A ticket stays *Blocked* until someone remembers it — and the cause is often gone by then:
the ticket it waited for is done, the missing information is on the page. With
`unblock = true` under `[runner]`, the runner goes back over the column by itself.

For each blocked ticket it starts a session that cannot write (`reply_permission_mode`),
shows it the page, the discussion and every ticket of the board, and asks two things: why
did it stop, and is that still true? The session ends on `DECISION: unblock` or
`DECISION: keep`, with a `REASON:`. Only an `unblock` that gives its reason moves the ticket
back to *Ready*; a session that does not conclude changes nothing.

Every decision is traced. On the ticket, a comment says *No longer blocked* (with a
`↩️ Back in the queue` report, like a ticket put back in the queue) or *Still blocked* and
why — the latter only when the reason changed, not every time it is checked. In
`ponos history`, the entry is `unblocked` or `kept-blocked`, with the reason.

It is deliberately slow and small: a ticket is looked at once every
`unblock_interval_seconds` (six hours by default), three tickets at most per look, and never
one edited in the last hour — a question asked just now is waiting for its answer. A ticket
already answered in a comment is left to the usual way of waking.

## A prompt on every change of status

Write a prompt in the ticket's `On` column and Ponos runs it each time the ticket's
status changes — whoever changes it: you in the console, the MCP or a channel, or Ponos itself
(*Ready → In progress*, *In review → Validated*, → *Blocked*…). The session is told the old
status, the new one and the ticket (title, page, discussion with the last report, project,
pull request, cost), and the prompt decides what the transition is worth. One prompt for
every transition, so it says which ones concern it:

> If it goes to **Validated**, create the deployment ticket in the *Infra* project. Any
> other change: do nothing.

It is the same field in `ponos.db`. In the console, write it in the *New ticket* dialog (an optional
**Automation (On)** box among the advanced options, with an example), or later in the
**Automation** section of the ticket's *Mission* tab, under the mission, with the list of its executions: the transition each answered, its state, what it
cost, how long it took and what it said. Empty the box and save to remove the prompt. A ticket that
has one wears a small ⚡ on that tab; somebody who cannot act (the `reader` role) sees the prompt and
its executions, read-only. The MCP's `create_task` takes it too (`on`, with `model`), to prepare
chained tickets.

A [recurrence](#what-comes-back-on-its-own) can carry an `On` as well — a column of the
Schedules database, a box of its form in the console, `on` in the MCP's `create_schedule` and
`update_schedule` — and every occurrence is born with it copied as written, like its mission.
So a weekly « blog article » recurrence can say *when it goes to **Done**, create the ticket
« Relay the article on LinkedIn and X »*, and the relay is made once the article is done, not
guessed every day. Changing the `On` of the recurrence touches only the next occurrences, never
the tickets already born; the limits below are the same, and a ticket created by the `On` of an
occurrence is one generation below it.
Settings › Prompt on status change turns it off (`runner.on = false`).

### Acting on other tickets from an `On` prompt

A session of an `On` prompt changes the status of another ticket, or comments on it, with
two commands of Ponos — never with the console's API (its login expires and answers `401`),
never by importing Ponos's code or writing into `ponos.db`. The prompt of the session says so.

```sh
ponos move <ticket> <status> [--from <status>] [--at <when>]
ponos comment <ticket> "text"
ponos on <ticket> "prompt"            # the « On » prompt; empty clears it
ponos edit <ticket> [--title …] [--body …|-] [--on …] [--priority …] [--model …] [--effort …] [--validation …] [--project …] [--type …] [--subtype …] [--at …] [--after PON-36,…]
ponos schedule <ticket> <when>
ponos fix <ticket> [--choice "…"]     # rebase, resolve and fix a ticket stopped short of its merge
```

- To stop a session in progress, use `ponos stop` rather than `ponos move … paused`: `ponos stop <ticket>`
  pauses it (the worktree is saved on its branch, the ticket says so), `--abandon` abandons the ticket and
  removes its worktree, `--all` pauses every session, and `--yes` skips the question those last two ask. Alone, it
  lists what is in progress and stops nothing. It takes the console's own path, like `move`. `ponos resume <ticket>`
  puts a paused ticket back in *Ready*.
- `ponos move` goes through the console's own path: the same checks (a ticket in progress that
  is paused or cancelled has its session stopped first), the same journal, the same sync of
  the board. `<ticket>` is the public ID (`PON-142`, in any case), the full ID, the short one (the last
  eight characters) or the ticket's URL — see [The public id](#the-public-id-pon-142). `<status>` is a column of the board — `draft`, `ready`, `running`, `blocked`,
  `paused`, `review`, `validated`, `done`, `cancelled`, `waiting` — or the word the board writes, in any
  case. `--from` refuses when the ticket is no longer in that status, like the `from` of the
  console: *« when this ticket is Done, move #next from Draft to Ready »* cannot fire twice, or
  pull a ticket somebody paused meanwhile. `--at` dates the ticket before it moves — *« when this
  one is Done, make #report ready for Monday 9:00 »* is `ponos move <id> ready --at "lundi 9h"` —
  and `ponos schedule` dates it, moves the date or removes it (`now`) without touching its
  status. The forms a date takes are in [Scheduled](board.md#the-tickets-database). A ticket
  made ready with a date still ahead lands in *Waiting*, and `ponos move` says so.
- **To chain tickets, prefer a dependency to a draft and an `On` prompt.** `ponos edit
  <next> --after <this>` (or `after` in the MCP's `create_task` and `update_task`) makes the
  next one wait in *Waiting*, visible on the board with what it waits for, and start by itself
  once this one is done or validated — see [A ticket that comes after another](#a-ticket-that-comes-after-another).
  An `On` that moves a draft to ready still works; it only says nothing on the board until it fires.
- A refusal — unknown status or ticket, a transition the board does not take, a ticket that is
  not in the `--from` status — is written on the error output and ends with a non-zero code
  (`1`; `2` for a status that does not exist).
- `ponos comment` writes on the ticket the way a reply typed in the console does (secrets
  masked, under the runner's last question).

How it behaves, because a prompt that acts on its own needs limits:

- **Seen, not told.** The board is read at most once in `runner.on_interval_seconds`
  (30 s), only the tickets whose `On` is filled. The first time a ticket is seen is its
  starting point, not a change — turning this on does not replay your board. Two changes
  between two readings are one change, from the first status to the last.
- **Once per transition.** A change is written down in `ponos.db` in the same transaction
  that moves the ticket's remembered status forward, so a restart never runs it twice. An
  execution a dead run left open is closed as interrupted and not started again; one that
  could not start for want of credit is simply run later.
- **No loop.** Every status changed while an execution ran — its ticket's included — is
  taken as the new starting point without running anything, and a ticket the execution
  created is one generation below it: past `runner.on_max_depth` (3) its changes run
  nothing, and say so in the list. A status you change by hand during those minutes is
  lost to the prompt.
- **A ceiling on each execution.** `budget.on_usd` (1 $) is handed to the session as
  `--max-budget-usd`; `runner.on_timeout_minutes` (10) stops it by the clock. It acts, so it
  runs under `runner.permission_mode` unless `runner.on_permission_mode` says otherwise —
  in a scratch directory of its own, never in your repository: work for the repository is a
  ticket it creates.
- **Errors stay on the ticket.** A failed, overspent or timed-out execution is logged,
  commented on the ticket (`⚠️ The « On » prompt failed on ready → blocked: …`) and never
  changes its status. It is also a line of `ponos history` (`kind: on`) and counts in the
  day's spending.

## The statuses

This is where your control over the system lives. The options of the `statut` column are
**fixed** — they are not settings — and `ponos doctor` checks each one actually exists on
the board, because a status the database does not offer would only fail at the very end of
a ticket. It also names a status the board offers that is none of these: a ticket there is
read as a draft, and nobody will ever pick it up.

The board has these ten:

| Status | In the console | What it means |
| --- | --- | --- |
| `draft` | **Draft** | still being written. The runner never writes nor picks one up; *New ticket*'s *Draft* button puts the ticket there, and a ticket with no status at all sits in the same column. |
| `waiting` | **Waiting** | written and meant to run, but **its moment has not come**: a `Scheduled` date still ahead, or tickets it comes after not finished yet. Nothing is wrong and nobody has anything to do: the runner never takes it, and moves it to *Ready* by itself once its date has passed and every ticket it waits for is *Done* or *Validated* — see [A ticket that comes after another](#a-ticket-that-comes-after-another). |
| `ready` | **Ready** | the description is precise enough for an agent to handle it alone. **The gesture that triggers work** — the other being a comment answering a ticket already handled once. |
| `progress` | **In progress** | claimed by the runner. Stops the next run from taking it again. |
| `review` | **In review** | branch pushed, pull request opened. Yours to review. |
| `validated` | **Validated** | you read it and said yes. **The second gesture that makes the runner act** — it merges the pull request, or publishes what the ticket holds, and then closes it. |
| `done` | **Done** | that pull request has been merged — or the ticket produced a document, which has nothing to wait for. |
| `blocked` | **Blocked** | the ticket stopped: the agent would not guess and asked a question, its project could not be located, or something broke — the session, the push, the worktree. Its `Blocage` cell says which. Answer in a comment and the ticket runs again. |
| `paused` | **Paused** | you stopped it on purpose, from the console, while it was in progress: its session is ended and its worktree and branch kept. The runner **never takes it back by itself** — not from a comment either; only moving it to *Ready* (**Resume**) runs it again, and the new session opens on the work already there, as for any ticket that has run before. |
| `cancelled` | **Cancelled** | you gave up on it. **Terminal**, like *Done*, and not *Done*: the runner never runs it — not from *Ready*, not woken by a comment, not even named with `ponos run --ticket` — and the statistics count it neither closed nor open, though what its sessions spent stays in the spending. |

<a id="why-a-ticket-stopped"></a>**Why a ticket stopped** is a code, not only a sentence. Every
stop the runner decides has its cause in a catalogue, `packages/core/src/blocks.ts`: a code
`domain.cause` — `merge.checks-failed`, `merge.base-moving`, `merge.conflict-decision`,
`session.question`, `session.no-commit`, `worktree.residue`… — a
family (merge, session, infrastructure, question, access), who has to move (Ponos, you,
or GitHub), a label and a line of help in both languages, the gesture it
proposes (run it again, answer, clean, look at the CI or at the pull request) and what the
runner may do about it alone (`retry:n`, `wait-base`, `ask`). The code goes into the
history and the run in `ponos.db`, into the `Blocage` select of the board — one option per
code — and onto the card in the console: the label with the family's icon, the help in
its tooltip, and the gesture as the card's filled button. The search over the board filters by it, and
the statistics count it week by week. The history written before codes existed was read
back from its sentences, French and English, when `ponos.db` was migrated; a sentence that
matched no cause is counted as `unknown`.

<a id="ci-on-the-card"></a>**CI on the card.** A ticket in *In review* with a pull request shows
whether its checks pass, without a trip to GitHub. Each round of the daemon's upkeep asks `gh` for the checks of the
open pull requests of that column — every 30 seconds while one is running, every five
minutes once settled — and keeps the answer in `ponos.db`; the console reads it with the
list, so opening the board or a card asks GitHub nothing. Three states: `en cours` (a check
is waiting or running), `réussi` (all of them finished green, skipped ones included),
`erreur` (one failed, was cancelled or timed out — a red check wins over a running one).
A pull request with no check shows nothing, never a green. A push puts it back to `en cours`
until the new commit's checks are in. The state is also written to the `CI` select of the
board, so the board's search can filter on it. A ticket that leaves *In review* is no longer
followed.

<a id="ci-retries"></a>**A red CI, or a conflict, in review: Ponos takes it back.** On a
reading that has settled, a ticket in *In review* whose pull request is open and whose checks
have all stopped with one red — or whose pull request GitHub says no longer merges
(`CONFLICTING`, `DIRTY`, or `BEHIND` on a branch protection that wants it up to date) — is put
back in *Ready* by the runner, with a comment that tells the next session to rebase on the
up-to-date base, resolve the conflicts, read `gh pr checks` and `gh run view --log-failed`,
fix the real cause (no test disabled, no threshold lowered), push until the CI is green, and
leave the scope alone. The comment names the failed jobs; the branch is taken up again where it
is, as for any ticket that returns. It happens at most `review.ci_retries` times (5 by default;
`0` never retries), counted in `ponos.db` and drawn on the card as « CI retry n/5 ». The counter
goes back to zero when the CI turns green on a mergeable pull request, and when the ticket is
validated or merged. The next red after the last retry blocks the ticket on
`ci.rework-exhausted`, notifies it as a CI one, and offers the usual choices of a failing CI
(try again, instruct, change the model, abandon) — and the counter starts again for whoever
answers.

Nothing is retried when the red is not the code's: jobs GitHub never started (the account's
billing above all), or checks that are red on the base branch too — then the card says so once
and the ticket waits for the base to be green. Nor for a closed pull request, while a session of
that run is on the ticket, or while the checks of the last push are still running: a retry is
only sent on a verdict, never on a pending.

<a id="rebase-resolve-and-fix"></a>**Rebase, resolve and fix: one click on a ticket stopped short
of its merge.** A ticket blocked on the merge chain — a red job on its pull request
(`merge.checks-failed`), the local CI (`merge.local-ci-failed`), a base moving too fast
(`merge.base-moving`), a merge GitHub refused, a branch behind or conflicting
(`merge.refused`), conflicts left open (`merge.conflict-unfinished`), a conflict to decide
(`merge.conflict-decision`), or the CI retries above spent (`ci.rework-exhausted`) — offers
**Rebase, resolve and fix** before *Run it again as it is*: on its card, in its discussion and
in the *Unblock* series. Never for `ci.billing` (nothing in the branch would pay the bill), nor
for an access or a question. One click writes the decision on the ticket — *Answered from the
console by Léa. Decision: rebase, resolve and fix.* — with the pull request and a standard
mission, and puts the ticket back in *Ready*: like any ready ticket, it waits for a place of its
project, for credit, and for [Ponos to be resumed](console.md#pausing-ponos) if it is paused.
The session takes the pull request's branch up again where it is, and is told to fetch the base
and rebase onto it; resolve the conflicts, keeping both the ticket's intent and what was merged
on the base since — a conflict that needs a choice nobody gave makes it stop and ask, as before;
run the local CI and fix the red jobs from their logs (`gh run view --log-failed`), saying so
rather than dressing the pull request up when it is the base that is red; and name, in its
report, the conflicts resolved (files) and the jobs fixed, or why it could not. Ponos then
replays the branch, runs the local CI, pushes it on a lease (`--force-with-lease`) and the
ticket goes the usual way: review, validation, merge. On a conflict to decide, the button opens
a field first — *Instruction for the conflict*, « keep main's version » —, optional, given to
the session. **Twice at most:** the tries are counted on the ticket, and after two that did not
get it merged the button says *Already tried 2 times* and is refused, the ticket staying blocked
on its cause for somebody to say something else. The same gesture is `fix` in the API
(`POST /api/tickets/<id>/decision`) and in the MCP's `apply_solution`, and `ponos fix <ticket>
[--choice "…"]` for an `On` prompt.

<a id="github-reviews"></a>**Reviewing on GitHub: the ticket hears the pull request.** A reviewer who
lives in GitHub no longer has to go back to the ticket. For a ticket in *In review* with a pull request,
Ponos reads the reviews and the line comments of that pull request (about once a minute), and
two things put the ticket back in *Ready*: a review that **requests changes** (with every line
comment it holds), and a comment — on a line, or the body of a review — that **opens on
`@ponos`** (`runner.pr_review_mention`). Comments of bots and the runner's own never do, and
neither does anything written before Ponos first looked at the pull request.

The prompt then carries each comment with its author, its file and line and the end of the diff
it is about; the session resumes on the pull request's own branch (not a new one), pushes, and
ends its report with a line per comment. Ponos posts it in the thread on GitHub — what changed,
or why nothing did. A review that asked for nothing to change goes back to review with those
replies and no commit. What was already read is a mark kept in `ponos.db`: a comment is
handled once. `runner.pr_review_comments = false` turns all of it off; it only concerns the
pull requests Ponos opened.

Some of those names are deliberate. *In review* rather than *Done*, because nothing is
done when the runner lets go of a ticket: a pull request is waiting for a human, and a
board that calls that *Done* stops being believed by the second week. *Done* is then kept
for what it says — merged, published, out. And there is **one** status for a ticket that
stopped, *Blocked*, whether it asks you something or crashed: the runner still tells them
apart, but by the cause it writes in `Blocage` — a family, a label, a gesture — rather than
by a second column. A `failed` status beside it pointed at the same column on the board
Ponos runs on for as long as there was one.

There is deliberately **no column for "the credit ran out"**. A ticket the subscription
ran out under is waiting for nobody, so letting it into *Blocked* would have made the one
column that means "you are needed" also mean "come back at six" — but an eighth column of
its own would have been just as wrong, because nothing happened to that ticket. It is
still ready. So it stays where it is and is *ticked*, in a **Waiting for credit** checkbox
— an attribute of the ticket, not a moment of its life. See
[the tickets database](board.md#the-tickets-database).

*Cancelled* is the other end of a ticket, beside *Done*: given up on, not finished. Filing
the tickets nobody wants any more under *Done* is how *Done* stops meaning "this got done".
In the console it is a column of its own, last, its dot a hollow grey and its cards struck
through; a card offers **cancel the ticket** behind its "…", a cancelled one offers
**reopen**, which sends it back to the drafts — not to *Ready*, since a ready ticket starts
a session that is paid for. *Abandon* on a blocked ticket and *Reject* on one in review
file it there too, on a board that has the column.

*Paused* and *Abandon* are the two gestures of a ticket in progress, on its card and on its
page — but not side by side: **Pause** is a button, **Abandon** waits behind the "…" beside
it, in red (as it does on a paused ticket, beside **Resume**). Its window says what goes with
it — the session in progress and the work not pushed — opens on *Cancel*, so that Enter
takes nothing away, and is confirmed by **Abandon the ticket**. Both go through the same move as any other: the console first asks the run that holds
the session to end it (a file under the state directory, `stops/` — the session is a child of
another process, and a signal from outside would be read as a kill and retried), waits for it
to say the session is gone, and only then touches the worktree. **Pause** commits what the
worktree holds, as a save, and keeps it; **Abandon** asks first, removes the worktree and
files the ticket under *Cancelled*. A session already dead, or stuck, is not waited for, and
the same move works — a ticket moved to *Paused* or *Cancelled* from anywhere else, a dragged
card included, is stopped the same way. One short line is left on the ticket (« Mis en pause »,
« Abandonné »), nothing of the machinery.

*Validated* is the odd one: every other column **reports**, this one
**asks**. It is the answer to the question *In review* puts — is this what you wanted? —
and moving a ticket there is you saying yes, go on. See
[Validated, and what it sets off](#validated-and-what-it-sets-off).

## Merging is the only gesture

A ticket that came back as a pull request waits in *In review*. Every run then asks
GitHub — through `gh` — what became of those pull requests, and a ticket whose own has
been **merged** moves to *Done*, with a comment saying so. So you merge, and the board
catches up on its own; nothing else to close by hand.

The cadence is the daemon's own: `interval_seconds`, not a second timer to install and
forget. A ticket whose pull request is still open, closed without merging, or unreachable
because `gh` is not authenticated simply stays in review — the next run asks again. A
board whose `review` and `done` are one column has nowhere for a ticket to wait, so
nothing is watched.

Nothing is ever merged behind your back. The decision is yours; only its consequence is
not — and if you would rather not make the merge itself either, the next column takes it
off your hands.

## Access checked before a session starts

A session that lacks an access finds it out after reading the whole ticket, and ends on a
question. A ticket can say what it needs, on a line of its own in its body, and the runner
looks **before** any session is started:

```
Accès requis : npm, github, coffre NPM_TOKEN, navigateur hermez
```

`Required access:` works too. In a schedule's body, the line goes with every occurrence.

| Named | What is looked at | Blocks when |
| --- | --- | --- |
| `npm` | `npm whoami`, with the project's keys (`NPM_TOKEN`, `NODE_AUTH_TOKEN`) | it says nobody is signed in, or refuses the token |
| `github` | `gh auth token`, with the session's GitHub token — no network | `gh` has no account at all |
| `coffre NAME` / `vault NAME` | the key [the project is granted](configuration.md#keys-a-ticket-may-use-the-vault), and its provider | it is not granted, or the provider holds no value |
| `navigateur ponos` | the Chromium of Ponos's browser | it is not installed |
| `navigateur <profile>` | the Playwright MCP command of `[browsers]` | it is not installed |

The ticket goes to *Blocked* (`access.credentials`) without a session, with what is missing
and the command to run. Answer « done » and it is checked again; take the line off to start
without checking.

**Only a certain absence blocks.** A registry that does not answer, a locked keyring, a
command this process does not find, a word the line does not know — the ticket starts as
before, and the log says what was not checked.

What a check does **not** see: whether npm will ask for a one-time code or lacks a trusted
publisher (signed in is not allowed to publish), whether a `gh` token still works or has
the rights, who is signed in inside a browser, and whether the Claude in Chrome extension
is connected (`navigateur chrome` never blocks). Nothing is logged in or approved by the
check, and every approval a session asks for is still asked.

## Plan first: a plan and a yes before any code

A big ticket misread is found out late, and paid for in full. So a code ticket can ask to be
**planned first**: tick **`Plan d'abord`** on it — the box of the board, or the box of the console's *New ticket*.

- **Its first session only plans.** It runs in Claude Code's plan mode
  (`--permission-mode plan`): it reads the repository, it cannot write — no file changed,
  no commit, no pull request. It writes its plan — the steps, the files it will touch, the
  risks, its estimate of the cost — and the ticket goes to *Blocked* (`session.question`)
  on one yes-no question, « Je lance ce plan ? », the plan in the report under it.
- **A yes runs it.** Answered where any question is — the Yes button of the console,
  Telegram, Slack, or a comment that opens on « oui », « ok », “yes” — the ticket runs
  again the ordinary way, the approved plan in its prompt, and the box is unticked. What
  you wrote after the yes (« oui, mais sans la migration ») travels with the plan.
- **Anything else amends it.** A sentence, or a no, and the next session plans again with
  your answer — and asks again. Unticking the box by hand before answering is a way of
  saying « go »: the plan proposed is carried out.
- **A session that cannot plan** — the ticket is too unclear — asks its own question
  instead, the usual way, and plans once it is answered.

A project can tick it for its own tickets, in its **Settings** tab in the console:
**from a priority** (every ticket at or above that score) and **for some sub-types**
(every Refactor, say). Only on a ticket's first run — a ticket that already reported has
been planned, or has run, and a yes is not taken back by the next claim. Without the
column on the board the rule still plans those tickets; there is only no box to show it.

## A ticket that comes after another

A series made ready at once — the eight steps of a migration, the tickets that all need one
pull request merged first — used to run side by side, and every ticket but the first paid a
session to answer « what I need is not done yet ». So a ticket can name what it comes after:
an **`Après`** relation, pointing at other tickets of the same board. It is the way to chain
tickets: rather than a draft and an `On` prompt that moves it to ready, which says nothing
on the board until it fires, the next ticket waits in its own column, saying for what.

- **Where it is said.** On the ticket's page, in its facts: **Waits for**, each ticket a link,
  removed by its ×, one more added by its id (`PON-36`). In the API, `after` in
  `POST /api/tickets` and `POST /api/tickets/<id>/after` (all of them, `[]` for none); in the
  MCP, `after` in `create_task` and `update_task`; in the CLI, `ponos edit <ticket> --after
  PON-36,PON-35` (`--after ""` for none), and `ponos show` says them with their status. The
  public id, the full id or the short one, and the ticket's URL, are all taken.
- **A loop is refused**, with the loop said: `circular dependency: PON-1 → PON-2 → PON-1`. A
  ticket cannot wait, even through others, for itself.
- **It waits in *Waiting*.** A ticket made ready — created ready, moved to ready, or a ready
  ticket given one — while one of them is not finished goes to the **Waiting** column instead.
  Its card says what it waits for: **« Waits for PON-36 (in progress) »** (*« Attend PON-36
  (en cours) »*), each ticket a link, and **« Starts on … »** for a date still ahead. A ticket
  waiting is never taken by the runner.
- **It starts on its own.** The daemon looks at the waiting column every ten seconds: once
  every ticket waited for is *Done* or *Validated* — validated is a review passed, whose merge
  is the runner's — and its date, if any, has passed, the ticket goes to *Ready* and the next
  free place takes it. Nothing to tick again, no comment to write. A waiting ticket whose
  date or last dependency you take away (*Launch now*, the × of the last one) is ready at once.
- **A ticket waited for that is cancelled blocks it.** It would never finish, so this is no
  longer a wait but a decision: the ticket goes to *Blocked*, cause
  `ticket.after-cancelled`, with « PON-36 was cancelled » and the question — remove that
  dependency so that it can start, or give this one up too.
- **A ticket that cannot be found holds nothing back** — deleted: it would never finish.
  Nor does a ticket that names itself.
- **A ticket somebody moves to ready anyway** is held there while one of them is unfinished, its
  card saying **« waiting for: <ticket> »**: the older reading, kept as a net.
- **`ponos run --ticket` still runs it**: naming a ticket is asking for it.

A ticket with no « Après » and no date ahead runs as soon as it is ready, as before. When
`ponos.db` was migrated to this column, every ready ticket whose date was still ahead, or that
waited for an unfinished ticket, was moved to *Waiting*.

<a id="what-is-not-blocked"></a>**What is not *Blocked*.** *Blocked* is a ticket that needs a
person: a question, a missing access, a red CI nobody can repair, a conflict to decide. A
wait that ends by itself is not one, and none of them blocks a ticket:

- its date, and the tickets it comes after: *Waiting*, above;
- a place: the ticket stays in *Ready*, its card saying the queue;
- the subscription's credit, the reserve, the day's spending limit: the ticket stays where it
  was (*Ready*, or *Validated*), the `Waiting for credit` box ticked and its card saying until
  when — moving it to *Waiting* would take a validated ticket out of the column whose
  gesture is « merge it »;
- a session cut by the network: put back in line with a date a few minutes ahead — a ready
  one lands in *Waiting*, a validated one stays there;
- a red base branch, the account's GitHub billing: the pull request waits in *Validated*,
  its card saying why (`merge.base-red`, `ci.billing`), replayed once it clears.

## Two attempts: a sibling ticket that tries again

Some tickets are worth trying twice, side by side. A **code** ticket created with
`attempts: 2` (the `attempts` key of `POST /api/tickets`; 1 by default, 2 at most) is
tried by **two tickets** rather than one:

- **The second attempt is a sibling, not a second pull request.** When the first one is
  claimed, Ponos clones it — title followed by *(tentative 2)*, same project, type,
  sub-type, model, effort, priority, mission, « Plan d'abord » and `Après` — and puts the clone in
  *Ready*. Each of the two then follows the ordinary road: its own branch, its own
  worktree, its own session, its own pull request. « One pull request per ticket » is
  untouched.
- **Once.** The two remember each other; a ticket that already has its sibling does not make
  another, whatever happens to it (blocked, answered, run again), and the clone counts as a
  single attempt.
- **Nothing compares them, and nothing closes the other.** Both pull requests wait for your
  validation, each on its own; merging one leaves the other open, and you close it. Closing
  the loser automatically is the next step.

The two numbers live in `ponos.db` (`attempts`, `twin`), beside the ticket's other columns.

## Read once before the pull request

The review a pull request gets from you comes late, and finds what a reading against the
ticket finds in a minute: a test the ticket asked for and nobody wrote, a generated file
not regenerated, a translation forgotten, a done criterion met only in words. So once the
session has committed, and before anything is pushed, a second session reads the branch —
`runner.self_review`, on by default. The branch is first replayed onto its base, and the
[local CI](configuration.md#the-rest-of-the-file), when the project has one, is run on it:

1. A short session of its own starts in the worktree, in **plan mode** (it reads, it
   cannot write), on `runner.review_model` (`sonnet` by default; empty, the ticket's
   model). It is given the ticket — its *Critère de fin*, *Done when* or *Definition of
   done* first — the project's `CLAUDE.md` (or `AGENTS.md`) and the diff against the base,
   and told what counts as blocking: the criterion not met, something asked and not done,
   missing tests, a generated file or a translation left behind, a plain mistake. Not
   style. It answers `REVIEW: ok`, or `REVIEW: blocking` and at most eight points, each
   with its file and its reason.

   It runs nothing, so it is told what did: the local CI's command, verdict (a red one is
   blocking) and the last lines of its output — or that none ran, and why, so that no test
   is taken for passed. It is also given the list of the screenshots the session saved in
   the folder its prompt named (`captures/<worktree>/`, in Ponos's state directory).
2. With points, the ticket's own session is picked up **once** (`--resume`) with them: it
   fixes and commits what it agrees with, and says, point by point, `FIXED:` or `LEFT:`
   and why. It is not asked again.
3. Then the local CI has its say: a red run goes back to the session to be fixed, and what
   the review had fixed is run again — a commit already run is not run twice. After the
   push, the pull request opens **whatever the review said**. Its
   description carries a **Review** section under the summary: the points raised, what
   was fixed and what was left. The ticket's report says it in one line (*Review: 2
   blocking points, the session picked up once — fixed: 1, left: 1.*).

A `REVIEW: ok` adds nothing to the pull request — only *Review: nothing blocking.* in the
report. A review that fails, or answers without a `REVIEW:` line, is as if it had not been
asked. What the review and the pick-up cost is added to the ticket's *Cost*. A project
turns it on or off for itself in its **Settings** tab (*Self-review before pull request*);
`runner.self_review = false` turns it off everywhere else.

## Commits and pull requests are not signed as Claude

Claude Code signs what it writes, unless told otherwise: a `Co-Authored-By: Claude …
<noreply@anthropic.com>` line under every commit, and « 🤖 Generated with Claude Code »
under every pull request. Ponos tells it otherwise — `claude.attribution`, **off** by
default, *Sign commits and pull requests as Claude* in **Settings › Code**:

- Every session Ponos starts — a ticket, its self-review, its attempts, a prompt « On »,
  a diagnostic, the ideas, the console's conversation — is launched with
  `--settings '{"attribution":{"commit":"","pr":""},"includeCoAuthoredBy":false}'`: the
  setting of today's Claude Code, and the one older versions read. It does not depend on
  this machine's `~/.claude/settings.json`, which it is laid over.
- A ticket's prompt asks for commit messages and pull request descriptions that name no
  AI — not Claude, Claude Code nor Anthropic, as an author or as a tool.
- What slips through all the same is taken out where Ponos writes to GitHub: the
  description of the pull request it opens (or of the one the branch already had), and the
  message of a squash merge — the body the repository would write (its commits' messages,
  or the pull request's description), given to GitHub without those lines. Only the
  `Co-Authored-By: … <noreply@anthropic.com>` lines and the « Generated with Claude Code »
  line go; nothing else is touched. The history already pushed is left as it is.

`claude.attribution = true` puts Claude Code's own behaviour back: nothing is passed,
nothing is taken out, and `~/.claude/settings.json` decides again.

## No agent tool's files in the repository

A repository's instructions are what make its sessions reliable, but `CLAUDE.md`,
`skills-lock.json` and `.claude/` name the tool in repositories that may be public. Ponos's
convention is **`AGENTS.md`**, a name most coding agents read, and nothing that belongs to
Claude Code is committed:

- **Instructions.** When the worktree has an `AGENTS.md` and no `CLAUDE.md`, Ponos writes a
  one-line `CLAUDE.md` in it, `@AGENTS.md` — Claude Code's import — so the session reads the
  instructions all the same; that file is never committed, and goes when `AGENTS.md` does. A
  repository that has both keeps them as they are: the ticket's prompt and the
  [read before the pull request](#read-once-before-the-pull-request) take `AGENTS.md` first.
- **Skills** come from Ponos — [Context › Skills](console.md#skills), for every session or for
  some projects — written in the worktree outside git. A repository needs neither
  `.claude/skills/` nor `skills-lock.json`.
- **Left out of commits.** Before a session starts, Ponos adds to the repository's
  `.git/info/exclude` — a file of the local clone, shared by its worktrees, never pushed — a
  block that leaves out `/.claude/`, `/skills-lock.json`, `/CLAUDE.md` and `/CLAUDE.local.md`.
  The project's `.gitignore` is not touched, and a file the repository already tracks is not
  affected by it.
- **Refused at the push.** An exclusion does not stop a `git add -f`. Before pushing, Ponos
  reads every commit of the branch: one that *adds* a path under `.claude/`, a
  `skills-lock.json`, a `CLAUDE.md` or a `CLAUDE.local.md` keeps the branch on this machine,
  and the ticket is blocked on « Agent files committed » (`merge.agent-files`), the paths named
  in its journal. Taking them out of the branch's history and answering pushes again. Changing
  or removing a `CLAUDE.md` the repository already tracks is allowed — renaming it to
  `AGENTS.md` is how a repository moves to the convention.

## Ten tickets on one repository

The base branch does not wait for a session. Ten tickets aimed at one repository means ten
sessions that started on the `main` of an hour ago, and the first merge makes the nine
others conflict — which is how a board that was working becomes a morning of rebasing by
hand. `runner.rebase`, on by default, is the answer, and it is the same gesture in two
places.

**Before the pull request.** The branch is replayed onto its base between the commits and
the push, so what opens is a pull request on top of what the repository holds *now*. A
rebase that hits a conflict changes nothing: the branch goes back exactly as the session
left it, the pull request opens all the same, and the conflict is written on the ticket —
where somebody will read it — rather than discovered on GitHub a day later.

**When a validated merge is refused.** A pull request opened this morning is behind by
noon. GitHub refuses the merge, and that refusal is about the *branch*, not about the
work: the branch is replayed onto its base, pushed with a lease on the very commit that
was replayed, and the merge is asked once more. The ticket says so and goes to *Done*. The
runner does not even wait to be refused: it asks GitHub first (`gh pr view --json
mergeable,mergeStateStatus`), and a pull request already called *conflicting* or *behind*
is replayed before any merge is asked. A check still red is not left as it came either:
the pull request takes the road of a conflict below — its branch replayed onto its base,
its failed jobs run again once, compared with the base — and a check red here and only
here gets a repair session (step 4), once per head commit. A commit already repaired is
blocked at once, as before. A refusal neither answers — a review still missing, a branch
whose policy forbids the merge — is left as it came: the ticket goes to *Blocked* with
GitHub's own wording, and nothing is pushed a second time.

**When the replay conflicts.** Two tickets touched the same lines, the first was merged,
and the second no longer replays cleanly — “Pull Request has merge conflicts”. With
`resolve_conflicts`, on by default, that is no longer yours to sort out:

1. The branch, as GitHub holds it, is checked out in a disposable worktree of its own
   and rebased onto `origin/<base>`. The rebase is left where git stopped.
2. A session is started there — on the ticket's model, or `resolve_model` — and told the
   ticket, the pull request's description and diff, the commits that landed on the base
   since the branch left it, and the files git stopped on. It keeps **both** intentions,
   and never drops another ticket's work to make this one pass; lockfiles and generated
   files are regenerated rather than merged by hand, changelogs and changesets keep every
   entry. It carries the rebase to its end and runs the project's checks — whatever its
   CLAUDE.md, `package.json`, Makefile or CI define — fixing what the merge broke, three
   attempts at most. It pushes nothing: it takes a place like a publication, and the
   ticket shows *In progress* while it works.
3. The runner checks what it left — no rebase half done, no conflict marker in a file,
   the base underneath — then pushes with `--force-with-lease` on the very commit it
   replayed. Never `--force`, and never the base branch.
4. When the repository has a CI (`.github/workflows`), its checks are waited for, up to
   `checks_timeout_minutes`; then the merge is asked again. A red check is not taken at
   its word: the failed GitHub Actions jobs are run again once (a flaky test goes green
   and the pull request is merged), and a check still red is compared with the newest
   commit of the base — red there too, the base is the one that is broken, not the pull
   request. The ticket is then set aside in *Validated* (“the base is red, it is not this
   pull request”, `merge.base-red`), no session is started again and nobody is asked
   anything; one ticket “Repair `<base>` of `<project>`” is opened in *Ready*, type *Code*,
   sub-type *Bug*, at priority 75, with the failing jobs and the link of their run — never
   a second one while it is open. Its pull request is validated without waiting for you,
   whatever *Review* says: once its CI is green it is merged by the runner, since
   every other pull request of the repository waits behind it. And at every round the base is read again: once those checks are no longer red
   there, the pull request goes on by itself. `ponos doctor` and `ponos projects` say when
   a repository's base has no CI run at push, or only skipped ones: that is how a red base
   goes unseen.
   A check that is red here and only here is not a question yet: a session is sent after
   it, on the branch of the pull request, told the names of the red checks and the end of
   the log of their failed jobs (`gh run view --log-failed`, cut). It fixes what the branch
   broke — not the base, no test turned off — and commits; the runner pushes it with the
   same lease, waits for the CI again and, once it is green, merges as usual. One attempt
   per ticket and per head commit, kept in `ponos.db` (table `mends`, like `write_ups`): the
   same red never costs two sessions. If it answers *blocked*, commits nothing or the CI is
   still red, the ticket is blocked as before (`merge.checks-failed`), with the session's
   report on the card.
5. The pull request gets a comment, and the ticket gets its report: the commit it was
   rebased onto, the files in conflict, how each was resolved, what the checks said. The
   session's cost is added to the ticket's *Cost*.

It stops and asks instead — *Blocked*, as before, but with the conflict and the question
rather than GitHub's refusal — when the session judges a conflict to be a decision (two
behaviours that cannot both hold, code deleted on one side and changed on the other, a
schema or a migration changed on both), when checks still fail here and not on the base after
the repair session (the report names them), when somebody else
pushed to the branch in the meantime (the lease refuses to overwrite their commits, and
the ticket says so), and when the base keeps moving: a ticket's branch is replayed twice
at most before it asks. Whatever resolution was reached is pushed on a branch of its
own, `<branch>-rebased-<commit>`, for you to look at. A project named in
`resolve_conflicts_except` keeps the old answer: its conflicts block the ticket.

Set `rebase = false` and all of it goes away: the branch is pushed as it was written, and
a merge refused is a question, as before.

**Generated files and the changelog never reach a session.** Nearly every conflict of a
busy repository is in a bundle a build writes (`dist/**`) or in
`CHANGELOG.md`, and neither is a decision. A replay settles them itself, wherever it runs —
before a pull request opens, when a merge is refused for being behind, and at step 1 above:

- `CHANGELOG.md` is merged by union, whatever the project: both sides are kept, the base's
  entries first. Nothing to declare.
- A project declares its generated files in a `.ponos.toml` at the root of its repository
  (read from the base, not from the branch):

  ```toml
  generated = ["public/build/**", "src/lib/api-types.d.ts"]
  rewritten = ["README.md"]
  build = "pnpm install --frozen-lockfile && pnpm run types && pnpm run build"
  ```

  A conflict on one of those paths takes the base's version. When the replay reaches its
  end, `build` runs in the replay's worktree and what it wrote is committed on top
  (`Regenerate the generated files`), only if the branch changes a generated file at all.
  A build that fails stops the replay: bundles that do not match their sources are not
  pushed. Without a `build`, the base's version simply stays.
- `generated` is for files a build writes whole. A file written by hand in which the
  build only updates a block goes in `rewritten`: what the build changes there is
  committed with the rest, and a conflict on it stays a conflict.

A session is started only if a conflict is left in hand-written code — and it is then
given the list without the files that were settled.

**One merge at a time per repository.** The merges of a repository wait in a line — the
validated ones of the column and the forced ones of the sessions alike — and each pull
request is replayed onto the base as the merge before it left it, just before its own
merge. Three validated pull requests on one repository merge one after the other, and
the base no longer moves under a replay in progress (the *“`main` keeps moving faster”*
block). The line is held across the replay and the merge, never across a wait for CI.

## Validated, and what it sets off

Reviewing ends in a gesture. You read the pull request and it is good: someone still has
to press *Merge*. You read the post the agent drafted and it is right: someone still has
to publish it. That last step is the one the board has always left to a human — and it is
the one part of a ticket that is pure mechanics.

*Validated* is where you hand it over. You move the ticket one column to the right, and the
daemon — told at once — does the last thing the ticket needs:

```
the board                 Ponos                               what happens

In review     ──────▶     you read it. Good?
    │
    └─ yes ──▶ Validated  ─┬─ the ticket has a pull request
                           │      gh pr merge --squash              ──▶  it is in
                           │
                           └─ it has none: a post, a mail, an announcement
                                  a session, told to publish what the
                                  ticket already holds                ──▶  it is out
Done          ◀───────────  and only then
```

Validating is a validation of the commit you read. The runner notes the pull request's head
when the ticket goes to *In review* (and again after every push it makes itself: a rebase, a
conflict resolution, a CI repair). If the pull request has received another commit by the
time you validate, it is **not merged**: the ticket goes back to *In review* with a comment
naming both commits, and the new one is the one to read. A red or still-running CI blocks the
merge too. A ticket with no recorded commit — it reached review before this was kept — is
merged as it always was.

**A pull request** is merged with `gh`, the way `merge_method` says — `squash` by default,
`merge` or `rebase` if that is your repository's habit. One that has fallen behind or
conflicts with its base is replayed and, if need be, resolved first — see *Ten tickets on
one repository* above. One that GitHub refuses for anything else — a check still red, a
review still required — puts the ticket in *Blocked* with GitHub's own wording in a
comment, because that wording is the answer. One already merged
by hand meanwhile just moves to *Done*. One closed without merging is a question,
not a merge: *Blocked*, and the ticket says so.

**A ticket with no pull request** is the other half, and the interesting one. The work
already exists — an earlier run wrote it under « What was done », and you have just read
it — so a
session is started with one instruction: *publish this, do not rewrite it*. What
publishing means comes from the ticket itself: post it to that account, send it to that
list, put it on that page. It uses the tools the machine actually has (an MCP server, a
CLI, an API key in its environment) and, where it has none for the job, it says so and
stops rather than improvising — the ticket lands in *Blocked* with what is missing. Then
*Done*, with a comment saying where the thing went.

That second road is for tickets that have no repository — and for every ticket whose
`Type` took it off one, a *Publication* first of all: [prepared in review, published once
validated](board.md#the-type-of-a-ticket). A ticket **on a repository** with no pull request and no
such type has nothing to merge and nothing on its page to publish, so it is not guessed at
either: it goes to *Blocked* asking where its pull request went.

So the board reads end to end: *Ready* is you asking for the work, *Validated* is you
accepting it, and *Done* means it is actually out in the world rather than merely
finished. Between the two, the runner does the typing.

Five things are worth knowing:

- **the column is yours to use.** Never moving a ticket to *Validated* is everything as
  it was — you merge by hand, and *In review* → *Done* stays yours;
- **it is claimed like any other work.** A ticket being published moves to *In progress*
  while its session runs, so a second machine watching the same board cannot post the same
  thing twice. And a run that dies mid-publication does **not** put that ticket back in the
  queue: it may have posted seconds before dying, so it comes back as *Blocked* asking
  whether it went out, and one click on *Validated* tries again;
- **it comes before the queue, and never one at a time.** A publication takes the next
  free place before any ready ticket — a ticket you have accepted comes before one nobody
  has read. Publications run side by side under
  `max_concurrent`, so four of them cost one session's wait rather than four;
- **and it never waits for what is in progress.** The column is read the moment a ticket
  is moved there, and again every `interval_seconds`, whether or not a place is free: a
  pull request you validate at 14:20 is merged at 14:20 — a merge is two `gh` calls and
  costs no place at all — and a publication takes the next place that frees, ahead of
  the ready column. A validated ticket therefore never sits behind a two-hour session it
  has nothing to do with;
- **a date on the ticket still holds.** `Scheduled` says "not before this moment"
  wherever it is written, so a validated ticket dated Thursday is merged or published on
  Thursday rather than at once. It is what makes the column a schedule and not
  just a *go*: you accept the post when you have read it, and it goes out when it should.
  `ponos list` shows those alongside the ready tickets that are waiting, and `ponos
  status` lists them with why each waits;
- **it is never guessed at.** The runner acts on that column and on nothing else: no
  ticket is merged or published because a session felt sure of itself — only because you
  moved it, or said [*Review: never*](#review-validated-without-waiting-for-you) for its
  type beforehand. And
  `ponos run --dry-run` says what it *would* merge or publish without touching
  anything — this is the one gesture worth rehearsing.

## Review: validated without waiting for you

For some types of ticket the review stopped earning its keep: you validate every pull
request of a project you trust, or every post of an account that only relays. The console
asks it as a question — do you review the work before it is validated? — under the name
**Review** (*Relecture* in French), and the code, the file and the API keep the older name,
*Force validated*. One switch per type — **Code**, **Writing**, **External action**,
**Publication** — in the console's *Settings › Review*, or `force_validated = ["<type>"]`
under `[runner]`, makes that gesture in advance: switched on, that type is never reviewed.
All four are off by default, and nothing changes until you switch one on.

Ticked, a ticket of that type no longer stops in *In review*: as soon as its session has
succeeded, the runner does what moving it to *Validated* would have set off, then moves it
to *Done*. Its report says so, and says whose decision it was — *Validated automatically
(Force validated: Code) — the global setting*, *— the project's setting* or *— the ticket's setting*.

**Project by project.** The four switches above are every project's, until a project has
its own: on its page in the console, the *Settings* tab has *Its own review setting*.
Off — the default — the project follows the global switches, shown there read only with a
link to change them. On, it gets the same four switches of its own, started from what the
global ones said, and they are what its tickets follow, even where they contradict the
global ones — merging unread on a project of your own, every pull request read on a
client's, whatever `config.toml` says. They are kept in the runner's local database
(`ponos.db`), not on the board, and survive a restart; *Settings › Review*
names the projects that have their own, and so does `ponos doctor`.

**Ticket by ticket.** A ticket follows its project by default: its project's switches when
the project has its own, the global ones otherwise. In the ticket itself — the *Review* field of
the *New ticket* dialog, the same row among the ticket's facts (in the rail of its view, or
under *Details*), the
`validation` field of `POST /api/tickets` (and `POST /api/tickets/<id>/validation` to change
it), the `validation` argument of the MCP's `create_task` — it can be set to **Never**
(*Jamais*, `forced`: validated as soon as the session succeeds) or **Always** (*Toujours*,
`free`: waits in *In review* for you even where the project or the global setting says
never); **As the project** (*Selon le projet*, empty or `inherit`) hands it back. The order is
ticket, then project, then global, and it only concerns the ticket's own type. The ticket's
page shows what *As the project* amounts to, and its source. The word is read when the validation
is decided, so one changed during the session counts; it can no longer be changed once the
ticket is done. It lives in `ponos.db` with the ticket, not on the board. The ticket that
repairs a red base is validated whatever any of them says.

- **Code** — the pull request is opened, its CI waited for (at most
  `checks_timeout_minutes`, only on a repository with workflows; a red check is run again
  once, and one the base fails too does not hold the merge back), then merged with
  `merge_method`, as a validated one is. A merge that is only *not yet* goes to
  *Validated* instead: a branch another ticket overtook while its CI ran (behind its base,
  or in conflict with it — GitHub is not even asked when it already says so), or a CI
  still running when `checks_timeout_minutes` runs out. The daemon then merges it the way it
  merges any validated ticket — replaying the branch, resolving the conflict — without
  holding a session's place meanwhile, and the report says the merge was postponed and
  why. A merge that is a question — a check red on this pull request only, a review or a
  rule of the branch — is **not** done: it stays in *In review*, with the refusal in its
  report and on its card, and you take it from there as before. So does every refusal on
  a board with no *Validated* column;
- **Publication** — what the session prepared is published straight away by the
  publishing session, in the same place. Under the credit reserve it goes to *Validated*
  instead, and it is published once the credit is back;
- **Writing** and **External action** already end in *Done*, with nothing left to
  validate: their boxes are there for symmetry, and change nothing today.

Two guards hold whatever is ticked: a ticket whose session failed, was blocked or ran out
of credit is never validated, and the option only applies to tickets run after it is
switched on — a ticket already in *In review* stays there until you move it. Neither guard
is a project's to lift: its own switches only decide what the global ones would have.
`ponos doctor` says which types are forced.

---

## A ticket that comes from a tool: incoming triggers

A ticket is born of a person, of a schedule, of an idea or of *Repair main*. An error in
production, a CI that breaks on a followed repository, an alert: nobody turns it into a ticket
until somebody reads it. An **incoming trigger** is an address a tool calls — Sentry, GitHub
Actions, PagerDuty, anything that posts JSON — and a ticket is born.

Make one in **Settings → Triggers**: a name, the tool (a preset, or *any webhook*), the project
the tickets are born in, the status they arrive in (**Draft** by default, **Ready** if you
choose), a priority, a ceiling of tickets an hour, and a title and a brief template. The page
then shows the address, **once**:

```
POST https://<your console>/api/hooks/<key>
```

Paste it in the tool. The key is the whole lock — Sentry and GitHub send nothing else — so it is
kept as a SHA-256 digest only, never written in the journal (`/api/hooks/…`), and revoked from the
same page: from then on the address answers `404`, like a route that does not exist.

```sh
curl -X POST "$CONSOLE/api/hooks/$KEY" -H 'Content-Type: application/json' -d @issue-created.json
# 201 {"ticket": "…", "status": "draft"}   → a draft on the right project, with the error's link
# 200 {"duplicate": true, "ticket": "…"}   → the same event again: no second ticket
# 200 {"ignored": true}                    → an event the preset does not turn into a ticket
# 429 + Retry-After                        → the ceiling of tickets an hour is reached
# 404                                      → unknown or revoked key
```

**Templates.** `{{event.data.issue.title}}` is the value at that path of the JSON received
(`event.` is the body; a number indexes a list: `event.items.0.name`). `{{a | b}}` takes the first
path that is filled in. A missing value is empty, and a bullet line (`- Link : …`) left empty is
dropped. Nothing else is evaluated, and what the JSON holds is never read as a template.

**Presets.**

| Preset | Turns into a ticket | Event id |
| --- | --- | --- |
| Sentry | an issue **created** (`action: created`, Internal Integration webhook); resolved, assigned… are ignored | `data.issue.id` |
| GitHub | a `workflow_run` **completed with `failure` on the repository's default branch**; `ping`, successes and other branches are ignored | `workflow_run.id` and its `run_attempt` |
| Any webhook | every call; title from `title`/`message`/`name`, link from `url`/`link`/`html_url` | `id` or `event_id` |

**No duplicates, no flood.** An event's identifier — the preset's, or the SHA-256 of the body when
the JSON has none — creates one ticket per key: sending it twice, or a tool re-delivering, answers
`200 duplicate`. Each key makes at most the ceiling of tickets an hour (10 by default); an event
refused for that is not remembered, and is accepted by the next delivery with room.

**Draft or Ready.** What a tool sends is text anybody may have caused — the title of an error, the
message of a commit. A Draft waits for you to read it; a trigger that arrives in *Ready* starts a
session at once on that text. Choose it for a source you trust.

**Behind Tailscale Funnel.** `/api/hooks` is the fourth public path `ponos tailscale` publishes,
beside `/mcp`, `/oauth` and `/.well-known`: a tool on the Internet can call it, and still reaches
nothing else of the console. A wrong key is waited for by address, apart from the sign-in's count.

---

## Workflows: prompts chained into tickets

**Workflows** (in the menu, under *More* on a phone) is a graph of prompts you draw once and
launch as often as you like. A workflow has a name, a project and a graph made of three
kinds of nodes, and nothing else:

- **Prompt** — a title and a text: the mission of one ticket — and, when you choose them,
  [what that ticket is born with](#what-a-steps-ticket-is-born-with);
- **If** — a condition, with a *Yes* and a *No* output;
- **Switch** — a question, with the outputs you name and a *Default* one.

**The page lists them as cards.** Each shows the workflow's icon and color, what it is for in a
line, its graph in small, and, at the bottom, its last eight executions — finished, stopped on a
failure, stopped by hand or in progress — with the date of the latest and the schedules that
launch it. The card opens the workflow, and **Launch** stays on it. Its **⋯** menu holds the
rest: *Edit*, *Duplicate* and *Delete*. The search reads the name, the line, the project and the
titles of the steps; beside it, the list is read one project at a time.

**A new workflow starts blank, or from a model**, and so does the first one, on the page while it
is empty:

- **Write, then review** — a first draft, then a second look that corrects it;
- **Diagnose, then fix** — looks for a cause, fixes it when it is proven, and says what is
  missing when it is not;
- **Sort a request** — reads it and sends it to a fix, a specification, an answer or a question
  back;
- **Plan, build, document** — a plan, then the code, then its documentation.

Choose the project, and a model is launched as it is. Launched from a ticket, it works on what
that ticket hands it; launched by hand, its first step finds something to do in the project. None
of them sends or publishes anything. Opening a model writes nothing until you press **Save** or
**Launch**, and what you save is yours to change: nothing ties it to the model any more.

**Duplicate** copies a workflow with its project, its look and the settings of its steps, under
the name *… (copy)*, and opens the copy. The executions stay with the original, and no schedule
launches the copy.

The graph is drawn or listed as steps (the list comes first on a phone), and saved with the
name and the project. It may be saved unfinished. **Launch** is where it must be whole: at
least one node and at most **20**, a text in each, **no loop**, and **a single first node**
(the only one nothing links to). An output that leads nowhere is allowed: that branch ends
there. What keeps it from being launched is counted in the page's bar before you press
anything: open the count, choose a line, and the node it is about opens. What is only worth a
look — an output that leads nowhere — is listed apart, and stops nothing.

**A node opens in a window beside the graph**, as a schedule does, or over the whole screen on a
phone. The graph stays in use: another node you click takes its place in the same window, and
the arrows at the top, or ↑ and ↓, go from step to step. The window holds the node's icon and
title, its text, its outputs, then the settings of its ticket; *Duplicate* and *Delete* are at
its top. Nothing typed is lost by closing it or going to another node: it all stays in the
draft, *Undo* goes back over it, and the bar says whether it is saved. The open node is in the
address, so a link opens the same one, and *Back* closes it. Reading a workflow is the same
page, with nothing in it to change.

**An icon and a color** can be given to any node, whatever its type, at the top of its window:
the icons are arranged by theme, the emojis beside them, and the search answers in French and in
English. An emoji can be pasted there too. The workflow has its own, chosen the same way from the
button before its name, and under the name a line of up to 200 characters to say what it is for:
both are optional, and are what its card shows. Left alone, a prompt wears the icon of its ticket's
type, and a condition or a switch its own. They change nothing of what runs; an execution keeps
the ones the workflow had when it was launched. The foot of a prompt says in small the model,
the effort and the review you chose for it.

**There is no second engine.** Each prompt node becomes an ordinary ticket, created in
*Ready* only when its turn comes, so it takes a place, spends under the same budgets, runs
with the same permissions, is validated and retried like any other. The next node waits for
it to be **Done** — a code ticket, once its pull request is merged. The result of the
ticket is handed to the next one in its mission, quoted and announced as data to use, not as
instructions.

<a id="what-a-steps-ticket-is-born-with"></a>**What a step's ticket is born with.** At the
foot of its window, a prompt has four settings, the ones of
[a schedule](#what-comes-back-on-its-own). All are optional: left empty, the ticket is born as
any other.

- **Type** — empty, it is guessed before the ticket runs, which may block it on a question
  when the guess is unsure; chosen, it is never classified again;
- **Model** — empty, the runner's;
- **Effort** — empty, the default;
- **Review** — *Never* validates the ticket as soon as its session succeeds, *Always* waits
  for your review, *As the project* follows the project's setting.

As with a schedule, a workflow gives neither Fable (its ticket runs on Opus) nor the maximum
effort (it is written as very high): those are chosen on a ticket, by a person. A schedule
that launches a workflow lends it none of its own settings: each step says its own.

An **If** or a **Switch** is no ticket: the light model (the one that classifies) is asked,
with no tool at all, which of the declared outputs applies, and why. The reason is kept and
shown. An answer that names none of the outputs **stops the execution** rather than being
guessed at; a model that cannot be reached is asked again, three times in all. The question
waits while Ponos is paused or out of credit. A branch not taken is marked **Skipped**, and
so is what only it led to; where two branches meet, the node runs once, with the result of
the one taken.

Launching takes **a frozen copy of the graph**: editing the workflow changes nothing of what
runs.

**The page of an execution** is that graph, over the whole page. Each node says where it stands,
how long it took and what it cost; the way followed stands out, the branch left aside is dimmed,
and the node at work has a halo that beats softly. Above it: how many steps are done, the total
time and cost, and what launched it — a person, a ticket or a schedule. On a phone, the same
steps are one list. It all moves by itself, as the board does, with nothing to reload.

- A ticket **blocked** (a question, a failure), **in review** or set aside: the execution
  waits for you. Its node turns the color of a warning and stops beating, and a line under the
  title says what is expected of you, with **Open the step**.
- A ticket that is only waiting for a free place is *In line*: nobody has anything to do.
- A ticket **cancelled** or **deleted**: the execution stops, and says which.
- **Stop the execution** creates no further ticket. A ticket already made goes on — cancel it
  from its own page if it should not.

**A step opens in the same window as in the editor**, from its node. A prompt shows what it was
asked, what the steps before handed to it, the result of its ticket, and a link to that ticket;
when it waits for you, a button leads to where you answer or review. An *If* or a *Switch* shows
the output it chose, and why. The time and the cost of the steps of an execution launched before
this page existed are partly unknown: nobody had kept them.

<a id="resuming-an-execution"></a>**Resuming an execution.** When an execution failed or was
stopped, **Resume** takes it up again where it ended, and **Resume at this step**, in the window
of any step it reached, from further back. A new execution starts on the frozen graph of the old
one: it keeps the results of the steps before, and runs again the step you chose and what follows
it. The old one stays as it ended, and each links to the other. Three things to know:

- **a step that runs again does it all again.** A message it already sent is sent a second time, a
  publication is published twice. The page lists the steps that will run again before you confirm,
  and names those whose ticket is an external action or a publication;
- it is the frozen graph that runs: to change a text first, edit the workflow and launch it anew;
- after a stop, the ticket that was under way goes on by itself. If it has ended well since, its
  result is kept, and the execution resumes at the step after it.

An execution still going is not resumed: stop it first. One that went to its end is launched
again instead. The kept steps are marked *Kept*, and their cost is not counted a second time.

Executions are kept in `ponos.db`: the daemon picks them up where they were after a restart,
and nothing moves while it is off. Deleting a workflow removes its executions, not their
tickets; it is refused while one is running. Neither workflows nor their executions are part
of the export (*Settings › Transfer*) yet.

<a id="workflows-from-the-assistant"></a>**The assistant writes them too.** Ask for one in a conversation — *“make a workflow that
does A, then B if…, otherwise C”* — and it appears as a card under the answer, which opens it on this
page, to change or launch like any other. What it can do, and what it cannot, is with
[the tools of the MCP server](console.md#what-claude-can-do-with-it).

Besides that button, three things launch a workflow — and no trigger or status change does,
nor another workflow:

- **a ticket**: *Launch a workflow* on its page hands **its mission and its result** to the
  first node, quoted as the result of an earlier step is. If the workflow starts with an
  *If* or a *Switch*, the question is answered on them, and the first prompt it leads to
  receives them. The ticket lists the executions launched from it, and each execution
  links back to the ticket;
- **a schedule** set to launch a workflow rather than make a ticket — see
  [What comes back on its own](#what-comes-back-on-its-own);
- **the assistant**, or another MCP client allowed to write, once it has shown you what the
  workflow would create and cost, and you said yes.

---

## What comes back on its own

A ticket leaves once: you write it, you move it to *Ready*, it runs, it ends in *Done*.
Everything that **recurs** — Monday's dependency review, the report on the first of the
month, the weekly digest — is retyped by hand, or is not done at all.

The parti pris is what keeps the rest simple: no second execution engine beside the
runner, only **one more source of tickets**. A *schedule* is a row of the board's schedules
that describes a ticket and how often it is born. When its moment comes, the runner
creates that ticket in the ready column — and from there on, everything is the code that
already existed. Same column, same queue, same session, same pull request. The schedule
only presses the button for you.

A row is the recipe. `Cadence` (Hourly, Daily, Weekly, Monthly), `At` (the hour, written
`09:00`), `Day` (Monday, or 1 to 31), and the `Active` tick that turns it on. Whatever
`Project`, `Model`, `Effort`, `Priority`, `Type` and `Sous-type` it carries, the ticket it makes
carries too — and the **body of the schedule's page is the brief**, copied into each
ticket, so the ticket reads on its own and its history shows what was asked for that day.
A ticket born with a `Type` is never classified: set it to *Code* on a schedule whose
tickets are code, or a long, well-written brief may well read as *Writing*. A schedule
with no `Type` whose project declares a repository makes *Code* tickets rather than leave
them to the classifier. A schedule also chooses the
[*Review*](#review-validated-without-waiting-for-you) of its tickets — *As the project* (the
default: the project's setting), *Never* or *Always*, in the `Validation` column and the
schedule's form — written on each ticket as it is born; the tickets already born keep theirs. Three columns
are the runner's to write: `Next`, `Last`, and `Last ticket`.

```
Schedules                 Ponos                               Tickets

Active ✓, Next ≤ now ────▶ recur()
                            │
                            ├─ the last occurrence is still open? ──▶ skipped, and said
                            │
                            ├─ writes Next and Last          ──▶ the occurrence is taken
                            │
                            └─ creates the ticket            ──▶ Ready — body copied,
                                                                 Project / Model / Effort / Priority
                                                                 Type / Sous-type / On
                                                                 │
                                 the queue, at the next look ◀────┘
```

`recur` sits between the validated column and the queue — before the queue on purpose, so
a ticket born at 09:00 is claimed at the very next look of the daemon.

**Two rules surprise people, and both of them are the point:**

- **catching up creates one occurrence, never the missed ones.** Machine off for three
  days, daemon stopped, laptop shut: waking up gives you one ticket for the occurrence
  that is due, not twelve. `Next` is recomputed *from now*, never by stacking up what was
  lost. This is anacron, not cron — turning a laptop back on must not set off an
  avalanche of sessions;
- **an occurrence that is still open blocks the next one, and the daemon says so.** While
  the ticket in `Last ticket` is neither *Done*, *Blocked* nor *Cancelled* — so still ready,
  running, in review or validated — no second ticket is made. `Next` moves on regardless.
  Without that, one schedule whose ticket waits for its review fills the board with twenty
  copies of itself. A blocked occurrence is not waited for: the next one is a fresh try.

Three smaller ones, in the same spirit. **A schedule written this minute does not fire
this minute:** an empty `Next` is computed and written, and nothing is born — creating a
"Weekly / Monday" row on a Tuesday should not start a session on the spot. **The
occurrence is taken before it is acted on:** `Next` and `Last` are written first and the
ticket second, so a crash between the two loses one occurrence rather than making two —
and a second runner on another machine reads a `Next` that has already moved and does
nothing. **A schedule nobody can read holds nobody up:** an unknown cadence, an
unreadable hour, an absurd day, and that row is skipped while the others go on;
`ponos doctor` is where it is named.

**A schedule may launch a [workflow](#workflows-prompts-chained-into-tickets) instead.** Its
form asks what it *Launches*: *A ticket* — the default, and what every schedule written before
does — or *A workflow*, in the `Workflow` column. It then carries only a name, a cadence and
the workflow: the project is the workflow's, and each node's ticket is born as a workflow's
tickets are. The previous occurrence is its **execution**, held to the same rule: while it is
running, no second one is launched — unless all it waits on is blocked tickets. A workflow
that was deleted launches nothing, and the schedule's runs say so.

```bash
ponos schedules                          # what repeats, and when it next happens
ponos schedules --run "Revue des dépendances"   # now, without waiting for Monday
ponos list                               # the whole calendar: tickets and births
```

The same calendar is a page of the web console — *Schedules* in the menu,
`/?view=console/schedules/list` — which is where you look at it from a phone, and where a
row is written and turned off. See
[The web console](console.md#the-web-console).

Everything here is optional. A board with no schedule has nothing that repeats, `doctor`
is green on it, and nothing about it runs differently — and `runner.schedule = false` turns
the whole thing off without a single row being unticked.
