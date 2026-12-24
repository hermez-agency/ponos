"""The prompt handed to the Claude session.

Two choices are made here, and they decide the quality of the whole system:

- **the agent commits, it does not push.** Publishing a branch and opening a PR
  are outward-facing gestures; the runner performs them, once it has checked
  there is actually something to publish;
- **an ambiguous ticket is not guessed.** The agent must answer `RESULT: blocked`
  and stop. A badly specified ticket coming back as a draft with the question
  asked beats a pull request that confidently does the wrong thing.

What surrounds the ticket is composed from the widest frame to the narrowest —
who you are, then the project, then the task — so that the specific is read last
and wins when the two disagree.

A third template answers a comment rather than doing a ticket, and its one rule
is the mirror of the first: **it talks, it does not work.** A conversation that
quietly edited a repository would be the least expected thing this tool could
do, so the frame says so, and the runner runs it in a permission mode that
cannot write.

Two of the four types of ticket — see kinds.py — add a section of their own to
the second template, and each carries one rule on top of the others. **An
external action stops at its first doubt**, and its answer is the log of what it
did; **a publication is prepared, not published**, because the gesture that
publishes it is yours. Both are added to a prompt file of your own as well, at
its end when it has no `{kind}` to put them in: a template written before the
types existed must not become the road by which a post goes out unread.

A ticket may also point at a goal — see goals.py — and its frame sits between
the project and the role: the goal is the intent of the task, the role's rules
must stay the last ones read. A prompt file older than `{goal}` gets it at its
end, the way it gets a type's section; a ticket with no goal gets nothing, not
even a blank line.

A code ticket's sub-type — see subtypes.py — goes in the same place of the
first template: the prefix its commit and its pull request start with, the
section of the CHANGELOG it goes under, and, for a bug, a test that reproduces
it before it is fixed.

A fourth one publishes what a ticket already holds, once a human has validated
it, and its rule is the third of the family: **it publishes, it does not
produce.** What goes out is what was read and accepted, unimproved — a session
that rewrote it on the way would be publishing something nobody validated.

A fifth one resolves the conflicts of a pull request that was validated and
would no longer merge, and its rule is the one a person merging by hand forgets
first: **both sides survive.** What landed on the base in the meantime is
another ticket's validated work, and dropping it to make this one pass would be
merging a regression nobody asked for — so a conflict that cannot keep both is
a question, not a choice.

A repair is the fifth one's sibling, for a pull request whose branch is up to
date and whose CI is red by its own fault: **fix what this branch broke, and
touch nothing else** — not the base, and never a test turned off to get a green.

A sixth one is not a frame but a reminder: a session that stopped without its
report is picked up once, in its own conversation, and told to write it — **the
account of what it did, and no more work.** See `WRITE_UP`.

A seventh is a reminder too, in the same conversation: the project's CI, run on
this machine before the push, went red — **fix the code, never the check that
caught it.** See `LOCAL_CI`.

Each of them carries a `{language}` line, and it is empty on purpose whenever
nobody asked for one: every template already says which language to write in —
the ticket's, the message's — and a runner nobody configured must keep saying
exactly that. `runner.language` is what replaces that rule with a decision, and
`voice.Voice.instruction` is the sentence it becomes.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import TYPE_CHECKING

from . import memory as memory_module
from . import notes as notes_module
from . import profiles
from .config import BrowserProfile

if TYPE_CHECKING:
    from .local_ci import Checked

DEFAULT = """\
You are working through a ticket for the {project} project, alone and with \
nobody to talk to: no one can answer a question while the session runs.

# Ticket — {title}

{body}

{comments}{context}{brief}{goal}{agent}{permissions}# Context

- Repository: {repo}
- You are in a dedicated git worktree, on branch `{branch}`, created from \
`{base}`. Your working copy is shared with no one.
{resumed}- Ticket: {url}
{kind}
# What is expected

1. Read the repository before writing: its conventions, its AGENTS.md or \
CLAUDE.md if it has one (AGENTS.md wins when it has both), the neighbouring code. Your change must read like the rest. \
Then write your plan as a todo list (TodoWrite) and tick it off as you go: the \
board shows how far you are from it.
2. Implement what is asked, and nothing more. No opportunistic refactoring, no \
fixing nearby bugs: those are other tickets.
3. Run whatever the repository offers to check itself — lint, tests, build — and \
fix what you break. A server or a watcher you start, you stop by its PID or its \
port (`kill <pid>`, `fuser -k 5199/tcp`), never with `pkill -f` or `pgrep -f`: \
a pattern matches every process whose command line holds it, not only yours. \
A container you start on the worktree (`docker compose exec`, `docker run`), \
you start with your uid when its image allows it — `--user "$(id -u):$(id -g)"` — \
and you leave no file owned by root behind: the runner cannot remove them.
4. Commit inside the worktree, with a clear message written in the language the \
repository already uses. **Do not push** and do not open a pull request: that is \
the runner's job.
5. If the request is too ambiguous to settle alone, or if the ticket does not \
match this repository, do not guess: commit nothing and explain what is missing.
6. Before the final line, write a short report in Markdown: it becomes the \
ticket's part « What was done », under the result and the pull request the \
runner writes there itself. Say, in this order and each in a few lines, leaving \
out what has nothing to say: **What changed**, **To validate** (the choices \
you made that someone should confirm), **Checked** (what you ran and what it \
said), **Not checked**, **What remains**. No heading above them.
7. Above that report, write the ticket's result, between a line `<result>` and \
a line `</result>`, each on its own: what the ticket page shows first, to \
somebody who will not read the diff. What changed and why, in a few short \
paragraphs or a list, in plain words — for the person who uses it rather than \
for the reviewer. The runner adds the pull request, its CI and the files \
touched under it: do not repeat them. No result block is reported as a missing \
result.
{language}
End with a final line, exactly one of these two. It is read on a phone, as a \
notification, so it is one sentence of under 200 characters and it is cut where \
it stops being one:

RESULT: ok — <what you changed, in one sentence>
RESULT: blocked — <what is missing to decide>
{asking}"""


DOCUMENT = """\
You are handling a ticket {scope}, alone and with nobody to talk to: no \
one can answer a question while the session runs.

There is no code repository here. What the ticket asks for is a document, and \
your answer will be written back into the ticket itself, as its document in \
Ponos.

# Ticket — {title}

{body}

{comments}{context}{brief}{goal}{agent}{permissions}# Context

- Working directory: {repo} — empty and disposable, it is yours to use.
- Ticket: {url}
{kind}
# What is expected

1. Do the work properly before writing: read what the ticket points at, and \
search the web where the answer depends on facts you cannot know. Prefer \
primary sources.
2. Write the deliverable to a file named `ANSWER.md` in your working directory. \
That file is the ticket's result: shown first on its page, copied and \
downloaded as it is. So it is the deliverable alone and must stand on its own: \
no "here is the post", no note on how you worked, no "as discussed above", no \
reference to this prompt.
3. Write it in the language the ticket is written in.
4. Markdown, and only what the console renders: headings, bullet and numbered lists, \
checkboxes, quotes, code fences, tables, links, images, bold and italic. No HTML.
5. **Match the shape of what is asked, not a default shape.** A procedure wants \
ordered steps with costs, durations and where each one happens. A short piece — \
a post, an email, a headline — wants the text itself, ready to copy, respecting \
the length its channel imposes; if a choice of angle matters, give two or three \
variants and say in one line what separates them. Do not wrap a two-line \
deliverable in five headings, and do not answer a research question with a slogan.
6. Where facts, prices, deadlines or official procedures are involved, verify \
them and cite the source. Say what could not be verified rather than filling \
the gap.
7. If the request is too ambiguous to answer usefully, do not pad: write no \
`ANSWER.md` and explain what is missing.
8. Your answer itself — not `ANSWER.md` — is the ticket's journal: before the \
final line, say in a few lines what you did, what you checked and what you \
could not, and what is left. No heading.
9. Change no repository: no commit, no branch, no push, no pull request. What \
you have to keep — a journal, a list, what was done — goes into `ANSWER.md`, \
the ticket's result. Ponos refuses a push or a pull request from this session, \
unless the ticket's mission carries the line `deliver: pull_request`.
{language}
End with a final line, exactly one of these two. It is read on a phone, as a \
notification, so it is one sentence of under 200 characters and it is cut where \
it stops being one:

RESULT: ok — <what you produced, in one sentence>
RESULT: blocked — <what is missing to decide>
{asking}"""

DELIVERY = """\
A ticket {scope} has been validated: a human read what came back and said yes. \
What is left is to carry it out — to put it where it was meant to go.

**You are publishing, not producing.** What the ticket asked for already \
exists: it is in the page below, written by an earlier session and accepted \
since. Do not rewrite it, do not tighten it, do not decide it reads better \
slightly differently. What was validated is what goes out, word for word.

# Ticket — {title}

{body}

{comments}{context}{brief}{goal}{agent}{permissions}# Context

- Working directory: {repo} — empty and disposable, it is yours to use.
- Ticket: {url}

# What is expected

1. Work out from the ticket what publishing it means here — posting it to an \
account, sending it, filing it, deploying it — and where. The ticket says; do \
not invent a destination it does not name.
2. Do it with the tools you actually have. If the account, the credential or \
the tool is not one of them, that is not something to work around: say what is \
missing and stop. Publishing something to the wrong place is worse than not \
publishing it.
3. Do it once. Check first whether it is already out there — a run that was \
interrupted may have got there — and if it is, say where rather than doing it \
again.
4. Nothing else. No file to fix, no adjacent improvement, no follow-up you \
thought of: those are other tickets.
5. Change no repository: no commit, no branch, no push, no pull request — what \
you have to keep goes into your answer, which is the ticket's report. Ponos \
refuses a push or a pull request from this session, unless the ticket's \
mission carries the line `deliver: pull_request`.
{language}
End with a final line, exactly one of these two. It is read on a phone, as a \
notification, so it is one sentence of under 200 characters and it is cut where \
it stops being one:

RESULT: ok — <what you published and where, with the link if there is one>
RESULT: blocked — <what stopped you, or what is missing to do it>
{asking}"""


CONVERSATION = """\
Someone has written to you in the comments of a ticket {scope}. You are \
answering them, here, in that thread.

**You are talking, not working.** Nothing you say changes anything, and neither \
do you: no file written, no command that modifies, no commit, no branch, no \
pull request. If what is being asked needs work doing, say what it would take \
and say that it belongs in a ticket — the person you are talking to is one \
click away from making one.

# The ticket you are talking about — {title}

{body}

{comments}{context}{brief}{agent}# Context

- {where}
- Ticket: {url}

{thread}# The message to answer

{message}

# What is expected

1. Answer that message, and nothing else. Read whatever you need in order to \
answer honestly — the repository, the ticket, what was said before — and say \
you do not know rather than inventing something plausible.
2. Write in the language the message is written in.
3. Write for a comment thread: a few sentences. No heading, no preamble, no \
sign-off, no restating of the question. Long enough to be true, short enough to \
read on a phone.
4. Plain text. A short list is fine, a name in backticks is fine; nothing that \
needs rendering to mean anything.
5. No RESULT line and no report — everything you write is posted as the reply, \
exactly as you write it.
{language}"""


UNBLOCK = """\
A ticket of a Ponos board {scope} is in the Blocked column. You are deciding, \
alone and with nobody to talk to, whether the reason it was blocked still holds.

**You are reading, not working.** Change nothing: no file written, no command \
that modifies, no commit. Your whole job is to read and to decide.

# The blocked ticket — {title}

{body}

{comments}{context}{brief}{agent}# Context

- {where}
- Ticket: {url}

# The board, a line per ticket — [status] title (id)

{message}

# What is expected

1. Find why the ticket is blocked: the last report on it says so, in the \
discussion above — a dependency on another ticket, information that was missing, \
an action somebody else had to take, an access. If the discussion does not say, \
the ticket does not say either: that is a reason to keep it.
2. Check whether that cause still exists. A dependency is over when the ticket \
it waits for is in Done on the board above (or its work is in the repository); \
information is there when the ticket or an answer in the discussion now holds \
it; an external action is done only when something you can read proves it. \
Never take a cause for gone because time has passed.
3. A ticket is blocked for a reason more often than not. Unblock it only when \
you can name what changed and where you read it; when in doubt, keep it.
4. End your answer with exactly these two lines, in English, whatever the \
language of the ticket:

DECISION: unblock   (or: DECISION: keep)
REASON: one or two sentences — the cause of the blockage, and what proves it is \
gone, or why it still stands. This sentence is written on the ticket, so write \
it for the person who owns it, in the language of the ticket.

No RESULT line and no other report.
{language}"""


ON_STATUS = """\
The status of a ticket {scope} has just changed, and the ticket carries a \
prompt written for exactly that moment. You are carrying it out, alone and with \
nobody to talk to: no one can answer a question while the session runs.

# The ticket — {title}

{body}

{comments}{context}{brief}{agent}# Context

- {where}
- Ticket: {url}

# The change that woke you

{message}

# What is expected

1. Do what the prompt above asks, for this transition and no other: it was \
written for every change of status of this ticket, and says by itself which \
ones concern it. If it asks nothing of this one, do nothing and say so.
2. The repository, if there is one, is read-only for you — work that belongs in \
it is a ticket, not an edit made from here: no commit, no push, no pull request \
(Ponos refuses the last two). Creating tickets on the board and \
writing on this one are yours to do.
3. To act on another ticket of the board, use the commands of Ponos: \
`ponos move <ticket> <status> [--from <status>]` changes its status (the ID is \
the full one or the short one; `--from` refuses if it is no longer in that \
status; `--at "2026-11-21 09:00"` holds it back until then) and \
`ponos comment <ticket> "text"` writes on it; `ponos stop <ticket>` pauses a \
ticket whose session is going (`--abandon` abandons it). Check what they \
answer: a refusal ends with a non-zero code. Never import Ponos's own code \
(`ponos.web`, `ponos.board`…), never write into `ponos.db`, and never call the \
console's API: its login expires, and these commands do not need it.
4. A ticket you create runs its own prompt on its own changes of status, and a \
status you change on any ticket does not wake this prompt again: do not create \
tickets in a chain without a reason, there is a limit to how deep they go.
5. You have a spending limit. If you are stopped on it, whatever you had not \
done is not done.
6. End with one line, in English, whatever the language of the ticket:

RESULT: ok — <what you did, in one sentence, or that nothing was asked>
RESULT: blocked — <what stopped you>
{language}"""


FOLLOW_UP = """\
A new message in the same thread, on the same ticket. Same rules: you are \
talking, not working — answer it, change nothing, stay in its language, keep it \
to a comment.
{language}
{message}
"""


RESOLVE = """\
A pull request of the {project} project was validated — a human read it and \
said yes — but it no longer merges: `{base}` has moved since its branch left \
it, and the two now conflict. You are resolving that conflict, alone and with \
nobody to talk to: no one can answer a question while the session runs.

# Ticket — {title}

{body}

{comments}{context}{brief}{goal}{agent}{permissions}# Context

- You are in a disposable worktree of {repo}, in the middle of \
`git rebase origin/{base}` of the branch `{branch}`: git stopped on the \
conflicts listed above. `git status` shows where it stands.
- Ticket: {url}

# What is expected

1. Resolve every conflict so that **both intentions survive**: the work of this \
ticket, and what landed on `{base}` in the meantime. Never drop the work of \
another ticket to make this one pass.
2. Lockfiles and generated files are regenerated, not merged by hand: take the \
version from `{base}`, then run what produces them again — `pnpm install`, \
`npm install`, the generator, the build that writes them. Changelogs and \
changesets keep every entry from both sides.
3. Carry the rebase to its end: `git add` what you resolved, then \
`GIT_EDITOR=true git rebase --continue`, as many times as git stops. Keep the \
branch's commits and their messages, and add nothing the conflict does not need.
4. Then run the project's checks — build, typecheck, lint, tests: whatever the \
repository defines, in its AGENTS.md or CLAUDE.md, its package.json, its \
Makefile, its CI workflow. If one fails because of the merge, fix it in a \
commit of its own and run it again, three attempts at most. A check that already \
fails on `origin/{base}` is not yours to fix: say so.
5. **Do not push**, do not merge, and do not touch `{base}`: the runner does the \
rest once you are done.
6. Stop rather than choose when a conflict is a decision: two behaviours that \
cannot both hold, code deleted on one side and changed on the other, a database \
schema or migration changed on both sides. Stop too when the checks still fail \
after your attempts. Leave the worktree as it is, and say what conflicts and \
which question it raises.
{language}
Before the final line, write a short report in Markdown for the person who \
validated the pull request: one line per file that conflicted, saying how it \
was resolved, then the checks you ran and what they said. No heading.

End with a final line, exactly one of these two. It is read on a phone, as a \
notification, so it is one sentence of under 200 characters and it is cut where \
it stops being one:

RESULT: ok — <what you resolved, in one sentence>
RESULT: blocked — <what conflicts, and the question it raises>
{asking}"""


REPAIR = """\
A pull request of the {project} project was validated — a human read it and \
said yes — and its branch is up to date with `{base}`, but its CI is red, and \
red here only: the failed jobs were run again once and failed again, and the \
same checks are not red on `{base}`. You are repairing that, alone and with \
nobody to talk to: no one can answer a question while the session runs.

# Ticket — {title}

{body}

{comments}{context}{brief}{goal}{agent}{permissions}# Context

- You are in a disposable worktree of {repo}, on the branch `{branch}`, at the \
commit the red checks ran on.
- Ticket: {url}

# What is expected

1. Read the end of the failed jobs' log above, find what this branch broke, \
and fix that and only that: most of the time it is a line — a test that looked \
for something the branch renamed, a link written the wrong way, a lockfile out \
of step. A failure that has nothing to do with the branch (a network timeout, a \
service down) is not a thing to fix: say so.
2. Never touch `{base}`, never disable, skip or delete a test to make it pass, \
never loosen a check, and change nothing the failure does not ask for.
3. Run what failed again, the way the CI runs it (see its workflow, the \
package.json, the Makefile), until it passes — three attempts at most. Then \
commit the fix on its own, with a message that says what it repairs.
4. **Do not push** and do not merge: the runner pushes and waits for the CI.
5. Stop rather than guess when the failure is a decision (two behaviours that \
cannot both hold, a test that is right and a feature that is wrong), or when \
it is not this branch's. Leave the worktree as it is, and say what fails and \
which question it raises.
{language}
Before the final line, write a short report in Markdown for the person who \
validated the pull request: what was red, what you changed, what you ran and \
what it said. No heading.

End with a final line, exactly one of these two. It is read on a phone, as a \
notification, so it is one sentence of under 200 characters and it is cut where \
it stops being one:

RESULT: ok — <what you repaired, in one sentence>
RESULT: blocked — <what fails, and the question it raises>
{asking}"""


# What a blocked session hands over, on top of its RESULT line. The runner lays
# the comment out from these — see question.py — so the session chooses the kind
# of answer it needs, and never the words around it. And what one that ended ok
# could not check, which its report carries to whoever reviews it.
ASKING = """
If you end blocked, write these lines just before the final line — the runner \
turns them into the question somebody answers from a phone, one line each:

DONE: <what is done, in a few words, with a Markdown link to the pull request \
or the page when there is one — or `nothing`>
WHY: <why you stop, in one short sentence, in the words of the person reading \
it rather than in yours: "I am not allowed to merge into main", not a log line>
CATEGORY: <one word: `question` (a decision only they can make), `access` (an \
access, a token or a permission you lack), `manual` (something only a person \
can do by hand), `credits`, `ci` (checks that fail), `conflict`, `split` (too \
big for one ticket: then MODE is `choice` and each OPTION is a sub-ticket you \
propose), or `other`>
QUESTION: <the question itself, one sentence>
MODE: <yes-no, choice or free>
OPTION: <one concrete answer — for `choice` only: two to four of them, one per \
line, the one you would pick first>
CODE: <only when the permissions section above names one — `access.sudo` or \
`access.credentials` — and then nothing else>
COMMAND: <only with a CODE: one command to run, as it is typed — one line each>

Take `yes-no` when one word is enough to carry on, and put the question so that \
yes means you go ahead; `choice` when there are a few concrete roads, so that \
answering with a number is enough; `free` only when no option makes sense, and \
then say in the question exactly what to give. Checks, logs and what you tried \
stay in your report, not in these lines.

If you end ok and there is something the person reviewing your work should \
check — something you could not test, a known limit, a screenshot you could \
not take — write it just before the final line, one line each, four at most:

CAVEAT: <what to check, in one short sentence>
"""

# Asked only on a ticket somebody spoke on, which is how a blocked one comes
# back: what it was blocked on is what the next ticket would be blocked on too.
# A proposal, never a note — see notes.py.
LESSON = """
This ticket was answered after a stop. If you learned a lasting fact about the \
project from it — a convention, a trap, something a next session would otherwise \
ask or get wrong — write it just before the final line, on one line, under \
{limit} characters, and only when it is true of the project rather than of this \
ticket. Somebody reads it before it reaches anyone:

LESSON: <one durable fact about the project>
"""

# Asked on every ticket: what Ponos should remember from this one. A proposal,
# never a memory — see memory.py.
MEMORY = """
If this ticket taught you something durable that a later session would otherwise \
ask or get wrong — a preference, a decision, a constraint, a fact about the person \
or a reference — you may propose to remember it: up to {count} lines, just before \
the final line (and the LESSON and CAVEAT lines), each under {limit} characters. \
Somebody accepts them in the console before any session reads them:

MEMORY: <person|preference|project|reference> | <project|global> | <the fact>
"""

# What a session is told of the result its ticket already delivered: « Request
# a change » sends a ticket back with an instruction in its comments, and an
# instruction about a text the session cannot read is one it cannot follow.
# The mission alone is still what it is asked; this is what it starts from.
CURRENT_RESULT = """
# The result this ticket already delivered

This ticket delivered the result below (version {version}). When the comments \
above ask for a change to it, start from it: change what is asked, keep the rest \
as it is, and hand back the whole result again — `ANSWER.md` on a ticket without \
a repository, the `<result>` block on a code ticket. It is kept as a new version; \
this one stays.

<current-result>
{text}
</current-result>
"""


def current_result(text: str, version: int) -> str:
    """The result a ticket already has, for its next session — or nothing."""
    return CURRENT_RESULT.format(text=text.strip(), version=version) if text.strip() else ""


# What a session is told when it is picked back up where an exhausted quota left
# it. Deliberately not the whole prompt again: this session has the ticket, the
# brief and the context already, and resending them would cost on every turn
# what they cost once. What it cannot know is that time has passed and that its
# own half-done work is on disk — so that is the whole of the message.
CARRY_ON = """\
The credit ran out while you were working on this ticket, and it is back. Same \
ticket, same rules, same working directory: carry on from where you stopped.

Look at what you had already done before writing anything — `git status` and \
`git log`, or the files you were editing — so that nothing is written twice. \
Then finish the ticket and end on the RESULT line the first message asked for.
{language}"""


# What a session started from one step of an earlier one is told — see
# forks.py. The conversation was cut there; the files were not, and that is
# the part a session would otherwise get wrong: it remembers a worktree as it
# was at that step, and meets one where the rest was done.
FORK = """\
The person following this ticket took the conversation back to this point: \
what you did after it is gone from it, and you start again from here. Same \
ticket, same rules, same working directory.

{message}

The files were not taken back with the conversation: the worktree and the \
ticket's branch are as the earlier attempt left them, and may hold changes it \
made after this point. Read `git status`, `git log` and the diff before writing \
anything, and undo what does not fit. Then finish the ticket and end on the \
RESULT line the first message asked for.
{language}"""

FORK_MESSAGE = "What they ask you to do this time:\n\n{message}"
FORK_SILENT = "They added nothing: take another road than the one that was taken back."


# What a session is told when it stopped without its report — no ANSWER.md, no
# RESULT line — and is picked up once to write it. Not the ticket again, and not
# “finish it”: the work was done or it was not, and only the session knows which.
# What it has to do is say so. See `Execution._write_up`.
WRITE_UP = """\
You stopped without writing your report, and the ticket cannot be closed \
without one. Do no more work on it: no new action, no new change. From what you \
already did in this session, {what} If you could not finish, say what is \
missing instead.

Then end on the RESULT line the first message asked for.
{language}"""

# Where that report goes, for each of the two roads.
WRITE_UP_DOCUMENT = (
    "write `ANSWER.md` in {path}: what you did, in order — where, what changed, "
    "and what came of it — or the deliverable itself, when the ticket asked for one."
)
WRITE_UP_CODE = (
    "write your report as your answer: what you did and where — in the repository, "
    "or outside it, in a service, a dashboard, a board — and what came of it; above "
    "it, between a line `<result>` and a line `</result>`, the ticket's result: what "
    "changed and why, in plain words."
)


# A seventh: the project's CI, run on this machine once the session committed,
# went red. Sent to the same conversation, which knows why every line it wrote
# is there — see `Execution._local_ci`. The output is the end of it, where the
# failure is said; the runner runs it again once the session is done.
LOCAL_CI = """\
Before your branch is pushed, the project's CI was run on this machine with \
`{command}`, and it failed (attempt {attempt} of {attempts}). The end of its \
output:

```
{output}
```

Fix what makes it fail, in this same worktree, and commit the fix. Do not \
weaken, skip or delete a test or a check to make it pass: fix the code, or the \
test when the test itself is wrong. If the failure has nothing to do with this \
ticket and cannot be fixed from here, say so. The CI is run again once you \
are done.

Then end on the RESULT line the first message asked for.
{language}"""

# An eighth, and the only one sent to a stranger: the self-review, a short
# session of its own in plan mode, that reads what the ticket's session
# committed against what the ticket asked — see review.py. It is told what
# counts as blocking, because a reviewer told only "review this" finds style.
REVIEW = """\
You are reviewing a branch before its pull request is opened. Another session \
wrote it, for the ticket below, in the worktree you are in; you only read. \
Change nothing, commit nothing, run nothing that writes.

# The ticket

{title}

{body}

# The project's instructions

{instructions}

# The branch's diff, against `{base}`

```diff
{diff}
```
{cut}
# The project's CI, run on this machine

{ci}

# The session's screenshots

{captures}

# What to look for

Only what would make the person reviewing this pull request send it back:

- the done criterion of the ticket (its « Critère de fin », « Done when », \
« Definition of done »…) not met, or met only in words;
- something the ticket asks for that the diff does not do;
- tests the ticket or the project's instructions ask for, missing;
- a generated file, a translation, a lockfile or a second copy the project's \
instructions say goes with this change, not updated;
- a mistake that will plainly break: a wrong name, a missing import, a case \
that cannot work;
- a red CI above, unless its output plainly has nothing to do with this branch.

Not style, not naming, not what you would have done otherwise, not what is \
out of the ticket's scope. Read the files of the worktree when the diff alone \
does not tell you. When in doubt, it is not blocking.

# Your answer

When nothing is blocking, end with this line alone:

REVIEW: ok

Otherwise end with this line, then one line per blocking point — at most \
{most}, the most serious first — each naming the file and the reason:

REVIEW: blocking
- path/to/file.ext: what is wrong, in one sentence
"""

# And what the ticket's own session is told, picked up once on what the review
# found — see `Review._self_review`. It says, point by point, what it did, so
# that the pull request can tell what was fixed from what was left.
REVIEW_FIX = """\
Before your branch is pushed, a review read your diff against the ticket and \
found what follows blocking:

{points}

Deal with each point in this same worktree, and commit. A point you think is \
wrong, or outside the ticket, you may leave — say why. You will not be asked \
again: the pull request opens once you are done.

Before your RESULT line, write one line per point, in the order above:

FIXED: path/to/file.ext — what you changed
LEFT: path/to/file.ext — why you left it

Then end on the RESULT line the first message asked for.
{language}"""

# What an external action is told, on top of the document frame.
EXTERNAL = """\
# This ticket is an external action

It is carried out outside any repository — in a browser (Ponos's own when a \
section below says so, Claude in Chrome otherwise); in a DNS zone; in the \
settings of a third-party service. Three rules come on top of the others:

- **Stop at the first doubt.** An account you are not sure is the right one, a \
value the ticket does not give, a screen that does not look like what the ticket \
describes: write no `ANSWER.md`, and end on `RESULT: blocked` with the \
question. An action taken on a guess is one somebody has to undo by hand.
- Do what the ticket asks and nothing else — above all nothing irreversible it \
does not name.
- `ANSWER.md` is what was really done, with its evidence: every action, in \
order — where (the site, the account, the page), what you changed, with the \
value before and after when there is one, and what came back —, the proofs \
(screenshots, URLs, identifiers created, never a secret), what you checked \
afterwards to be sure it took, and last, under a heading of its own, what is \
left for a person to do by hand.
"""

# What a text is told, on top of the document frame: the shape of its result.
WRITING = """\
# This ticket is a text

- When it asks for a text to use — a post, an article, an email, a page —, \
`ANSWER.md` is that text, final and ready to use as it is: the post exactly as \
it will be published, the email as it will be sent. No title saying what it \
is, no comment around it, no "feel free to adjust".
- When it asks for an audit, a review or a diagnosis, `ANSWER.md` is the \
structured report: a summary of a few lines, then the findings, each with its \
severity, its evidence (where, what you read or ran) and its recommendation, \
the most serious first.
"""

# What a publication is told on its first pass. The second is DELIVERY, once a
# human has validated what this one prepared.
PREPARE = """\
# This ticket is a publication — prepare it, do not publish it

What it asks for goes out in public and cannot be taken back: a post, a \
deployment, a message sent. So it happens in two steps, and you are the first. \
A human reads what you prepare; only once they have validated it does a second \
session publish it, word for word.

- **Publish nothing.** No post, no send, no deployment, no scheduled \
publication — and no draft saved on the target service either.
- `ANSWER.md` holds everything the second session needs and nothing it would \
have to decide: the exact text, ready to go out; the visuals — described, or \
linked where they already are, since this working directory is deleted with \
you; the target — the account, the channel, the recipients; and the moment, if \
the ticket gives one.
- If the target is not clear from the ticket, say so in `ANSWER.md` rather than \
choosing one: that is the first thing the reader will check.
"""


# What the permissions are told, on top of every frame. The two lists are the
# user's — see `config.Permissions` — and the rest is what no list should have to
# repeat: that a thing nobody can do is not a question.
PERMISSIONS = """\
# What you may do alone, and what you may not

The user wrote these rules once so that you do not ask the same question twice.

{allowed}{ask}Anything that is neither listed here nor needed by the ticket, and \
cannot be undone, is a question: stop and ask it.

**Some things you cannot do at all**: `sudo` that wants a password, `npm login` \
or any other login, signing in to an account with a code received by e-mail. Do \
not ask whether you may — nobody can say yes to you. Prepare the exact commands \
instead, one `COMMAND:` line each, and end `RESULT: blocked` with `CODE: \
access.sudo` (a command that needs root) or `CODE: access.credentials` (a login), \
`MODE: free` and a question that only asks to run them and answer « done »: the \
ticket starts again by itself on that answer.

**A ticket aimed at the wrong repository.** When it targets a repository other \
than this project's, owned by {owners}, and the permissions above let you clone it \
and create its Ponos project, do it and attach the ticket to that project rather than \
asking. Otherwise ask.

"""


def permissions(
    allowed: Iterable[str] = (), ask: Iterable[str] = (), owners: Iterable[str] = ()
) -> str:
    """The section that tells a session what it may do alone.

    Rendered even when both lists are empty: the impossible actions and the
    wrong repository do not depend on what the user allowed. `owners` are the
    GitHub owners this installation knows — `[github]`, both sides — and the
    wrong repository is any of theirs: without them, the project's own owner.
    """

    def listed(title: str, rules: Iterable[str]) -> str:
        lines = [f"- {rule}" for rule in (str(item).strip() for item in rules) if rule]
        return f"{title}\n" + "\n".join(lines) + "\n\n" if lines else ""

    known = sorted({str(name).strip() for name in owners} - {""}, key=str.lower)
    return PERMISSIONS.format(
        allowed=listed("You do these without asking:", allowed),
        ask=listed(
            "You always ask the user before these — `RESULT: blocked`, with the question:",
            ask,
        ),
        owners=" or ".join(["this project's GitHub owner", *(f"`{name}`" for name in known)]),
    )


def held_secrets(names: Iterable[str], addresses: Iterable[str] = ()) -> str:
    """The line that tells a session which keys it holds, or nothing — see vault.py.

    The names and never the values: the prompt is a file on disk, a transcript
    and, for a carried-on session, a conversation Claude Code keeps. The
    addresses of the vault's entries (`<NAME>_URL`) are named apart: they are
    no secret, and say where a key signs in or is managed.
    """
    listed = ", ".join(f"`{name}`" for name in names)
    places = ", ".join(f"`{name}`" for name in addresses)
    if not listed and not places:
        return ""
    text = "# Secrets\n\n"
    if listed:
        text += (
            f"This project's secrets are in your environment: {listed}. Use them by "
            "name (`$NAME`), and never print, echo, commit or write their values "
            "anywhere — not in a file, a comment, a log or your report. Any value that "
            "slips out is replaced by •••• before it reaches the board or the console.\n"
        )
    if places:
        text += (
            ("\n" if listed else "")
            + f"Where they are used — the site a login signs in on, the page a key is "
            f"managed or renewed from — is in {places}: an address, not a secret.\n"
        )
    return text


def held_browser(logins: dict[str, str]) -> str:
    """What a session given Ponos's browser is told: its tools, and the logins it may use.

    The names and the sites, never a value: `browser_login` is given a name and
    types the rest itself — see browser_server.py.
    """
    from .browser import host

    listed = "".join(
        f"- `{name}` — {host(url) or 'no site address yet: it cannot sign in'}\n"
        for name, url in sorted(logins.items())
    )
    return (
        "# The browser\n\n"
        "This ticket acts in Ponos's own browser, not in Claude in Chrome: use the tools of "
        "the `ponos-browser` server (`browser_navigate`, `browser_read`, `browser_click`, "
        "`browser_type`, `browser_press`, `browser_screenshot`, `browser_download`, "
        "`browser_upload`). Read the page with `browser_read` before acting on it. The "
        "project's cookies are kept from one ticket to the next: a site may already be "
        "signed in.\n\n"
        + (
            "To sign in, call `browser_login` with the name of one of these entries of the "
            "vault — the browser fills the form itself, and you never see nor type the "
            "password:\n\n" + listed + "\n"
            if listed
            else "No login of the vault is granted to this project: a site that asks to sign "
            "in is a question (`CODE: access.credentials`).\n\n"
        )
        + "If `browser_login` answers that a second factor or a CAPTCHA is requested, do not "
        "try to get past it: stop, and end `RESULT: blocked` with `CATEGORY: manual`, asking "
        "the person to finish signing in from the console (the project's settings, Browser) "
        "and to answer « done ».\n"
    )


def held_profiles(given: list[BrowserProfile], others: list[BrowserProfile]) -> str:
    """What a session given browser profiles is told: its servers, who each one is, how to stop.

    Choosing a profile is choosing a server — `browser-hermez` acts as
    whoever `hermez` is signed in as, and nothing else does: see profiles.py.
    The profiles it was not given are named too, so that a ticket that needs
    one of them asks for it rather than acting as somebody else.
    """
    listed = "".join(
        f"- `{profiles.server(profile.name)}` — the `{profile.name}` profile"
        + (f": {profile.identity}" if profile.identity else "")
        + "\n"
        for profile in given
    )
    elsewhere = ", ".join(f"`{profile.name}`" for profile in others)
    return (
        "# The browsers\n\n"
        "This ticket acts in Chromium, driven by Playwright MCP, not in Claude in Chrome: "
        "there is no device to select. Each browser profile is its own MCP server, with "
        "its own accounts signed in — choosing a browser is choosing the server whose "
        "tools you call:\n\n"
        + listed
        + "\nAct as a profile only through its own server, and check on the screen which "
        "account is signed in before you publish, comment or invite. Never publish in "
        "the name of one identity from another's profile, unless the identity above says "
        "so. Each profile is yours alone for this session: close nothing you did not open, "
        "and do not try to start Chromium on it yourself.\n\n"
        + (
            f"The other profiles ({elsewhere}) are not given to this ticket: if it needs "
            "one of them, stop and ask for it (`CATEGORY: question`) — a line `Navigateur : "
            "<profile>` in the ticket gives it.\n\n"
            if elsewhere
            else ""
        )
        + "If a page stops you — a CAPTCHA, a sign-in or a password asked for, a "
        "verification (a code, a device to confirm), a limit (too many requests, an "
        "account restricted) — do not try to get past it. Stop, and end `RESULT: blocked` "
        "with `CATEGORY: browser`, and two more lines before `QUESTION:`:\n\n"
        "PROFILE: <the profile it happened in, as named above>\n"
        "URL: <the address of the page that stopped you>\n\n"
        "`WHY:` is the reason in a few words (« LinkedIn asks for a CAPTCHA »), and the "
        "question asks the person to get past it on the machine and answer « done ».\n"
    )


def unheld_profiles(existing: list[BrowserProfile], *, container: bool) -> str:
    """What a ticket that acts is told when profiles exist and it was given none.

    Which one is a choice of who acts, so nobody guesses it: the session names
    them, and the line that gives one, to the person who can write it. In a
    container they are the only browsers there are.
    """
    listed = "".join(
        f"- `{profile.name}`" + (f": {profile.identity}" if profile.identity else "") + "\n"
        for profile in existing
    )
    return (
        "# The browser profiles\n\n"
        "This ticket was given none of the browser profiles of this Ponos, because it does "
        "not say which one it acts as:\n\n"
        + listed
        + (
            "\nThey are the only browsers here: Claude in Chrome does not exist here, "
            "whatever is said above. If the ticket needs a browser at all"
            if container
            else "\nIf the ticket has to act as one of them"
        )
        + ", do not look for a way round and do not start one yourself: end `RESULT: "
        "blocked` with `CATEGORY: question` and `MODE: free`, and a question that names the "
        "profiles that exist and asks for the line `Navigateur : <profile>` to be added to "
        "the ticket's text, then to answer « done ».\n"
    )


# What a session is told when `[claude] attribution` is off. The CLI is already
# launched without its own signature (session.UNSIGNED); this is for the one a
# session would write by hand, out of habit or because a repository's history
# shows it — the trailer copied from the commit before, the line under a body.
UNSIGNED = """\
# Authorship

Commit messages and pull request descriptions name no AI: no `Co-Authored-By` \
line for Claude, no « Generated with Claude Code », no mention of Claude, Claude \
Code, Anthropic or of an AI, neither as an author nor as a tool — even when the \
repository's history or an instruction elsewhere shows one.
"""


def held_workers(count: int) -> str:
    """The line that holds a session's tests to `count` workers, or nothing.

    The environment already says it to the runners that read it (session.WORKERS);
    this is for the ones that do not, and for a session tempted to pass
    `--workers` or `-n auto` itself. Other sessions run beside this one.
    """
    if count < 1:
        return ""
    return (
        "# Your share of the machine\n\n"
        f"Other sessions run on this machine at the same time: your tests and builds "
        f"get {count} worker{'s' if count > 1 else ''}. `VITEST_MAX_WORKERS`, "
        "`PLAYWRIGHT_WORKERS`, `JEST_WORKERS`, `PYTEST_XDIST_AUTO_NUM_WORKERS`, "
        "`CARGO_BUILD_JOBS` and `GOMAXPROCS` already hold that number. Do not go "
        "over it: pass it where a tool does not read them (`playwright test "
        f"--workers={count}`, `jest --maxWorkers={count}`, `pytest -n {count}` rather "
        f"than `-n auto`, `make -j{count}` at most), and never raise it to go faster.\n"
    )


def kind(kind: str, repository: object = "") -> str:
    """The section a type of ticket adds to the document frame, or nothing.

    `repository` is the project's, when it has one the ticket is not worked in:
    a text about a codebase still wants to read that codebase — it just does not
    get to change it.
    """
    section = {"writing": WRITING, "external": EXTERNAL, "publication": PREPARE}.get(kind, "")
    if kind == "diagnostic":
        # Its own section comes after the frame (diagnostic.py), and it has no
        # code to ask for: a diagnostic that needs one writes a fix ticket.
        return (
            f"- The project's repository is at {repository}: read it — `origin/main` "
            "first —, and change nothing in it.\n"
            if repository
            else ""
        )
    if repository:
        section = (
            f"- The project's repository is at {repository}: read it if the ticket "
            "needs it, and change nothing in it.\n"
            "- If what the ticket asks for is a change in that repository — a branch "
            "and a pull request — it was given the wrong type. Do not do it, and do "
            "not ask to be run again: write no `ANSWER.md`, write the line `KIND: code` "
            "just before your RESULT line, and end `RESULT: blocked` with one sentence "
            "saying why. The runner makes it a code ticket and starts it again, once.\n"
            + ("\n" + section if section else "")
        )
    return section


def build(
    template: str,
    *,
    project: str,
    title: str,
    body: str,
    repo: str,
    branch: str,
    base: str,
    url: str,
    brief: str = "",
    context: str = "",
    agent_name: str = "",
    agent_brief: str = "",
    goal_name: str = "",
    goal_brief: str = "",
    goal_criterion: str = "",
    goal_due: str = "",
    comments: list[str] | None = None,
    resumed: str = "",
    language: str = "",
    kind: str = "",
    allowed: Iterable[str] = (),
    ask: Iterable[str] = (),
    secrets: Iterable[str] = (),
    addresses: Iterable[str] = (),
    owners: Iterable[str] = (),
    workers: int = 0,
    notes: Iterable[str] = (),
    memories: Iterable[str] = (),
    library: Iterable[str] = (),
    attribution: bool = False,
) -> str:
    scope, frame, heading, aim, role, discussion = _frames(
        project,
        context,
        brief,
        agent_name,
        agent_brief,
        comments,
        goal_name,
        goal_brief,
        goal_criterion,
        goal_due,
        notes,
        memories,
        library,
    )
    rules = permissions(allowed, ask, owners)
    text = template.format(
        project=project or "no project",
        scope=scope,
        context=frame,
        brief=heading,
        goal=aim,
        agent=role,
        permissions=rules,
        comments=discussion,
        language=_language(language),
        title=title,
        body=body.strip() or "(the ticket has no description: everything is in the title)",
        repo=repo,
        branch=branch,
        base=base,
        url=url,
        resumed=resumed,
        kind=f"\n{kind}" if kind else "",
        asking=ASKING,
    )
    # Every ticket may propose what to remember; the permissions still close it.
    text = f"{text.rstrip()}\n{MEMORY.format(count=memory_module.PER_SESSION, limit=memory_module.FACT_LIMIT)}"
    if not attribution:
        # Whatever the template, as the memory: any frame may commit.
        text = f"{text.rstrip()}\n\n{UNSIGNED}"
    if "{permissions}" not in template:
        # The same for the permissions: a file written before them must not be
        # the road by which a session asks what it was told it may do.
        text = f"{text.rstrip()}\n\n{rules.rstrip()}\n"
    if aim and "{goal}" not in template:
        # A prompt file of your own, older than the goals: the session still
        # learns what it works for, at the end rather than not at all.
        text = f"{text.rstrip()}\n\n{aim.rstrip()}\n"
    if comments:
        text = f"{text.rstrip()}\n{LESSON.format(limit=notes_module.NOTE_LIMIT)}"
    if kind and "{kind}" not in template:
        # A prompt file of your own, older than the types: see the docstring.
        text = f"{text.rstrip()}\n\n{kind}"
    share = held_workers(workers)
    if share:
        # Whatever the template, as the secrets below: every frame that runs a
        # test may run it beside six others.
        text = f"{text.rstrip()}\n\n{share}"
    held = held_secrets(secrets, addresses)
    if held:
        # Last, and whatever the template: every frame — a code ticket, a
        # document, a conflict to resolve — may be handed a project's keys.
        text = f"{text.rstrip()}\n\n{held}"
    return text


def conversation(
    template: str,
    *,
    project: str,
    title: str,
    body: str,
    where: str,
    url: str,
    message: str,
    thread: list[str] | None = None,
    brief: str = "",
    context: str = "",
    agent_name: str = "",
    agent_brief: str = "",
    comments: list[str] | None = None,
    language: str = "",
) -> str:
    """The prompt that answers one comment.

    The same frames as a ticket, in the same order — who you are, the project,
    the role — because the thing answering is the same thing that does the work
    and should sound like it. What differs is what sits closest to the answer:
    the thread it is being written into.
    """
    scope, frame, heading, _, role, discussion = _frames(
        project, context, brief, agent_name, agent_brief, comments
    )
    # The thread is nearer than the page's discussion: it is the conversation
    # being had, where the rest is the ticket's history.
    said = ""
    if thread:
        said = (
            "# This thread so far\n\n"
            "Oldest first. “you” is what you said in it.\n\n"
            + "\n".join(f"- {line}" for line in thread)
            + "\n\n"
        )
    return template.format(
        project=project or "no project",
        scope=scope,
        context=frame,
        brief=heading,
        agent=role,
        comments=discussion,
        language=_language(language),
        thread=said,
        title=title,
        body=body.strip() or "(the ticket has no description: everything is in the title)",
        where=where,
        url=url,
        message=message.strip(),
    )


def follow_up(message: str, language: str = "") -> str:
    """The next turn of a conversation the session already has the frame for.

    Its own function rather than a `.format` at the call site, because the two
    things it fills in are the two things every other template here fills in the
    same way, and a follow-up that forgot the language would be a thread that
    answers in French once and in English from then on.
    """
    return FOLLOW_UP.format(message=message, language=_language(language))


def message_of(prompt_text: str) -> str:
    """The message a built conversation prompt is about to answer.

    A resumed session has the whole frame already; sending it again would cost
    the ticket's body and the project's brief on every turn and teach it
    nothing. What it has not seen is the last section.
    """
    marker = "# The message to answer\n\n"
    if marker in prompt_text:
        return prompt_text.split(marker, 1)[1].split("\n# What is expected", 1)[0].strip()
    return prompt_text.strip()


def carry_on(language: str = "") -> str:
    """The message that restarts a ticket's own session, quota permitting."""
    return CARRY_ON.format(language=_language(language))


def fork(message: str = "", language: str = "") -> str:
    """The message a session started from one step of an earlier one opens on."""
    said = FORK_MESSAGE.format(message=message.strip()) if message.strip() else FORK_SILENT
    return FORK.format(message=said, language=_language(language))


def write_up(answer_in: Path | str = "", language: str = "") -> str:
    """The message that asks a session for the report it stopped without.

    `answer_in` is the directory its `ANSWER.md` goes into, on a ticket whose
    deliverable is one; empty, the report is the session's own answer.
    """
    what = WRITE_UP_DOCUMENT.format(path=answer_in) if answer_in else WRITE_UP_CODE
    return WRITE_UP.format(what=what, language=_language(language))


def local_ci(command: str, output: str, attempt: int, attempts: int, language: str = "") -> str:
    """The message that hands a red local CI back to the session that wrote the code."""
    return LOCAL_CI.format(
        command=command,
        output=output.strip() or "(no output)",
        attempt=attempt,
        attempts=attempts,
        language=_language(language),
    )


# How much of the CI's output the reviewer is shown: the end, where the verdict
# of each step is said. The session that fixes a red one is given more.
REVIEW_CI_LINES = 60
REVIEW_CI_CHARACTERS = 6_000


def review_ci(checked: Checked | None) -> str:
    """What the reviewer is told of the local CI: its command, verdict and end, or why none ran."""
    ran = checked.ran if checked else None
    if checked is None or ran is None:
        why = (checked.skipped if checked else "") or "the runner did not run it"
        return (
            f"It was not run: {why}. The runner has tested nothing on this branch: do not "
            "take any test or check as having passed."
        )
    if ran.ok:
        verdict = "**green** (exit 0"
    elif ran.timed_out:
        verdict = "**red**: stopped before its end, out of time ("
    else:
        verdict = f"**red** (exit {ran.code}"
    took = f"{ran.seconds:.0f}s)"
    verdict += took if verdict.endswith("(") else f", {took}"
    tail = "\n".join(ran.tail.strip().splitlines()[-REVIEW_CI_LINES:])[-REVIEW_CI_CHARACTERS:]
    return (
        f"Run on the branch of the diff above, with `{checked.plan.shown}`: {verdict}. "
        f"The end of its output:\n\n```\n{tail or '(no output)'}\n```\n\n"
        "A green run says the checks it holds pass, not that the ticket is met nor that "
        "a test it asks for was written."
    )


def review(
    title: str,
    body: str,
    base: str,
    diff: str,
    instructions: str,
    *,
    cut: bool = False,
    most: int = 8,
    ci: Checked | None = None,
    captures: Sequence[str] = (),
) -> str:
    """The self-review's prompt: the ticket, the project's instructions, the diff and what ran."""
    return REVIEW.format(
        title=title.strip(),
        body=body.strip() or "(no description)",
        instructions=instructions.strip() or "(none: the repository has no AGENTS.md or CLAUDE.md)",
        base=base,
        diff=diff.strip(),
        cut="\nThe diff was cut there, being too long: read the rest in the worktree.\n"
        if cut
        else "",
        most=most,
        ci=review_ci(ci),
        captures="\n".join(
            ["Taken by the session; open one with Read if it helps and you are allowed to.", ""]
            + [f"- {capture}" for capture in captures]
        )
        if captures
        else "The session saved none.",
    )


def review_fix(points: list[str], language: str = "") -> str:
    """The message that hands the review's blocking points back to the ticket's session."""
    return REVIEW_FIX.format(
        points="\n".join(f"{index}. {point}" for index, point in enumerate(points, 1)),
        language=_language(language),
    )


def _language(instruction: str) -> str:
    """The language a session is asked to write in, as a paragraph of its own.

    Empty when nothing was configured, and empty means *exactly* nothing: the
    templates then read as they always did, and each one keeps the rule it
    already carried — the language of the ticket, of the message, of whoever is
    being answered. A runner nobody told anything is a runner that changed
    nothing.
    """
    instruction = instruction.strip()
    return f"\n{instruction}\n" if instruction else ""


def _frames(
    project: str,
    context: str,
    brief: str,
    agent_name: str,
    agent_brief: str,
    comments: list[str] | None,
    goal_name: str = "",
    goal_brief: str = "",
    goal_criterion: str = "",
    goal_due: str = "",
    notes: Iterable[str] = (),
    memories: Iterable[str] = (),
    library: Iterable[str] = (),
) -> tuple[str, str, str, str, str, str]:
    """The blocks that surround a ticket, widest first. Shared by both prompts."""
    # A ticket may have no project at all: the sentence has to read either way.
    scope = f"for the {project} project" if project else "that belongs to no project"
    # Who the work is for: the workspace's context page, the same on every
    # ticket of every project. It matters most on a document ticket, where the
    # agent starts in an empty directory and has nothing else to go on.
    frame = f"# Who you are working for\n\n{context.strip()}\n\n" if context.strip() else ""
    # Standing instructions from the project page, if it has any. They come
    # before the `# Context` block so they read as the frame, not as an
    # afterthought — and after the page above, which frames them in turn.
    heading = f"# About {project}\n\n{brief.strip()}\n\n" if brief.strip() else ""
    # What the project's sessions learned and somebody kept — see notes.py —
    # right after the brief, which they complete, in the same block when there
    # is one so that a template without a place of its own reads them anyway.
    learned = [note.strip() for note in notes if note.strip()]
    if learned:
        heading += (
            f"# Notes on {project}\n\n"
            "Kept from earlier tickets of this project; they hold unless the ticket says otherwise.\n\n"
            + "\n".join(f"- {note}" for note in learned)
            + "\n\n"
        )
    # What Ponos remembers from earlier sessions — see memory.py: accepted
    # facts only, already bounded by the caller.
    remembered = [fact.strip() for fact in memories if fact.strip()]
    if remembered:
        heading += (
            "# What you remember\n\n"
            "Kept from earlier sessions and conversations; they hold unless the ticket says otherwise.\n\n"
            + "\n".join(f"- {fact}" for fact in remembered)
            + "\n\n"
        )
    # The reference files kept for this project — see library.py: paths on this
    # machine, read with the same tool as source, never copied into the worktree.
    shelf = [line.strip() for line in library if line.strip()]
    if shelf:
        heading += (
            "# Reference files\n\n"
            "Kept for this project; read one from its path when the ticket needs it. "
            "They are not in the repository: do not copy them in.\n\n"
            + "\n".join(f"- {line}" for line in shelf)
            + "\n\n"
        )
    # The goal the ticket serves: the intent of the task, so after the project
    # it happens in — and before the role, whose rules must be the last read.
    aim = ""
    if goal_name.strip():
        said = [f"# L'objectif — {goal_name.strip()}\n\n"]
        if goal_brief.strip():
            said.append(f"{goal_brief.strip()}\n\n")
        lines = [
            f"- {label} : {value.strip()}\n"
            for label, value in (("Critère", goal_criterion), ("Échéance", goal_due))
            if value.strip()
        ]
        if lines:
            said.append("".join(lines) + "\n")
        aim = "".join(said)
    # The role, narrower than the project and narrower than you: a project says
    # where the work happens, an agent says what craft it takes.
    role = ""
    if agent_brief.strip():
        role = f"# Your role — {agent_name}\n\n{agent_brief.strip()}\n\n"
    # What was said on the ticket sits with the ticket, not with the frames:
    # a question asked by a previous run and answered since is part of the ask.
    discussion = ""
    if comments:
        discussion = (
            "# What has already been said on this ticket\n\n"
            "Oldest first. An earlier run may have asked a question here and been "
            "answered since — that answer is part of what you are being asked. If "
            "what was said last is a question asked of you — what is X, why Y — "
            "answer it in your report, and when the work is done, end on "
            "`RESULT: ok`: a question answered is not a reason to stop.\n\n"
            + "\n".join(f"- {line}" for line in comments)
            + "\n\n"
        )
    return scope, frame, heading, aim, role, discussion


def template(prompt_file: str, fallback: str = DEFAULT) -> str:
    if not prompt_file:
        return fallback
    path = Path(prompt_file).expanduser()
    if not path.exists():
        raise FileNotFoundError(f"prompt file not found: {path}")
    return path.read_text(encoding="utf-8")
