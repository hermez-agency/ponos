# The console

[The guide](README.md) · [Ponos](../README.md)

The web console, and Ponos as a connector in Claude.

## The web console

A database is where tickets are kept; it is no place to *steer* from. So there is a
window on it, served from your own machine — and it is running
already: the installer starts it and prints the address, token included. On an installation
nobody has set up yet there is no token to paste either — the address alone opens
[the first connection](#the-first-connection), which is where the rest of this page's
configuration gets filled in.

```sh
ponos service run --print-token   # the token, if you lost the URL
```

Open `http://127.0.0.1:8787` and you get one page, four things:

```
┌───────────────┬──────────────────────────────┬─────────────────────────────┐
│ Ponos         │        ● live  v0.9.2  ⟳  ☀  │  you                        │
│               │ + New ticket  Columns · List │  Where is the SQLite ticket │
│ ▸ Board 4     │  Ready     1   In progress 1 │                             │
│   Projects    │  ┌──────────┐  ┌──────────┐  │  workspace                  │
│   Schedules   │  │ Retirer  │  │ Migrer   │  │  Six minutes in, on Trader  │
│   Context     │  │ le       │  │ vers     │  │  IA. It has rewritten       │
│   Settings    │  │ bandeau  │  │ SQLite   │  │  src/billing.py and is on   │
│               │  │ High     │  │ pytest   │  │  pytest. Nothing committed. │
│               │  └──────────┘  └──────────┘  │                             │
│               │                              │  > status                   │
│               │                 ───▶      (●)│  1/2 places · 3 waiting     │
└───────────────┴──────────────────────────────┴─────────────────────────────┘
     the menu           the board, live            the drawer the bubble opens
```

**The menu** down the left is where the pages live: a name each, and a count beside it
where something is waiting there — how many tickets are on the board. Among them, *Workflows*
[chains prompts into tickets](tickets.md#workflows-prompts-chained-into-tickets), behind **More**
on a phone. On a phone the menu runs
along the bottom edge instead: the board, the projects, the ideas, the conversations — *Chat*
there, where the whole word is cut — and **More**, which
opens the settings from the bottom of the screen — the bar
fits a 360px screen and never scrolls sideways. No bubble floats over it: on a phone the
console opens from **More**, so nothing a page draws is ever under a button. The frame is react-resource-view's admin layout (see
[The console's own code](../CONTRIBUTING.md#the-consoles-own-code)), and the end of its bar holds the things
about the console itself: whether the event stream is up — a stream the server refuses
because the session expired sends the page back to the sign-in rather than saying
*reconnecting…* forever — the version this one runs — in amber, with what to type, on the
day a newer one is waiting — when the board was last read whole, a green dot that
turns amber when something is out of step (the tooltip says what), and the two buttons
that **resynchronise** — the whole board read again, the refused moves sent again; the icon
turns while it runs, and *Board read again* says when it is done — and change the light. On a phone, where the bar has room for none of those words, the stream,
the last read and the version are one pill — a dot and *live* — that a tap opens on all
three. Every page has an address — `/?view=console/tickets/list`,
`/?view=console/tickets/read/<id>` — so a reload, a bookmark or a link pasted into a chat
lands where you were. A typed name leads to its page — `/projets` or `/projects`,
`/objectifs`, `/reglages`, `/conversations` and the like — and an address the console does not have
says *Page not found* and lists its pages. The page of *running* sessions the console used to have is gone, and its old
address leads to the board: a ticket's session is followed on its ticket.

**Conversations** is the entry for your exchanges with the workspace, the ones the bubble
opens — a *session*, everywhere else in the console, is Claude at work on a ticket, and only
that. Each is kept in `ponos.db`, so they survive a restart: the page lists them down its
side from the latest to the oldest, with a title made of the first message (renamable, as is the
project it is about, from the row's ⋯ menu), the date of the last message and the model it ran on.
Beside the list, **several conversations open side by side**, each in a panel: pick a grid (1×1,
1×2, 2×2…) or *Add a panel*, then drag a row onto a panel to open it there, or onto a panel's edge
to split that panel; a click on a row opens it in the first empty panel (or the one already
showing it), and the row's corner button does the same from the keyboard. Panels are resized by
the handles between them, moved by their header and closed by their ×. Each panel is the whole
conversation — transcript, model, message bar, files, streaming — and a message typed in one is
said in that one alone, so two can answer at once. A conversation is never in two panels: dropped
on a second one, it says where it already is. The layout is kept in the browser, so the panels are
where you left them after a reload; on a phone, one panel at a time, behind tabs. **Full screen**, the
button beside a panel's ×, gives that conversation the whole window, on a phone as on a computer: its title,
its model, the messages and the message bar, nothing else. The same button, Escape or the phone's back
button puts it back in its panel, with what you were typing, attaching or dictating, and the answer goes
on: Escape there leaves full screen, and stops the answer only when pressed again, from the empty field. A panel
reopens the conversation with its whole transcript and carries on where it stopped — it is the
same Claude Code session, resumed. A long one opens on its last 60 messages, so that typing in it stays
instant: *Show earlier messages*, above them, adds 60 more without moving what you were reading,
and Ctrl+F finds what is shown. The search looks in the titles and, failing that, in what was said;
*New conversation* starts another and opens it in a panel — an empty panel has the button too, and opens it right there; deleting asks for a box to be ticked, as deleting a project does,
and takes the transcript and the files sent in it, closing its panel. The model is chosen from the conversation
itself, in the bar over it, and kept per conversation: the Claude models (`opus`, `sonnet`, `haiku`,
`fable`) and, once `OPENROUTER_API_KEY` is set, any model OpenRouter lists — searched by name, the
ones you used last first. A conversation on an OpenRouter model talks to OpenRouter whatever
`claude.provider` says; without a key the picker offers Claude's models and leads to the
setting. `web.chat_model` is the model a new conversation starts on.

**Several conversations answer at once.** Each conversation has its own run — the turn in
flight, the messages waiting behind it, its Stop, its stream — so you can send a message in
one, switch to another, send one there, and come back: the first went on in the background,
and the page catches up with it as it reopens. Which conversation is open is the *tab's*
business, not the server's: two tabs, or a phone and a computer, follow two different ones.
Starting, opening, renaming or deleting a conversation is never refused because another is
answering; deleting one whose turn is running stops it first. The history menu and the
**Conversations** page mark the ones answering (a pulsing dot), the ones waiting for a place
(a hollow dot) and the ones that answered while nobody was reading (a plain dot); the
history button carries a dot when another conversation is answering or unread. Each turn is
a Claude session that spends the same subscription, so at most three (`Web.chat_max_turns`, a constant of the code)
run at once: past it, a message waits in its own conversation — *Waiting for a free
place* — and starts when a turn ends. The daemon holds these sessions: while it is stopped,
the conversations still open and a message is refused, saying so. A `>` command is not a turn and runs whatever the
conversations are doing, one command at a time. The API names the conversation:
`GET /api/chat/<id>`, `POST /api/chat/<id>` (send), `/api/chat/<id>/agui` (the AG-UI door),
`/stop`, `/read`, `/model`, `/queue/…`, `/attachments`; `POST /api/chat/new` makes a blank one
(on the model of `{"like": "<id>"}`), and `GET /api/chat` answers the latest, where a tab
with none starts. The event stream says which conversation each `chat` and `agui` event is
about.

**A conversation's title** is the first line of its first message at the start; after two
exchanges, then every ten, Haiku (`runner.classify_model`) reads the beginning and gives it a
short title in the conversation's language, on a thread of its own: it never delays an
answer, and when it fails the title stays. A title you wrote with *Rename* is never replaced.
**The identifier** (twelve hex digits) is beside the title in a panel's header and on each row
of the Sessions list: a click copies it alone, or a sentence to paste into another
conversation — *Read the conversation `<id>` (ponos chat `<id>`)*. The assistant reads a
conversation with `ponos chat <id>` (`--tools` adds the tool calls) and lists the latest with
`ponos chats`.

**What the assistant may write.** Each turn gets the console's [MCP server](#driving-it-from-claude-the-mcp-server),
as `ponos-console`, with a key of its own that reads and writes — so it creates and changes
projects, tickets, goals and schedules in the image as on your machine. The key is taken back
when the turn ends; the console's token is never handed to the session, and the server's limits
hold (a schedule it creates is off until you turn it on). The first message of a conversation
tells the assistant where the console is.

**What an answer touched** is drawn as a card under it: one for each ticket, recurrence, project
or goal the assistant created, changed or deleted during that turn, and each workflow it created or
changed — the project's icon, the
reference, the title, the status and *created*, *modified* or *deleted*. A click opens the item;
a deleted one is greyed, struck through and not a link. Nothing is read off the words of the
answer: the console sees the writes. Those made through the MCP server belong to the turn that
called the tool; a script the assistant writes itself, against the HTTP API, names its
conversation with the header `X-Ponos-Chat: <id>` (the first message of a conversation says
so to the assistant). A write you make by hand while a turn runs is never its card, nor is one
from another MCP client. The cards are saved with the exchange, so they are there when the
conversation is reopened. Writes made through the `ponos` command in a terminal are not seen.

**The Board page** opens on the period's [statistics](#statistics-on-the-dashboard), then
the board. **On a phone** it opens on **To handle** instead: the blocked tickets and the
ones in review, one card each — a blocked one first, then the pull requests to decide, then
the stops Ponos is already retrying; the one waiting longest first in each. A card says
why the ticket waits and carries its gesture: *Unblock* opens its discussion on the question
and its quick replies, *Decide* the numbered choices of its pull request — a tap there, a
tap on the answer. The first four are drawn, *Show the N others* the rest, and *Unblock (N)*
and *Decide (N)* in its heading go through a whole column. Under it the statistics are
folded until you open them (the choice is kept, as on a computer), and the board shows one
column at a time under a row of tabs with their counts — *Blocked 3 · In review 2…* —
opening on *Blocked*, then *In review*, or on the tab you left. **The board** is the board of `ponos.db`, read from it and written back to it, drawn as
the columns the board has — *Ready*, *In progress*, *In review*, *Validated* where the
board offers it, *Blocked*, *Done* — under the board's own names. Nothing here
is a second database: **drag a card into a column and the ticket moves**, and the ticket
you write behind *New ticket* is a ticket like the others, with its brief in Markdown
— and its *Priority*, *Type*, *Model* and *Effort* (an empty type is deduced by the runner, as for a
ticket written from the MCP), and *Scheduled for*: empty, it goes as soon as a place is
free; a shortcut (*in 1 h*, *tonight*, *tomorrow morning*, *the day after tomorrow*, *next
Monday*) or a date and hour in your browser's timezone, and it waits for that moment — see
[`Scheduled`](board.md#the-tickets-database). *Ready to
run* is ticked by default, and the form says what that means: a session, as soon as a
place is free. **Ctrl+Enter** (⌘+Enter) creates the ticket from any of its fields. What the console adds is the part a database cannot do — the running session's
steps, live, read straight from the session log on disk rather than from the `Progress`
column. **A card says three things, each quieter than the one before**: its title,
on two lines at most, under a small line with its project (a link to its page) and its
sub-type; where it stands and the one thing it waits for — a single filled
button (*Make ready* on a draft, *Unblock*, *Decide*, *Pause*), every other gesture behind
*…*; then one line of secondary text: the priority, the age
and the cost. A title does not repeat its project: created as *Hermez — Do X* in the project
Hermez, a ticket is saved as *Do X* (the name, any case, then `—`, `–`, `-` or `:` and a space),
and an older ticket, or a recurrence's, has that start hidden on its card only. The priority is written there — *Priority 80* — only when it is not the middle
score, 50: a card that says nothing about it is one that waits its turn. The model and the goal
are the title's tooltip, and the ticket's page. A card in progress shows three small dots
and what it is on, in two lines at most — the plan's task under way, what the agent last
said, or else the last tool it ran; the dots hold still while a CI is waited for, and for
whoever asked for less motion, and a screen reader hears *Ponos is working…*. Between two
sessions it names the phase, and how long it has lasted. The bar under it is drawn only when
the agent wrote a plan, the plan's steps done counted beside it (*3/7*). A blocked card names its cause, its help in the tooltip. Over
the columns, one strip carries the runner's figures: the sessions writing, the daemon's
places (taken over all, and how many tickets wait — clicked, which ticket holds each place,
per project, and the queue with why each ticket waits: every place taken, its project at
its limit, a ticket it comes after, a date, the credit), the tickets handled and what they
cost. When no daemon is running, one band above it says so — *No daemon is running: ready
tickets wait.* — with how many ready tickets it holds back and the command that starts it
(`ponos service on`, or `ponos daemon` without systemd), to copy: the console does not start
it itself. The ready cards do not repeat it, since it is the machine's state rather than
theirs — they keep the waits of their own, a date or the tickets they come after — and the
band goes as soon as a daemon runs, on a phone as on a desktop. Beside the places, **Pause**
stops Ponos as a whole, and **Resume** starts it again — see [Pausing Ponos](#pausing-ponos). At the right of the strip, a **warnings pill** — a triangle and the number of warnings — says what `ponos doctor` found that does not stop tickets: grey while it only informs (Playwright missing, a folder's rights, a repository without CI), amber once a check asks for something to be done (an error, or a warning Ponos can mend). Clicked, it opens the list — each warning with its *Details*, a cross to hide it (kept in the browser, back when its message changes), the button that mends it, *Recheck* and *Show the N hidden* — and it is absent while there is nothing to say. What stops tickets from running (the board unreadable, `claude` or `git` unusable, the daemon off, a project's repository not found, the disk too full) stays a band above the strip, as do the credit and spending limits above. A ready card carries **Run now** — not filled, since a ready ticket starts on its own; *Set aside* is behind its *…* —: the daemon gives it a free place at once, or says
none is free and offers to run it past the limit, once. A card in review carries a
**validate** button, where the board has that column: confirm it and the daemon merges its
pull request at once, or publishes what it holds at the next free place; *run again* asks
the same way, since it starts a session that is paid for. A move is queued by
the console rather than made while the browser waits: the card lands in its new column
saying it is on its way, the console reads the ticket first — and **does not overwrite a
status somebody changed since the card showed it** (a run, the MCP, a channel), saying so
on the card instead — writes it, reads it back to confirm, and tries again with a growing
wait when the board is busy. A move refused for good says so on the card, and stays said until *resynchronise* or another move. The queue is
kept on disk (`~/.local/state/ponos/web/outbox.json`), so a console restarted
mid-way still sends it. A gesture that sends a card off the screen —
*hold*, into your *Blocked* column — says where it went. A ticket with no status, or one
your board has not named, is not hidden: it sits in the first column, *Draft* (*Brouillon*
in French), with the drafts. A long column draws its first fifty cards — *Done* and
*Cancelled* their thirty latest — and *Show more* under it the next ones; a card you drop
there stays in sight, wherever the queue ranks it. Seven columns do not fit a laptop, so the board scrolls sideways, and each
edge with more beyond it shows a fade and an arrow.

**Three views of the same tickets: Columns, List, Agenda.** The tabs over the board switch
between them — *Columns* (*Colonnes*), so the tab does not say the page's name again — and the one you
picked is kept: in the address (`&variant=table`, `&variant=calendar`) and for the way back
to the Board page from another page. *List* shows the tickets as rows, one column per
property; **Shown fields**, over the table, hides and shows its columns, and the choice is
kept by this browser (react-resource-view's menu, in `localStorage`; *Reset to default* puts
them all back). *Agenda* lays the tickets out on the day and hour they are
[`Scheduled`](board.md#the-tickets-database) for — a ticket with no date is not on it —
on react-resource-view's calendar: this week first, from Monday, every hour of the day, and
*Day* and *Month* on its own switch. A click on a ticket opens it in the panel a card opens
it in. The moments the active recurring tickets (*Schedules*) will write a ticket are drawn
beside them, in violet with a ↻, walked forward from their *Next* by their rule — several a
day of the same schedule folded into one, « 24 launches » — and a click on one opens the
schedule. A click on an empty day or hour opens *New ticket*, without its date for now:
set it in *Scheduled for*.

**Several cards at once.** An audit writes thirty drafts in one go, and launching them one
card at a time was thirty clicks and thirty confirmations. Hover a card and tick the box in
its corner — on a phone, press and hold the card — and the board is picking: a click (a tap)
on any card picks it instead of opening it, **Shift**+click picks every card between it and
the last one picked, and the box beside a column's name picks every card the column draws
(those the search kept, as far as *Show more* went). A bar along the bottom acts on them all:
**Make ready** — drafts, failed runs, and tickets set aside by hand; a ticket blocked on a
question waits for its answer —, **Set aside** for the *Ready* ones, **Priority** (a score
from 0 to 100, where the board has the column), **Goal** (or none), and **Give up**, into
*Cancelled*, for anything the runner does not have in hand. Each gesture takes only the
cards it applies to and says how many when that is not all of them. Launching asks once, for
the lot: how many sessions start, what they are likely to cost — the sum of the
[estimates](credits.md#before-a-ticket-starts-the-estimate) there are, those without one counted apart — and their titles. Giving
up asks once too; the other three are done at once, as on a card. Ten drafts are launched in
four gestures: a box, a Shift+click, *Make ready*, Enter. Escape or the **×** lets the
selection go. The priority is written by `POST /api/tickets/<id>/priority` (`{"priority": 80}`).

**A search bar sits over the columns**, the same on a project's *Tickets* tab. Its field
looks for every word typed, in any order, case and accents set aside, in the title, the
runner's line on the card (the RESULT a run ended with), the pull request's address — so
`#201` finds it — the project and the runner; a short id finds its ticket from four
characters, and a pasted branch, worktree or ticket address finds the one ticket it names.
Beside it, filters that combine with the words and with each other: *Type*, *Sub-type*, *Status*,
*Priority*, *Model*, *Project* (not on a project's page), *Period* (created or changed
today, in the last 7 or 30 days) and *Other* — with a pull request, waiting for credits,
a move not yet synchronised, scheduled (a date still to come, `only=scheduled`), a
cost above $1, $5 or $20. Each list offers only what the
board's tickets carry, with how many carry it. A search hides cards, not columns: each
column says how many it kept, `3 / 12`, the words found are marked on the cards, and a
search that keeps nothing says so with a button to clear it. It is all in the address
(`&q=…&type=code,writing&status=ready`), so a filtered board is a link to send and survives
a reload and the switch to the table. **/** goes to the field, **Escape** empties it. Beside
the field stay *Project*, *Status* and *Priority*; the others are behind one *Filters* button,
which counts the filters on and opens them on a line under the field — all of them, on a
narrow screen. Each filter on is a pill under the bar, with a cross to take it off, and
*Clear all* takes them all off once there are two, leaving the words. It searches what the board
already holds, so it is instant; the brief, which the board does not carry, is not searched.

**A card is a way in.** Click one — or a ticket's title in the table — and the ticket opens
in a panel over the right edge of the board, the whole screen on a phone; its header has its short id, its
title, a button to its full page and a cross (Escape closes it too), and the board is
where you left it underneath. The full page has an address of its own, the one a shared
link, the palette and a notification open. Either way it is the brief you wrote, the
report a run appended, the notes in between — the page under the card, as the runner
reads it. Where the screen has room — a page from 1280 px, the panel on a screen from 1024 px, where it then
widens to 1024 px at most rather than give a third of its width away — it is drawn in two
columns, like an issue: the tabs on the left, under the title and the goal, and on the right a
**rail** that stays in sight while they scroll. The rail opens on **where the ticket stands**: its column, in
the board's colour, one sentence on what it waits for — *Your decision is awaited*, the cause
of a stop and what to do about it, the phase of a run — and the gestures it offers there, the
one that matters as a filled button (**Decide**, **Unblock**). Under it, **what it is and
what it cost**, each fact under its name — project, type, priority, cost, model, effort, time worked,
last session, estimate, creation, branch, session, machine —, and the settings among them
changed in place: the **priority**, the **model** of its next session (one of the board's, or
the runner's) and its [**effort**](board.md#the-effort-of-a-ticket), the **project** of a ticket that has not run there yet (draft, ready, blocked),
the **date** it is scheduled for (shortcuts or a date and hour, until it is done or cancelled)
and its ***Review***. Once a session has run, the model is said with its version — *Opus 5.6* —, as
each run of the *Activity* tab says its own; under a *Model* chosen for the next session, which
names no version, a line says what the last one ran on. An alias nothing has run yet, or an OpenRouter
slug, is said as it is written. A ticket its date holds back says *Scheduled for …* under its
status, with **Launch now** on a ready or validated one: the date removed, it takes its turn. Then its **pull request**, said once: where it stands, its checks
one by one, the way to its diff. With less room — a phone, a narrower screen — the same
blocks are one column above the tabs, the facts on one line with a *Details* that unfolds the
list and its settings. Then its tabs: **Result** — once the
work is over (review, validated, done) —, **Mission** — the page you wrote —,
**Discussion** and **Activity** — the session, then the journal Ponos writes at the end of
each one, with who did what on the ticket; the journal first once nothing runs. (They were
two tabs, *Live* and *Journal*: `&tab=live` still opens Activity, and so does an old
`&tab=journal`.) A ticket in progress opens on *Activity*, one waiting
on you on *Discussion*, a finished one on *Result*, any other on *Mission* (see [A ticket's
page](tickets.md#a-tickets-page-the-mission-the-result-and-the-journal)); the tab you pick goes into the address (`&tab=live`),
so a reload or a shared link comes back to it. *Activity* wears a green dot while a session
runs, *Discussion* a question mark while a question waits for you. Its *Session* part is the session's
journal in its broad lines, growing as it is written and following its end until you
scroll up to read something: what the agent says is one line each, drawn as prose, and the
tool calls that followed it — up to the next thing it said — are folded under it, the
toggle saying how many steps, how long, and how many failed, marked in red. The steps
before it said anything are a group of their own, *Getting ready*. The line being written
says what the agent is on, in a few words, without unfolding anything; *Unfold
everything* opens them all at once, and a line you opened stays open as new steps arrive.
Unfolded, each tool call is one line — the tool and the start of its command, the
worktree's path written `./` — that a click unfolds in turn. The steps come from the local run
journal (`ponos.db`, below), not from the page: the tab opens on the end of the newest run,
*Earlier steps* reads further back two hundred at a time, and while the run goes on each
step the stream announces is read from the journal as it lands. Every run the ticket has
had is kept there — a select over the steps picks an earlier one, by its date, how it
ended and what it cost — and the line above them says how it ended, with the pull request
or the reason; a finished run reads in the same broad lines. A ticket whose runs all predate the journal is read back from its last log,
as before. The **discussion** tab is the ticket's own terminal, counted on the
tab itself: everything said on it, oldest first — the runner's reports, your answers, the
answers you gave from Telegram — and the console's own message bar to say the next thing
(Enter sends, the microphone dictates; no files, since a comment carries text). A ticket
**waiting on you** — in *Blocked*, or with a question a run asked and nobody has answered
yet — opens on that tab, and its card on the board says *waiting for you*, or the cause it
stopped on when the runner knows it (*Question for you*, *Credentials missing*…). What you type is a
*comment on the ticket*, written into the thread the runner last spoke in, which is the
gesture the runner already knows: an answer under the question a run asked puts the ticket
back in the queue, and one that names it — `@claude`, `@ponos` or `@runner` —
asks it for words instead. Nothing is kept on the side; the same sentence sent from the MCP
does the same thing.

**The bell.** The icon in the header counts the tickets waiting for you — not the notifications —
and opens a dropdown over the board: one line per ticket, those still waiting first — every one the badge counts, however old — then
the latest read, saying what it rang for
last with an icon, how many times it rang so (« 3 questions »), the ticket's title, its project and
how long ago. A click opens the ticket's card and marks everything that ticket rang for read; *Mark all as
read* empties the badge; Tab and Enter reach everything, Escape closes it, and on a phone it spans
the width of the screen. It rings for a session that stopped on a question, a pull request ready to
read, a pull request whose checks fail (`merge.checks-failed`), a failed session and any other
blocked ticket — and for nothing routine. The run writes them into `ponos.db` (`notifications`;
one unread per ticket and kind), the console reads them off the same stream as the board, and a
notification read more than thirty days ago is purged.

**The bell on your phone.** *Settings → Communication → Notifications on this device* pushes the
same moments to a phone (or any browser), the console closed and the phone asleep — Web Push, with
no third party to sign up to: the console signs what it sends with a key of its own (VAPID, drawn
the first time a browser asks for it, kept in `~/.local/state/ponos/web/vapid.pem`) and encrypts
it for the browser that subscribed, so the push service (Google's, Apple's, Mozilla's) carries it
without reading it. A push leaves when the bell rings anew — once per ticket and kind until it is
read, and a ticket that asks again replaces its notification rather than stacking another one —
and touching it opens the ticket on the tab its decision is taken in: the discussion of a blocked
ticket, *Decide* for one in review. *Send a test* checks that it arrives; the card lists the
devices that receive it, and a phone lost or replaced is removed there (one its push service no
longer knows is removed by itself). Three conditions the browser sets, which the card says when
one is missing: the console over HTTPS — `ponos tailscale` [gives it one](#from-your-phone-and-from-claude-ponos-tailscale),
a reverse proxy too —, notifications allowed for the site, and on an iPhone the console added to
the home screen (*Share → Add to Home Screen*) and opened from there: Safari pushes to installed
apps only. There are no quiet hours of Ponos's own — the phone's *Do Not Disturb* already has them.

**Unblock and Decide.** A *Blocked* card carries one button, **Unblock** — no *answer* or
*make ready* beside it — and a card *In review* a **Decide** one. Unblock opens the ticket's
panel on its *Discussion*, marked with a question mark and scrolled to the end; Decide on its
*Result*, the decision unfolded at its foot. There is no Decide tab: a ticket in review has four
tabs — *Result*, *Mission*, *Discussion*, *Activity* —, opens on its result, which wears the
mark of a decision awaited, and holds at the bottom of the screen, while you read, one line —
*To decide*, its checks, and **Decide** — that unfolds into the choices, under the result; on a
phone, into a sheet along the bottom that leaves the tabs in sight above it. Once unfolded, the
keys 1 to 9 pick the choice they number, except in a field. The same button on the ticket
itself — filled, beside its status — unfolds it and scrolls to it, and on its page the tab is in
the address (`&tab=discussion`, `&tab=result`; `&tab=decide`, which links kept from before and
the notifications still say, opens the result with the decision unfolded, and an old
`&tab=unblock` link opens the discussion). Once a choice is sent the line goes and the result
stays — a ticket sent back to work shows its discussion, then its session once it starts.
In the discussion, the report the session stopped on is drawn once, as Ponos speaking: what is
done, why it stops, and the question in bold. Under it, quick replies, each a click that
answers and runs the ticket again: *Yes* and *No* for a yes-no question, one per option —
in full, never cut — for a choice, *Yes, close it* when the session proposes to close the
ticket (a duplicate, nothing to do), which files it as *Done* with a comment, and always *Run
it again as it is*. A ticket stopped short of its merge — a red job, a conflict, a base that
moved — has **Rebase, resolve and fix** first, on its card too: see
[Rebase, resolve and fix](tickets.md#rebase-resolve-and-fix). One field under them takes an answer or an instruction alike (Enter or
Ctrl+Enter sends), with the model to run it on next beside it on a board with a *Model*
column; *Run it again as it is* is a button right under the status, in the right-hand column,
and *See the session* and *Abandon the ticket* — confirmed first — close that column, no ⋯ to open. Once something is sent, Ponos is shown at work under it — the robot
of the *Activity* tab, *Ponos is working…* — until it says something back, or the session fails,
which is said in its place; the quick replies wait meanwhile. The run's lines in passing —
*Model chosen automatically*, a session that committed nothing — are one small grey line
across the discussion, not a bubble nor a red badge. The decision shows the session's sentence,
the pull request, its checks as GitHub says them now — each job by name, green, red, skipped
or still running, a link to its page — the files the pull request touches, each with its lines
added and removed (the first twelve, then *and N more* towards GitHub; the diff itself stays
GitHub's), and the points the session said it could not check: enough to merge a green pull
request from a phone without opening GitHub. Then *validate*, *send back with an instruction* — ready-made for red checks,
missing tests, screenshots, a rebase, or any of those points — or *reject*. Each choice writes
one comment — *Answered from the console. Decision: run it again on opus.* and the words you
typed — which the next session reads as yours, then moves the ticket: to *Ready* to work
again, *Validated* to merge, *Done* — or *Cancelled*, on a board that has that column — to
file it away. *Split into sub-tickets* writes them as drafts, on the project and the
[goal](#goals) of the ticket they come from, so they still count toward it. The MCP server's `list_solutions` still lists every choice a blocked ticket
offers — *it's done, run it again*, *split into sub-tickets* and the rest — for an assistant
to pick from.

**One after another.** From two blocked cards on, the *Blocked* column's heading offers
**Unblock (N)**, and *In review*'s **Decide (N)**; Ctrl+K has them too (*Unblock the tickets*,
*Decide on the tickets in review*), and the address keeps them — `/?series=blocked`,
`/?series=review` — to come back to or to share. They open one window, the whole screen, that
goes through the column a ticket at a time: at the top *2 / 5*, a progress bar and the list of
its tickets — short title, project, cause — any of which a click jumps to; in the middle the
ticket's title, project and cause, then the same choices as the decision under its result — on a blocked
ticket, the question as its discussion says it and every way out the session's report offers,
its own options numbered. Once one is sent the next comes, with *Ticket unblocked — Undo* over
it, which puts the last one back in its column. *Previous*, *Skip* and *Open the ticket* (in a
new tab) are under it, and the keys: → or J skips, ← or K goes back, 1 to 9 picks the session's
option, Escape closes. The questions come first, then the missing accesses, then the rest, and
last the stops Ponos tries again by itself or that wait for the base; inside each, the highest
priority, then the oldest. A ticket that moves elsewhere meanwhile — its session, a channel,
another tab — leaves the series as it happens. At the end, what was done — *4 tickets
unblocked, 1 ticket skipped* — and *Review the skipped tickets*.

**The drafts, too.** The *Draft* column's heading offers **Sort (N)** (Ctrl+K: *Sort the drafts*, address `/?series=draft`): the same window, with each draft's title, project and page read as Markdown, and two choices — **Ready** (the ticket joins the queue) or **Abandon** — plus *Skip*. Keys: Enter or R makes it ready, A abandons it, → or J skips, ← or K goes back; the last choice can be undone. A draft is not edited there: *Open the ticket* leads to its page.

All of it is read off the report the runner already writes. A session that stops names the
kind of thing it stopped on (a `CATEGORY:` line beside `WHY:` and `QUESTION:`), which the
report writes in front of why — `Missing access: I have no SSH key for the server`; a session
that ends ok lists what to check (`CAVEAT:` lines), written `To check: …` under the pull
request. A report from before those lines, or one the runner wrote itself — a conflict, a red
CI, a spending limit — is read off its words, and offers the defaults of the kind it reads as.
The same panel is in the MCP connector, as `list_solutions` and `apply_solution`.

The comment is written by the console in the runner's name — and it opens the same way an
answer relayed from Telegram does, so the next run reads it as yours rather than as its own
voice.

**The console** is behind the bubble in the bottom corner, on every page, a ticket's
included — on a phone, behind **More** instead — one press opens it as a drawer over the page, another closes it, and no page is given up for it. It is one message bar and
two gestures, and they are not made to look alike.

Two keys reach it without the mouse. **Ctrl+J** (⌘J on a Mac) opens and closes the
drawer, the cursor already in its message bar — type straight away — and gives the focus
back to wherever it was when it closes; Escape closes it too. **Ctrl+K** (⌘K) opens a
palette: the pages (Conversations among them), the projects, the tickets on the board, and a
few actions — every creation (a new ticket, project, idea, goal, schedule or conversation), the
console, a resynchronisation —, found by typing a few letters and opened with Enter. An
entry is found when every word typed is in its name, in any order; tickets are found by
their title, their project or the start of their short id, twenty at most, the open ones
before the finished ones — more letters narrow the list. On a
project's page, the new ticket is *New ticket for* that project, its form opened with the
project already chosen. Both answer from inside a field as well; the magnifying glass in
the bar opens the same palette, and its tooltip and the bubble's say the keys. A third,
**/**, goes to the search over the board, and a fourth, **N**, opens *New ticket* — for
the project whose page is open, if one is — both only from outside a field and with no
window open; the palette prints N beside its entry. They are listed in one place,
`apps/console/src/lib/hotkeys.ts`, which is where a fifth one goes.

- A line starting with `>` is a **`ponos` subcommand** — `>status`, `>list`,
  `>doctor`, `>logs 1a2b3c4d`. The CLI is already the considered surface of this
  tool, so the console does not invent a second one; the command runs as a subprocess with
  no shell, and its output streams into the page. There is no shell in the browser, on
  purpose: it would add every risk and no capability the chat does not already have.
  What it offers is a list written down — `doctor`, `history`, `list`, `logs`, `notify`,
  `projects`, `schedules`, `status`, `sync` — and not the whole parser: `run` starts
  sessions that outlive a typed command, `update` replaces the code the console runs on,
  and `clean` deletes worktrees a session may be standing in, so those three (with
  `service`, `config` and `open`) are for a terminal. A command gets
  three minutes, and at the end of them its whole process group is stopped, not only the
  process the console started.
- Anything else is a **message to your workspace**. One long Claude Code session, started
  in `workspace_root`, carried on from turn to turn — with your repositories under its
  feet and `ponos` on its PATH. *"Create a ticket for the SQLite migration on
  Trader IA and make it ready"* is a thing it does, not a thing it explains how to do.

That conversation is a real session, like every ticket's: `claude --resume <id>` in a
terminal opens the very same one, and it survives the browser, the server and the machine.
The line under the drawer's title says how many turns it has had and copies that command
when clicked. *New conversation* — the pen at the top of the drawer — starts a fresh one
beside it: the old one stays resumable by its identifier, and goes on answering if it was.

**An empty conversation** offers six ways in under its welcome, until something is said
in it: *Create a project*, *Create a task* and *Create a recurring task* write a sentence
into the bar — *Create a task in the project …: …* — with its first blank selected, for
you to finish and send yourself; *See the board's status*, *List the ready tickets* and
*Run a diagnostic* run `>status`, `>list` and `>doctor` at once. The list is fixed, in
`apps/console/src/lib/suggestions.ts`.

**While it answers**, the conversation shows Ponos thinking — the eyes on his screen
searching left and right — and one line about what the session is on, said in words rather than in tool
names (*I read the project's code*, *I check that everything works*), with the time spent.
At the bottom, *Ponos is working…* names the step it is on, in the words its card wears (*Reads a
file*, *Searches the code*), beside a clock counting from your message — `0:42`, `4:32`.
Under `prefers-reduced-motion` Ponos holds still, the line says it all and the clock says the
minutes rather than each second. The steps
appear under it one by one, as a vertical timeline of cards, and stay after the turn: each
card is titled in plain language, in the console's language — never a shell command or a
tool's name, whatever it is not sure of being *I work on the project* — with a mark for
going on, done or failed. Cards start closed; opening one shows the exact detail (the
command as typed, what the tool answered when it failed), and *Expand all* / *Collapse
all* does it for the lot. A line above the cards says how many steps, how long and what it
cost, and a red dot counts the ones that failed, without opening anything.

**When it was said.** Every answer ends with its hour, after its duration and cost; what you
said shows its own on hover, and either one gives the full date on hover. A conversation that runs
over several days is cut by a line where each day starts — *Today*, *Yesterday*, or the date.
A block of code in an answer (or anywhere the console draws Markdown: a ticket's page, a
comment) names its language over it, has a **Copy** button on its right, and is lightly coloured —
keywords, strings, comments, numbers, the lines a patch adds and removes — for the common languages
(TypeScript and JavaScript, Python, shell, SQL, JSON, YAML, TOML, CSS, Go, Rust, Java, C, diffs);
any other stays plain text.

**Stop.** While a turn runs, the arrow of the bar becomes a square: a click — or Escape,
from an empty field — ends the session's whole process group, the command it was running
included, so nothing it started carries on. The conversation says *stopped by you*, keeps
what had been said and the folded steps, and puts you back in the field: the next message
resumes the same session, which remembers what it was doing. A second click, or a turn
that ends at the very moment you press, changes nothing — the answer that had arrived is
kept. (A first turn stopped before Claude Code wrote anything leaves nothing to resume; the
next message starts the session afresh.)

**What a message offers.** Under each message a small row of buttons, shown when the
pointer is over the message or a button has the focus — always there on a phone:

- **Copy** puts the message on the clipboard — an answer as its Markdown, without its
  steps — and turns into a tick.
- **Edit and send again**, under your last message only, between two turns: its words go
  back into the field (its files stay with it), and sending replaces the message *and the
  answer that followed it*. The session forgets them too: Claude Code cuts a copy of it just
  before the message (`--fork-session --resume-session-at`) and the new turn runs in that
  copy. *Cancel*, over the bar, gives up the edit.
- **Try again**, under a last turn that failed or that you stopped, sends the same message
  again, its files included, in place of the exchange that went wrong.
- **Make a ticket of this answer** opens *New ticket* filled in: the answer's first line as
  the title, the answer as the brief with a link back to the conversation under it
  (`/?chat=<id>` opens the drawer on it), and the conversation's project already chosen.

**The message bar** is one rounded block with everything it can carry inside it: the files
above the words, a **+** on its lower left, and on its right the microphone and a round
arrow that sends — greyed while there is nothing to send, turning into *Stop* while the
workspace answers. The field grows with what you write, up to about eight lines. Typing
`>` switches it to the command gesture: the text goes monospace, a small *command* label
appears, and a menu above the bar offers the verbs above as you type (arrows, then Tab or
Enter). Drawn full screen, the bar keeps a reading width of 48rem, centred.

A message can carry **photos** (png, jpg, webp, gif), **videos** (mp4, webm, mov) and
**documents** (pdf, txt, md, csv, json, docx, xlsx), added three ways: the **+**, a drop
anywhere on the drawer — a zone lights up while a file is over it — or a paste, which is
how a screenshot arrives (it is named `screenshot-<time>.png`). Each file is uploaded as
soon as it is added, shows as a thumbnail (the first frame, for a video) or as a chip with
its name and size, and leaves by its cross. A file over `web.attachment_max_mb` (25 MB by
default) or of another kind is refused with a sentence saying which and why. In the
conversation, what you sent sits above your words; a picture or a clip opens in full with
a click, a document in a tab.

Claude Code takes no file in a request — it reads them from the disk — so the files are
kept under the runner's state (`~/.local/state/ponos/web/attachments/`, never in a
repository), and the message the session receives names each by its absolute path with a
word on how to read it: an image or a PDF with its Read tool, a spreadsheet or a Word file
with what the machine has. A **video** cannot be watched as such: when `ffmpeg` is
installed, eight frames are taken along it and those are what the session looks at; when
it is not, the session is told it cannot see the clip, and says so rather than guess.
*New conversation* deletes the conversation's files; whatever a conversation nobody closed
left behind goes after `web.attachment_days` (7). `ponos doctor` says whether
`ffmpeg` is there.

**Dictation.** The microphone records (Alt+Shift+M from the keyboard, Escape to throw the
recording away) with a clock and a small wave, then *Stop* or *Cancel*. The recording goes
to the server, which has it transcribed by OpenRouter (`openrouter.transcription_model`,
`openai/whisper-1` by default) in `runner.language` — or, when that is empty, in the
language the console is shown in — and the text lands in the bar, to be read over and
corrected before you send it. `web.send_after_transcription = true` sends it as soon as it
is back. Without an OpenRouter key, or with a microphone the browser blocks, the button is
greyed out and its tooltip says which.

An address written anywhere the console shows text — an answer, the output of a command, a
step of a session, a comment on a ticket — is a link you can click. A pull request the
runner just opened is one click away, not a URL to read out loud into another tab.

**Projects** is every project of the [projects database](board.md#the-projects-database) of
your board, and where its repository turned out to be on this disk. One name on a card
that says how many tickets point at it, and what it declares — so "no repository could be found" has somewhere to be answered. A search field
finds a project by a part of its name (or its type) and a *Type* menu keeps the code projects or
the documents; both are kept in the address, so a shared link or a reload opens the same list.

It is drawn in **three layouts**, and the tab you are on is in the address. *Columns*, the one
it opens on, puts the list on the left, one compact line per project (icon, name, type, tickets,
last activity), and on the right the project picked in the list (the global context is no longer here: it has [its own page](#the-context-page)): its
page, the very one its address opens — the same header (*Ideas*, *New ticket*), the
same *Tickets*, *Ideas*, *Schedules*, *Context* and *Settings* tabs — without the way back
to a list that is right there, and with *Open the project's page ↗* to see it alone, on the tab
the panel is on (`&tab=ideas`). The tab picked is kept from one project to the next, and a
project is read once for the panel and the page alone. On a screen too narrow for two columns,
a phone, a project picked opens its page. *Cards* is for a
workspace you half remember: a project is recognised by its name and its shape rather than
read. *Table* is for comparing them — which of these eleven has no repository, which has
no path on this machine — because that is a question a grid of cards will not answer.

**A project's page opens on its tickets.** Its header is one line: the project's icon and
name, under the name where its tickets stand (*3 tickets · 1 ready · 1 running*) and a quiet
link to its repository; on the right, *New ticket* — the dashboard's dialog, the project
already chosen, offered to whoever may write — and *Ideas*. There is no “…” menu: what a
project is, and what is done to it now and then, is in its
[*Settings* tab](#a-projects-settings). A problem the health checks already know about
on this project is said beside *New ticket* (see [A
diagnostic](board.md#a-diagnostic-the-cause-then-the-tickets-that-fix-it)). Under the tabs come one line, *Report* — the
period's open, closed and created tickets and what was spent —, the list's search and filters,
then the tickets — on a laptop's screen, the first ones without scrolling. A click on the line
unfolds the project's goals and statistics. A project the configuration alone names, which has no settings tab,
says its repository and its path over its tickets.

**On a phone**, the page keeps to what is read there. The tabs are three: *Tickets*, *Ideas* and
*More*, whose menu holds *Schedules*, *Context* and *Settings* — each still has its
address (`&tab=context`), and a link to one opens it. The *Report* line is under the tickets
there, so that nothing stands above the one at work. The tickets open as a **list**, the title
on the whole width with its status beside it and a *Status* filter next to the search, until you
pick the columns or the agenda yourself: that choice is kept in this browser and wins from then
on. A notification about *another* project, unread, is one line over the tabs — the project,
the ticket, how many more, and *Details* — never the whole message: that one stays in the bell.

**And a project is a page you can change.** Its *Context* tab holds its *brief* — the
audience, the voice, the conventions, the things never to do, which every ticket of that
project is told before it is told the ticket — written in place, with *Edit*. Everything else
is in its *Settings* tab.

<a id="a-projects-settings"></a>**A project's settings are the one place it is changed.** The
*Settings* tab (`&tab=settings`) groups its cards under five titles:

- **Project** — its icon and cover, name, description, type, site, and its id with a button that
  copies it;
- **Code** — its *GitHub repository*, with a link that opens it, and its *Local folder*, checked
  as they are typed: whether the repository is cloned already, and where; whether the folder is a
  git repository, and of what. Then the worktree setup, the preview, the local CI and the
  self-review. A writing project has no repository to say: picking *Code* as its type brings the
  card, and the type is saved with what it is given;
- **Tickets** — the prefix, the review, *Plan first*, the notes, the vault keys, the browser and the
  guards;
- **Automations** — the ideas on a schedule, and the [diagnostic](board.md#a-diagnostic-the-cause-then-the-tickets-that-fix-it):
  *Diagnose*, and what one may read;
- **Danger zone** — *Archive the project* (*Unarchive* once it is) and *Delete the project*. The
  project of the tickets without one offers neither, and says so.

Whoever may act — a member, an admin — opens the tab and changes what the project is, starts a
diagnostic and archives it. The other cards, and deleting, are an admin's: a member does not see
them. A reader has no *Settings* tab. What is written goes to the column your page already
carries — `Repository`, `github` or `repo`, whichever you named it — rather than to a second one
beside it. The folder an admin once set in the settings wins over the page's own: saved again by an
admin, it is kept on the page alone; a member sees it and cannot change it. The old address of the
edit form opens this tab.

**What else a project's page gathers.** Its *Schedules* tab (`&tab=schedules`) is the list of
the schedules whose tickets are for it, in a table or a calendar, with *New schedule* already
set on the project. The *Report* line of its *Tickets* tab, unfolded (`&tab=report`), holds a *Goals* box, which lists the active goals
that name it, each with *n of m tickets done* and its bar, and *See every goal of the project*
opens the Goals page kept to it, and under it the project's statistics — the same band as the
Board page's, its periods and its *Export (CSV)*, asked for that project alone. The goals and
the charts are fetched when the line is unfolded; folded, it keeps its height while its figures
arrive, so nothing pushes the tickets down. It folds back on the next visit: a project opens on its tickets.

**A project's tickets put the work going on first.** They are headed *Project tickets*, with
their own *Ticket display* — *Columns*, *List*, *Agenda* — apart from the projects' layouts
over the list; *New ticket* stays the header's. The search bar sits right over the results, *Status* and
*Priority* beside its field at every width (there is no *Project* to pick there). Under it, an
**Active work** band names the tickets *In progress* and *Blocked* — each behind a mark and its
column's name, never a colour alone; a blocked one with its cause —, so a ticket at work is
found at once even among hundreds of *Done*: a title opens the ticket in its panel, a column's
name keeps the list to that status (`&status=running`). The band follows the search, and is not
drawn when the filters already choose the statuses, nor when nothing is in progress or blocked.
In *Columns*, those two columns, when they hold tickets, are drawn on the cards' ground with a
plain border and their mark, and the board opens scrolled to the first of them — the columns
before it a button away on the left — until you move it yourself. Their order, their names and
the moves of the cards are the board's.

**A project can be deleted** — from its card or row (the “…” menu) and from the last card
of its settings, for an admin. A dialog names it, counts the tickets that point at it and asks for its name before
the button turns on; the server asks for the name as well. A project that is only hidden would
still be synchronised, and the runner would still take its ready tickets, so deleting is done
where the runner looks: the project's page is put in the board's trash (flagged in `ponos.db`,
never erased), and the project leaves the console at once, without waiting for a synchronisation. Its tickets stay on
the board by default, but the ready and in-progress ones are put in *Blocked* with a comment
saying why; a checkbox in the dialog trashes them too. The GitHub repository, the folder on
this machine and the branches are never touched, only the throwaway worktrees under the state
directory are cleaned (one with uncommitted changes is kept). The project's ideas are deleted;
**what it spent stays in the history**, since the global statistics are a sum over it. A project with a session running on one of its
tickets cannot be deleted: stop the session or wait for it to end. A ticket that still points
at a trashed project is blocked by the runner, never worked on.

**Schedules** is [what comes back on its own](tickets.md#what-comes-back-on-its-own), read the way
`ponos schedules` reads it: what repeats, at what rhythm, when the next ticket is
due and when the last one was made. It is drawn in two layouts, *List* and *Calendar*.
*List*, the one it opens on, answers **what is going to run, whether it works, and whether it
leaves without anybody reading it**: the schedules over the page's whole width, grouped by
when they next fire — *Today*, *This week*, *Later*, and *Paused*, folded at the end — the
next one first in each. A line says the project's icon, the whole name, the project and the
rule, the next run, how the last ticket ended (*Succeeded*, *Blocked*, *Failed*, *Cancelled*,
or *In progress*), what its tickets cost this month, a *Leaves without review* badge when the
review that will really apply — the schedule's own, or its project's setting — validates its
tickets as soon as their session succeeds, a *Waits for your answer* link straight to a ticket
of it blocked on a question, and its switch: **unticking it stops the schedule**, without
deleting anything and without opening a form. *Calendar* is for the question a schedule
answers best — when the next one lands: the occurrences are laid out by day, week or month.
The address of the layout in columns that came before (`&variant=split`) opens the list.
The list is answered from the rows the console already holds — read once when `ponos service run`
starts — so it opens at once: a schedule written elsewhere — from the CLI, from another tab — shows a
moment later, once the read the console makes behind the answer finds it, and the page reads its
list again then. How a line's tickets went is read from the board the console holds, never
from the board itself, so a console that has drawn no board yet says nothing of it.

A click on a line — or on *Open the schedule* in the calendar — opens it in a **panel over the
right edge of the list**, Notion's *side peek*: the list keeps its width, its scroll and the
line marked, and the panel is written in the address (`&schedule=<id>`), so a link opens on it
and Back closes it. Its arrows, and ↑ ↓ on the keyboard, go to the previous and the next
schedule of the list as it is drawn without closing it; Escape, its cross or a click beside it
close it, and the focus goes back to the line. On a phone it takes the whole screen. It is the
ticket's panel, without the veil, since the list beside it stays in use: the same header — the
schedule's name, its project and goal under it, the arrows, the button to its page and the cross.
Under it, in this order: its switch, *Run now* and *Delete*; then its cadence and next run, how its last ticket ended with a link to it, its
review, its model and what it cost this month; then its mission and every setting, written in place; then three tabs —
*Tickets*, every ticket it made, newest first, each opening in a panel over this one, which closing it comes back to; *Runs*, every
time it came due, with the ticket it made or why it made none (skipped because the last one
was still open, or refused by the board); *Statistics*, its figures and a chart by week. The
runner keeps a line per occurrence in `ponos.db` for this; the tickets made before it did are
found by its history and by their dated title (`packages/core/src/lineage.ts`), and the times it made none
before it are not known.

*Open the full page* leads to the schedule's own page, `/?view=console/schedules/read/<id>`:
the same content in the same order and the same form: the panel and the page edit the mission
and the settings alike, with one *Delete* button each. Back from it comes back to the panel.

*New schedule* opens the window that writes the six columns a schedule
is written in — the cadence, the hour, the day, the tick, and the project, model, effort and priority
the ticket inherits — as buttons rather than selects: the day only appears for a weekly or a
monthly one, the hour is a time field, and a line under them says when the next ticket is born.
Never `Next`, `Last` or the ticket the last occurrence made: those are what the *runner* writes
back, and a console that let you edit them would let you make an occurrence happen twice.
A schedule may also serve a **goal** (the *Goal* field of the window): every ticket it makes
is born tied to it, as a ticket created with a goal is, and the goal's page lists the schedules
that serve it. A goal deleted or over does not stop the schedule — its tickets are born without
one, and the schedule's page says so. Tickets already born are not tied afterwards.
A row nobody can read says what is wrong with it instead of a date it does not have, a
row turned off says *paused* rather than the date the runner last left on it, and
`runner.schedule = false` is said at the foot of the page, because a browser is the one
place that switch would otherwise be invisible — with *Turn it on in the settings*, which opens
the settings on that switch, focused. The page asks the board when you open it
rather than living on the event stream — a schedule moves four times a day at the very
most, and a tab left open on the board has no business polling that database.

<a id="statistics-on-the-dashboard"></a>**Statistics** sit at the top of the Board page, over the board — a band you fold into
one line with the arrow beside its name, and that stays folded on that browser. It is what
the runner got through over a period: the last seven days when you open it, or the last
24 hours (yesterday and today: the figures count in days), thirty days, everything since the
board's oldest ticket, or two dates of your own. Four cards: the tickets **open**
on the evening of the last day (every column but *Done*, *Validated* and *Cancelled*, *Blocked*
included — so a period that ends today says what the board says), those **closed**
(moved to *Done* or *Validated*) and those **created** in the period, and what the sessions
**spent**. Under them, the **activity**: one chart, the tickets created and closed as two bars a
day and the open stock as a line over them — on its own scale, on the right, when it is of
another size than the bars —, every figure of a day under the pointer. Beside it, the tickets
**created, by type and sub-type**: bars a day (a week past a month) stacked by sub-type, written
as the board writes them in English, a ticket with none as *Unclassified*; a type to pick (Code
by default) and, on the Board page, a project. Next to it, the **regression rate** — the bugs
over the bugs, features and improvements created —, with an arrow against the period of the
same length just before; with every project, a small table says which one breaks the most, and
a click on its row shows it alone. Last, the tickets created in the period, by project. A ticket is dated when it was created, never when its status changed, so a closing
is dated by the runner's history (in `ponos.db`) when the runner made it — a pull request
merged from *Validated*, a document written or published — and by the page's last edit
otherwise: a ticket you dragged to *Done*, or one closed because you merged its pull request
yourself. The *Closed* card says, under the pointer, how many closings each one dated. The spend is the
history's too: the `Cost` column says what a ticket cost, not on which day. The board they are
counted on is the one the console last read for its live view — at most twice `web.poll_seconds`
old —, so changing the period or the project redraws the figures without reading the board again. Under them, the
**blocks, by cause and week**: one bar a week, stacked by family, and beside it every
cause of the period with its count — see [Why a ticket stopped](tickets.md#why-a-ticket-stopped) —, and the
**code tickets done, by sub-type and week**, with the average cost and duration of each sub-type —
see [The sub-type of a code ticket](board.md#the-sub-type-of-a-code-ticket). Both are folded behind a *Show more* button, on the Board page and in a project's *Report* alike, and stays as you left it in this browser. The page they used to have is gone, and its old address,
`/?view=console/statistics/list`, leads to the Board page.

<a id="statistics-by-model-version"></a>**By model version**, behind the same *Show more*, sets one
version against the next — `opus` leading to Opus 5.6 today does not erase what Opus 5.5 did.
The version is the one each session announced; a session that announced none is listed under
the alias it was asked for (`claude/opus`), an OpenRouter model under its slug, and the runs
nobody recorded a model for under *Unknown model*. Per version, over the runs ended in the period:
how many, the median cost and duration of one, and the share of the tickets it ran on that were
**taken up again** (another run followed one of this version, whatever that one ran on) or
**blocked** (a run of this version ended blocked or failed). Only a run that came to a verdict
counts: one cut by a restart of the runner, a quota or *Stop* is left out of every figure — unless
the runner's history shows the ticket came to an outcome all the same, which is then the one read.
The estimates of a ticket not yet started do not tell versions apart, so a new one does not
start their history over.

**Exporting the cost, to re-bill a project.** *Export (CSV)*, beside the period, downloads one row per
session ended in that period — on the Board page, every project's; in a project's *Report*, that project's. The
columns are `date`, `ticket`, `lien`, `type`, `sous-type`, `modèle`, `statut final`, `durée (s)`,
`coût (USD)` and `PR`, and the `coût (USD)` column adds up to the cost the card shows for the same
period. The same file is `GET /api/spending.csv?project=<id or name>&month=2026-10` (`from=` and `to=`
instead of `month` for any other period; no `project` for the whole board). It is UTF-8 with a
byte-order mark, so a spreadsheet reads the accents; commas and quotes in a title are quoted.
From a terminal, `ponos history --csv --project <name> --month 2026-10` prints the same rows
(`--since`/`--to` for another period). It has no board to read, so it selects by the project each
session carried when it ran, and leaves `type` and `sous-type` empty.

**Settings** is `config.toml` drawn as a page — the same file, the same keys, and every one
of them, from the languages down to the channels. An example token — `xxxx` — is shown as
*not set* rather than as a token. It is
still a file you can open in an editor: the console rereads it when it changes on disk, and
what you save here keeps the comments that were around the line.

Each section of the file is a page of its own, and the one you are on is in the address:
`/?view=console/settings/read/config/notify` is a link to the notification settings that
you can send to somebody. Only that section is drawn, and what you typed in one you left
is given back when you come back to it. `[github]` is the section you add rows to rather
than fields you fill, so it is a table under that page, with its own *add* dialog and a
confirmation before a row goes.

The sections follow what you are trying to do rather than the tables of the file — *Running
tickets*, *Models and usage*, *Repositories and pull requests*, *Notifications*… — from the
connection to your board down to the names a hand-built board may spell differently. A field
says what it changes, in words, with its unit; a choice shows what each value does
(*One commit (squash)*) while the file keeps saying `squash`; and the key the field writes
sits under it in small, so the page and this guide's table can be read side by side. The
settings few people need are folded away at the bottom of each section, behind *Show the
advanced settings* — still in the form, so what you typed in one is saved with the rest.

Three things it does that a form usually does not.

- **A blank field says nothing**, and the runner's own default answers — shown greyed, in
  the placeholder. Clearing a field *removes the line* rather than writing an empty one, so
  "you chose thirty minutes" and "nobody said, so thirty minutes" stay two different
  statements. It is also how a board tells the runner it has one column for two moments:
  see [The statuses](tickets.md#the-statuses).
- **Your tokens stay on the machine.** A secret goes to the browser as *set, ending in
  …f3a2* and comes back only if you type a new one — an empty box means "leave it alone",
  so forgetting one is a button of its own. What you type is sealed in Ponos's vault, never
  written to `config.toml`, and the field names its variable rather than a key of the file.
- **A save is all of it or none of it.** The edits are made on a copy beside the file, the
  copy is loaded — if it would not parse, or would leave a working installation unable to
  run, nothing moves — and only then does it take the file's place, in one rename and with
  its permissions. The file it displaces is kept as `config.toml.bak`. A value the loader
  would have quietly repaired, like an interval of zero, is refused here with the reason
  rather than saved and silently changed.

Each section carries the command that checks it — `> doctor` for the board, `> notify` for
Telegram and Slack — because the CLI already knows how to say whether a token works, and a
settings page does not need a second opinion. The commands that change the machine rather
than read it — `run`, `update`, `service`… — are the terminal's. A setting that needs more than saving says so, once, and only when it moved.

**In English, or in French.** The console reads the browser before it says anything —
`Accept-Language` is a setting somebody actually made — and where the browser says nothing
useful, the time zone answers for it: a machine set to Europe/Paris is a machine whose owner
reads French. So there is nothing to choose, and the select at the top of *Settings → Web
console* is how you disagree with the guess. The choice is one line in
`localStorage`, like the theme, and it holds for every page of the console: the menu, the
board's own words, a ticket's page, and the settings tab down to the sentence under each
field, and what the server refuses with — « Rien à modifier. » rather than *nothing to change*, and
« Le serveur a répondu 502 » when it said no sentence at all; a refusal the console does not know
yet is shown in the server's own words. The pages before the console — the first connection, the sign-in, the token — are
drawn by the server and read `Accept-Language` the same way. What is *not* translated is what belongs to somebody else — a ticket's title and the
columns of your board are the board's own words, the output of `> status` is the CLI's, and a report a run
wrote is in the language [`runner.language`](configuration.md#the-rest-of-the-file) asked for.

### The Context page

Everything a session is given besides its ticket lives on one page, **Context** in the menu (and
in the command palette, Ctrl+K). It is a page of tabs — the tab you are on is in the address, so
`?view=console/context/read/context/vault` is a link you can send — and each tab is fetched when
you open it:

| Tab | What it holds |
|---|---|
| **Context** | the global context: the standing text every ticket is told first, for all the projects. Folded to a few lines, *See all* reads the rest, *Edit* writes it in place with the editor the brief uses; leaving with something typed asks first |
| **Memory** | what Ponos remembers from one session to the next — see [Memory](#memory) below |
| **Library** | reference files kept for the sessions — see [Library](#library) below |
| **Skills** | the Claude Code skills Ponos gives its sessions — see [Skills](#skills) below |
| **Vault** | Ponos's own vault — the keys, logins and notes the sessions are given, [kept encrypted](configuration.md#ponoss-own-vault-context--vault). An admin's: for a member or a reader the tab is not there, and the API answers 403 |

The context used to sit beside the Projects page, and the vault was a tab of Settings; the
Projects page no longer carries the context, and the old address `settings/vault` (and
`?page=context`) leads to the new page. More tabs will join these.

#### Memory

Every session starts from nothing but the global context, so a preference given in answer to a
ticket, a decision, a constraint of a project would be lost, or said again. **Memory** keeps them as
short facts, in `ponos.db`: a **type** (*person*, *preference or instruction*, *project*,
*reference*), a **scope** (all the projects, or one), a **source** (a ticket, a conversation, or typed by
hand — with a link back to the ticket or the conversation) and its dates. A fact is 300 characters at
most.

The tab lists them, filtered by scope, type and state (*accepted*, *waiting*, *refused*) and searched by
a word; *Add a memory* writes one (accepted at once), the pencil rewrites one, the bin deletes it.

**What reaches the sessions.** Only the *accepted* memories: those of the ticket's project and the
global ones, in a `# What you remember` block of the prompt, within 3 000 characters (the project's
first, the most recently touched first; the prompt says how many it left out). Another project's are
never in it. The console's assistant is told the global ones when a conversation opens.

**What a session proposes.** Every ticket may end its report with up to three
`MEMORY: <type> | <project|global> | <fact>` lines. They are *proposals*, shown at the top of the tab
with *Accept* / *Refuse*: nothing is read by a session before you accept it. A refused proposal stays
known, so the same fact learned again does not come back. *Accept the proposals without waiting*
(under the list, an admin's) lifts the rule: a proposal is then kept at once, and you read it
afterwards.

**One memory, not two.** The console's assistant keeps files of its own
(`~/.claude/projects/<workspace>/memory/`, one per fact). When some are not imported yet the tab
offers *Import n file(s) of the assistant*: each file's description becomes a global memory, once —
importing again adds nothing, and the files are left as they are. From then on this tab is the memory
the sessions, the assistant's opening frame and the [MCP server](#connect-ponos-to-claude) read.

Over MCP, `list_memories` (read) lists them and `propose_memory` (write) proposes one — it waits like
the others. The API is `GET /api/memories`, `POST /api/memories`, `PUT`/`DELETE
/api/memories/<id>`, `POST /api/memories/<id>/accept` and `/refuse`, `POST /api/memories/import`;
the acceptance setting (`POST /api/memories/options`) is an admin's.

#### Library

A console attachment belongs to one conversation and is kept `web.attachment_days` (7). The
**Library** is the place for what has to stay: a charter, a contract, a brief, a quote, screenshots, a
CV. Drop files on the tab or use *Add files*; each one has a **name**, a **description** (what it is,
and when a session needs it), **tags** and a **scope** — all the projects, or the few that are ticked.
The pencil renames it (the extension stays), describes and tags it and moves it to another scope; the
arrow downloads it; the bin deletes it. Images and PDFs have a *Preview*. The list is searched by a
word of the name, the description or the tags, and filtered by project (what that project's sessions are
told) and by tag; *List* and *Thumbnails* are two views of it, and the choice is kept by the browser.
Only the kinds of file a conversation takes are accepted (images, videos, pdf, txt, md, csv, json, docx,
xlsx — never HTML or SVG, since the files are served back from the console's own origin).

The files are in `~/.local/state/ponos/library/` (`0700`, never in a repository), their metadata in
`ponos.db`, and nothing expires. A file may weigh `web.library_max_mb` (50 MB by default) at most;
`ponos doctor` and the settings say how many files the library holds and the room they take.

**What reaches the sessions.** A `# Reference files` block of the prompt lists the files in the scope
of the ticket's project — their absolute path, their name and their description — within 3 000
characters (the prompt says how many it left out). The session reads one from its path with the tool
it reads source with; nothing is copied into the worktree. A file for project X is in no other
project's prompt, and a ticket with no project is told the files for every project only.

**From a conversation.** A file you sent in a conversation shows a bookmark when you point at it:
*Keep in the library* copies it there, with no scope (all the projects), ready to be described.

Over MCP, `list_library` (read) lists the files, for a project or a tag or a word, with their path, and
`get_library_file` reads one file's metadata — never its content. The API is `GET /api/library`,
`POST /api/library/upload?name=…` (the raw file as the body), `PUT`/`DELETE /api/library/<id>` and
`GET /api/library/<id>/file[?download=1]`.

#### Skills

A session is a Claude Code session, and Claude Code loads *skills*: a folder `.claude/skills/<name>/`
with a `SKILL.md` (a frontmatter with `name` and `description`, then instructions) and any files
beside it. **Skills** is where Ponos keeps the ones it gives its sessions, so that you see and choose
what a session receives instead of committing them in every repository.

The tab lists each skill with its **name**, **description**, **scope** (all the sessions, or the
projects it is limited to) and **state** (*active* or *inactive*). *New skill* writes one: a name
(lower case, digits and hyphens), a description — what it is for and when Claude should use it, which
is what Claude reads to decide —, the body of the `SKILL.md` in the Markdown editor, and the scope.
The pencil edits it and attaches or removes the files beside the `SKILL.md`; *Disable* keeps a skill
but stops giving it; the bin deletes it. *Import a folder* and *Import a .zip* read a skill that
already exists (the folder or the archive holds a `SKILL.md`, at its root or one level down; the name
comes from its frontmatter, or the folder's name). Keys of the frontmatter Ponos does not edit
(`allowed-tools`, for instance) are kept when you save.

**Where they are kept.** In `ponos.db` (tables `skills` and `skill_files`): a skill is a few small
files that the console writes and the runner reads, and the database keeps them in one transaction
with their row, follows the backup of `ponos.db` and has no path on disk to validate. A file is 1 MB
at most, a skill 100 files and 5 MB.

**What reaches a session.** When a ticket's session starts on a repository, the active skills whose
scope covers its project are written in its worktree, under `.claude/skills/<name>/` — the worktree of
the ticket only, never the project's own checkout. Each folder carries a `.gitignore` made of `*`, so
that the skills are in no commit and no pull request — and `.claude/` as a whole is left out of
commits besides ([No agent tool's files in the repository](tickets.md#no-agent-tools-files-in-the-repository)). A worktree picked up again has its skills
redone, and a skill disabled since is removed from it. Another project's skills are never there.

A ticket with no repository gets them too, in its scratch folder, before its session and before the
session that publishes it once validated. There is no repository there: no `.gitignore` of the
worktree to extend and no `AGENTS.md` to point to, only the skills. A ticket started again is placed
again, a skill disabled since is removed.

**The console's assistant gets them too.** Before each turn of a conversation, the assistant's working
folder (`workspace_root`) receives the same skills — the active ones for every session, plus the
project's own when the conversation is linked to one — under `.claude/skills/<name>/`, with the same
marker and `.gitignore`. Only folders Ponos marked are ever rewritten or removed (a skill disabled or
deleted since goes away); the other skills of that folder and the rest of `.claude/` are left alone.
When the folder is not there and the assistant falls back to the home folder, nothing is placed.
Two conversations running at once in that folder, on different projects, share it: the last turn
started decides which project skills are there.

**The repository wins.** A skill the repository already provides (`.claude/skills/<name>` in the
worktree) is never overwritten: Ponos's skill of that name is not placed for that project, the run
says so, and the row shows a warning naming the projects concerned. Below the list, *In the
repositories* shows, read only, the skills the projects' clones hold, each with the project and
repository it comes from.

Over MCP, `list_skills` (read) gives the same lists. The API is `GET`/`POST /api/skills`,
`GET`/`PUT`/`DELETE /api/skills/<id>`, `POST /api/skills/<id>/files` and `DELETE
/api/skills/<id>/file?path=…`, and `POST /api/skills/import`.

### Goals

**Goals** is the [goals database](board.md#the-goals-database--what-the-ticket-is-for) drawn as a page:
one card per goal — its status, its due date, its name, what it means, the projects it is for, and **« n of m tickets
done »**, written in words over a bar. A goal no ticket points at yet says **« No ticket tied
yet »** (« Aucun ticket rattaché ») instead, with **Tie tickets** — its form, opened on the
*Tickets* field — and **New ticket for this goal**, the form with the goal already chosen. The count is the console's: the
tickets of the board that point at the goal, the cancelled ones left out. The list rests on the active goals (no `Statut`, or
`actif`); its filters are the status — *All statuses*, or any one the database holds — and a
project. The cards come soonest due first, the goals without a date last, and among the same day
the highest priority first. Beside its due date, an active goal whose day is past says **« Late »**
(« En retard »), and one due within a week **« In n days »** (« Dans n jours ») — *Today* on the
day itself; a goal reached or given up says neither. It follows the event stream: a goal written in another tab, a ticket tied to one, or a
ticket of a goal moving to *Done* reads the list again, and the count moves without a reload.
The list is answered from what the console already holds, so it opens at once: a goal written
elsewhere — the MCP, another tab — shows a moment later, once the read the console makes behind the answer finds
it, and a console that has not read its board yet shows the goals first and their counts
when the board is in.

#### How a goal's tickets are counted

One rule, the same on the page, in its drawer, in a project's *Goals* box and in the MCP
connector's `list_goals`:

- **done** is the tickets in the `done` column —
  not *In review*, not *Validated*: a ticket counts once its pull request is merged or its page
  published;
- **the total** is every ticket that points at the goal **but the cancelled ones** — drafts,
  tickets with no status, blocked and failed ones included: a cancelled ticket is work given
  up, not work left to do;
- **only the first goal of a ticket's `Objectif` relation counts**, as only the first is read
  into its prompt: a ticket tied to two goals adds to the first one alone. The console only
  ever writes one goal on a ticket.

So a goal with two tickets done, one cancelled and one ready says « 2 of 3 tickets done ».

A card opens the goal's page in a drawer over the list: its description, *Done when*, priority
and projects, the count, and its **tickets grouped by column** in the board's order, each with
its short number and a link that opens its panel over the page. **+ Ticket** opens *New ticket*
with the goal already chosen.

**Everything is written from there.** *New goal* opens the form the database is written in —
name, description, *Done when*, due date, status, priority (a score from 0 to 100, as on a
ticket; left empty, the column is not touched) and projects. *Edit*, on the card or the page,
opens the same form on the goal, with one more field: its **tickets**, tied or untied in a
multi-select. A ticket is also tied from its own side: its panel shows its goal under the title,
a link to the goal's page, and a select to change it or set *No goal*. That select, like the one
of *New ticket*, offers only the goals still worked toward — those of the ticket's project first,
then the others —, plus the one it already serves; it is not there at all on a board with no
`Objectif` column. The count is read again after every write, and a write the board refuses is
shown as it was said.

An empty list shows *No goal.* with the *New goal* button.

**A goal that is over is closed, not deleted.** *Reached* and *Given up* write its status
(`atteint`, `abandonné`): the goal keeps its page, its tickets and its count (« 12 of 12 done »),
and the list no longer shows it unless asked. *Delete*, set apart, asks first and sends the page
to the board's trash (flagged in `ponos.db`, never erased); its tickets stay where they
are and serve no goal.

### Ideas

Ponos can also propose what to do next. From the Board page the ideas are the workspace's —
new projects, or improvements that cut across them; from a project's page they are that
project's. One short session writes ten at once on `runner.ideas_model` (`haiku` unless you
say otherwise), given the project's brief, its README when the clone has one, its latest
tickets and, for the workspace, the list of projects. The [goals](#goals) being worked toward go
in too, under « Les caps du moment » — the name, `Critère` and `Échéance` of each active one
whose `Projets` holds the project, or of all of them for the workspace —, in the prompt of the
batch and in the scoring's, whose grid does not change; with no active goal the prompt is the
one it was before. Every idea already proposed for the same
scope is in the prompt too, and a title too close to one of them — or to a ticket — is dropped
on the way in: an idea thrown away is never proposed again.

An idea is *new*, *kept*, *thrown away* or *turned into a ticket*. Turning one into a ticket
writes it onto the board as a draft with no model, under *What*, *Where*, *Done when* and *Out
of scope*, attached to its project; for the idea of a new project it creates the project, its
description as the brief, and a first draft ticket to frame it. Keeping one only marks it worth
doing, and throwing one away only marks it so: nothing is ever deleted. The last choice can be
taken back — an idea's ticket stays on the board as a draft, and is what it becomes again if it
is turned into a ticket a second time.

Each idea also has a category, one and only one: *UX/UI* (the interface and how it feels),
*Feature* (something new worth something to whoever uses the project), *Security* (a flaw or
a risk, to deal with first) or *Technical* (refactoring, performance, technical debt — so that
*Feature* does not become whatever is not something else). Ponos is asked to choose one for each
idea it proposes; one it left out, and those proposed before categories existed, stay
unsorted until somebody picks one in the idea's form.

Each idea also has a relevance score, from 0 to 100, in a coloured circle at the top of its card
and of its card in the pile: **green** from 70, **orange** from 40 to 69, **red** under 40 — the
number is always written, so the colour is never all it says. Ponos gives it with the idea, by a
grid written in the prompt: impact for whoever uses the project or for the business (40 points),
fit with the brief and the context (25), gain against effort (20) and originality, against the
tickets and the ideas it is shown (15) — and one line that says why, in the tooltip, on the pile's
card and in the idea's page. A score that is missing or not a number is *Not scored*, in grey,
never a zero. An idea written by hand (*New idea*, or `create_idea` over MCP) is scored once it is
saved, behind the form, by `runner.classify_model` (`haiku`) with the same grid; its circle says
*…* until then. The ideas from before scores, and those whose scoring failed, are scored from
*Score the unscored ideas* on the *Ideas* page: it says first how many there are, on which model,
in how many calls (twenty ideas to a call, one scope per call) and the most it may cost — each call
is stopped at $0.10 — then scores them in the background, the list filling in as each call ends.
The two thresholds are `GREEN` and `ORANGE`, in `packages/core/src/ideas.ts` and in
`apps/console/src/lib/idea-search.ts`.

Each idea says who wrote it: Ponos, with its mascot, or a person — ideas can be written by hand
— by the name and picture of the GitHub account `gh` is signed in as (git's `user.name` when
there is no `gh`). An idea reworded by hand also says who last changed it, and when.

In the console the Board page's *Ponos, find me ideas* and a project's *Find me ideas for this project*
open the same pile of cards, one idea each: swipe right (or drag, press ♥, or →) to keep, left
(✕, ←) to throw away, *Undo* for the last card. Ponos waits while a batch is written, and at the
end of the pile *Ten more* asks for another. Swiping right turns the idea into a ticket at once.
The *All ideas* tab lists every idea of the scope, thrown ones included. On a phone the pile
fills the screen.

**Ideas on a schedule.** Ponos can also look for ideas without being asked: *Settings*, beside *New
idea* on the Ideas page, opens the window that sets it (the same keys are the `runner.ideas_*` lines of
`config.toml`, each documented in `config.example.toml`, and a card of the settings page). Off by default;
otherwise every 4 hours, every day at an hour, every week on a day at an hour, every N hours, or a
five-field cron line (`0 9 * * 1-5`). The moments come from the engine of the recurrences
(`packages/core/src/calendar.ts`) in this machine's timezone, and
follow its rule: the first moment of a new schedule is waited for, and a daemon that was off for days
finds one pass due, not one per missed moment. Passes run in the daemon, and one
due while Ponos is paused is skipped. *All projects* covers the ones added later too,
*Selected projects* the ones ticked (`ideas_projects`, by page id or name); the workspace's own ideas are
a switch of their own (`ideas_workspace`), and a project's *Settings* tab can turn it off or on for itself
(kept in `ponos.db` with its other `project_settings`, and it wins over the file). Guard-rails: ideas per
pass and per project (`ideas_per_batch`, 10), a project with `ideas_skip_above` new ideas nobody sorted
(20, 0 for never) is skipped and the journal says so, `ideas_budget_usd` stops a pass between two projects
once it has spent that much (0: no ceiling), `ideas_model` as before, and `ideas_notify` sends “n new
ideas” to Telegram and Slack. The page shows the next pass and the last one (when, how many ideas, the
projects skipped), and the recurrences' calendar draws the passes to come, read only
(`GET`/`POST /api/ideas/schedule`; `packages/core/src/idea-schedule.ts` knows when
and who, the daemon does it).

A project's *Context* tab (`&tab=context`; the old `&tab=brief` still opens it) holds the project's brief, and under it the
memory of that project: the same list as Context › Memory — proposals waiting first, filters, adding, editing —
limited to this project, whose new memories are the project's. The memories shared by all the projects, which
its sessions are told as well, are folded below it and read-only. A badge on the tab counts the proposals waiting.

A project's page has an *Ideas* tab, beside *Tickets* and *Context* (`&tab=ideas`): every idea of
the project with a count per status, and filters by status, by category, by score colour (green,
orange, red or not scored) and by author (Ponos or us), and an order: *Most relevant first* (the
highest score first, those not scored last — where the new ideas rest) or *Newest first* (where
every other list rests). Each card puts its score and its title first, then where it stands, its category and what it is (a ticket,
or a new project),
a few lines of its description, and who wrote it and when, small. It has one gesture in plain
sight — *Turn into a ticket* (*Create the project* for the idea of one), or *Open the ticket* once
it is one, and the toast that says it was made offers it too — and the others a click away: the pencil rewords it, and the *…* menu keeps it,
throws it away or makes it new again. Its title opens it whole, beside the list, with what it
should touch, *Done when* and *Out of scope*. *New idea* opens a quick-entry window, as tall
as its few lines (a sheet up from the bottom on a phone): whom it is for in a menu at its top
(the page's own project, already picked; *Propose a new project* at the bottom of that menu makes
the idea a project-creation ticket), the title with the cursor in it, a few lines of description,
and the category as chips. *Create the idea* — or Ctrl+Enter (⌘+Enter) — waits for a title;
*Create another* leaves the window open and empty for the next one. The idea is stored as written by
hand; *Find me ideas for this project* is there too. The deck's *All ideas* tab is the same list,
the workspace's when opened from the Board page. Cards or a table, whichever you pick.

The *Ideas* entry of the menu is that same list for every scope at once: each card also says
whom it is for — the project's icon and name, or *Workspace* — and a filter by project sits
beside the filter by status. The filters live in the address (`filter=…`), so a link or a
reload opens the same list. *New idea* sits at the top of the list, and on an empty one. *Ponos,
find me ideas* asks for a batch for the project picked in that filter, and the swipe it opens
stays the quick way to sort them. The console reads the list through `GET
/api/ideas/all?scope=all`.

On a phone the head of a list keeps to a few lines, so its first row is on the screen without a
scroll: the sentence under the title and the icon beside it are left out, the layouts are their
icons, and the filters fold behind one *Filters* button — the search of the *Schedules* beside it,
the status of the *Ideas* as a single button with its count. The Ideas' other gestures —
*Ponos, find me ideas*, *Score the unscored ideas*, *Settings* — and the line that says when Ponos
looks next are behind the **⋯** beside *New idea*. On the *Settings* page, the card that only
named again the tab just picked is left out.

Ideas live in the local database, `ponos.db`, with what each batch cost, who wrote them, and
when their status last changed, and their score (migration `ideas_have_a_score`: a `score`
column, NULL for not scored; the reason is kept in the idea's detail) — they survive restarts and
updates. The console asks for them
through `GET /api/ideas[?project=…]` (the pile, and the last fifty decisions), `GET
/api/ideas/all[?project=…]` (every idea, and the count per status), `POST /api/ideas` (one written
by hand), `POST /api/ideas/<id>` (reworded), `POST /api/ideas/generate`, `POST
/api/ideas/<id>/keep`, `…/discard`, `…/ticket`, `…/reopen`, `POST /api/ideas/undo`, `GET
/api/ideas/unscored[?scope=all|project=…]` (how many have no score, and the ceiling) and `POST
/api/ideas/score` (score them). Every idea it reads carries `score`, `score_reason`, `tone` and
`scoring`.

### The Journal page: what happened, newest first

*Journal*, a small icon in the strip at the top of the board (no longer in the menu), is the feed of what happened in Ponos, newest
first, gathered by day — Today, Yesterday, then the date. Each event has an icon for its kind, a
short sentence, the ticket's public id (`PON-123`) and title, its project and the time since. A
click anywhere on an event opens its ticket; the vault's and the ideas' events lead to the Vault and
the Ideas pages instead.

What it tells: a ticket created (by hand, by a schedule, from an idea), a status changed (and by whom,
when the move was made from the console), a session started or finished with its duration and cost, a
session blocked or failed with the short reason, a pull request opened or merged, a ticket validated
automatically, a comment added, a schedule fired, an idea proposed, and the vault's additions,
replacements and revocations — by **name only, never a value**.

The filters are the project, the kind of event (one, or a family: all the sessions) and the period
(24 hours, 7 or 30 days); they live in the address. The page reads again by itself when the board
moves, on its first page only, so a page further back is not shifted under you. The same list is
`GET /api/activity` (`project`, `type` — comma-separated —, `since`, `until`, `page`, `per_page`).

It reads what Ponos already keeps — the tickets and their comments, the runs, the history, the
schedules' occurrences, the ideas, the vault's journal — except for status changes, which were written
nowhere and now are (`ticket_moves`, from this version on: older moves are not reconstructed). A pull
request closed without a merge is not recorded anywhere either, so it has no event.

### Pausing Ponos

To make Ponos stop working without switching anything off — a month's budget to watch, no
credit left, the machine wanted for something else, a demo during which nothing in production
may move, a week away — **Pause**, beside the places over the board. `ponos service off`
does it too, but takes the console and the Tailscale doors with it; the pause leaves them up.

Its menu has two modes, each for a length — until somebody resumes, an hour, until tomorrow
9:00, or a date picked in a calendar, after which Ponos resumes on its own:

- **Stop launching** (one click): the sessions in flight go on to their end, nothing new
  starts;
- **Stop everything now** (asked first): each session in flight is paused as a ticket's own
  *Pause* button pauses it — its work saved in a commit on its branch, its ticket in *Paused*,
  a comment saying so. Those tickets, and only those, go back to *Ready* at the resume.

While Ponos is paused, the daemon starts no session — no ready ticket, no « On » prompt, no
answer to a comment, no scheduled search for ideas, no *Run now*, no `ponos run` — and merges and publishes
nothing: the validated column waits, and a forced validation at the end of a session leaves
its ticket in *Validated* for the first pass after the resume. What only writes on the board
goes on: a recurrence still makes its ticket at its hour, which waits in *Ready*; a waiting
ticket whose moment has come moves to *Ready*; a pull request merged by hand closes its ticket.
The console's conversation stays usable — you started it by hand.

A band over every page says it — *Ponos is paused since 14:32, until Tue 1 Dec 09:00 — 3
ready tickets wait*, who paused it, and **Resume** —, the tab's title starts with ⏸, and the
installed app's icon carries a dot where the system draws badges. The ready cards say
*waiting for Ponos to resume* rather than looking stuck, and the palette (Ctrl+K) has
*Pause Ponos* or *Resume Ponos*. The pause and the resume, by hand or at its end, are
announced on the desktop and on the configured channels (Telegram, Slack), as running out of
credit is. A reader is not offered the buttons; the API refuses them all the same.

It is kept in the state directory (`pause.json`), so it survives `ponos service on`, an update
and a reboot. From elsewhere:

```sh
ponos pause                          # stop launching, until `ponos resume`
ponos pause --now --until "+1h"      # stop everything now (asks, --yes: no question), resume in an hour
ponos resume                         # back at work; with a ticket, that paused ticket back in Ready
ponos status                         # says the pause, its end and who set it
```

`GET /api/runner` answers the pause (or `null`) and how many ready tickets wait;
`POST /api/runner/pause` takes `{"mode": "drain" | "now", "until": "…"}` — `until` as
`ponos schedule` reads it, empty for a resume by hand — and pausing a paused Ponos changes
its mode and its end; `POST /api/runner/resume` ends it. The MCP has `pause_runner` and
`resume_runner`, and `runner_status` says the pause.

### Keeping it running

It already is. `install.sh` arms the console's unit along with the daemon's, and
`ponos service on` does the same on an installation that predates this — so the
console is up on `http://127.0.0.1:8787` with nothing to type, and comes back with the
machine.

```sh
ponos service run --print-token   # the token, if you lost the URL
systemctl --user stop ponos-web   # stop it until the next boot
ponos service off                 # stop the daemon and the console for good
ponos service status              # how the daemon, the console and the Tailscale unit stand
```

What it opens is loopback, which is why it can be a default: the port is reachable from
this machine and from nowhere else. Widening it is still a decision, and the next section
is why. `TR_NO_WEB=1 sh install.sh` installs the unit and leaves it stopped.

### The desktop app: a window, and an icon by the clock

The console also opens in an application of its own, in [`desktop/tauri/`](../desktop/tauri/):
a window apart from the browser — and from its tabs and profiles —, a launcher entry, and
Ponos's head in the system tray, by the clock, saying how Ponos is doing even with the
window closed. It is a shell around the console, not a second one: the window shows the
page `ponos service run` serves, and the icon asks that same console how things stand every
five seconds. It is built with Tauri, on the system's own webview (WebKitGTK on Linux), so
it weighs a few megabytes rather than a browser's hundred.

Install the `.deb` (or run the AppImage) that the build leaves in
`desktop/tauri/src-tauri/target/release/bundle/` — how to build it is in its
[README](../desktop/tauri/README.md):

```sh
sudo apt install ./desktop/tauri/src-tauri/target/release/bundle/deb/Ponos_0.1.0_amd64.deb
```

On GNOME the tray needs the *AppIndicator* extension, which Ubuntu ships turned on
(`ubuntu-appindicators@ubuntu.com`); elsewhere, any panel that shows indicators.

The icon is the robot's head, in the face of one of four states — the most pressing wins:

| Icon | State | What it means |
|---|---|---|
| eyes closed | **out of reach** | the daemon is not running (`ponos.service` stopped or failed: nothing moves), or the console does not answer at all — the menu says which |
| eyes in crosses, a pout | **blocked** | at least one ticket is in the *Blocked* column — a question asked, a session failed, an access missing: somebody has the next move. The number of them is written beside the icon, and a notification goes out for each newly blocked ticket |
| eyes narrowed to bars | **working** | tickets are in progress |
| round eyes | **all is well** | nothing in progress, nothing blocked |

A ticket in review waits for a person too, but on purpose: it does not turn the icon. A
Linux panel shows no tooltip, so the sentence a tooltip would say — *I am blocked: 2 tickets
are waiting for you* — is the first line of the menu; on Windows and macOS it is the tooltip
as well. Then the menu says how the daemon stands, and offers **Open Ponos**, each blocked
ticket (a click opens it in its panel), **Restart the daemon** (`systemctl --user restart
ponos.service`), **Start with the session** and **Quit**.

Closing the window hides it; the icon stays, and only **Quit** ends the app. Launching it
again brings the window back instead of starting a second one. The first launch turns on
starting with the session (`~/.config/autostart/`), the window hidden — the checkbox in the
menu turns it off for good.

The app finds the console as Ponos does: `PONOS_URL` and `PONOS_TOKEN` when they are set,
else `[web]` in `config.toml` (`host`, `port`, `token`), else `http://127.0.0.1:8787` and the
token the console keeps in `~/.local/state/ponos/web/token`. It reads them again before every
question, so a console that starts after the app — or moves to another port — is found
without restarting it. The window's sign-in is its own cookie, apart from your browsers'.

A screenshot pasted with Ctrl+V is attached there as in a browser. On Linux the webview keeps
a pasted image from the page, so the app reads it itself: the image and never the text, when
the page receives a paste that arrived empty, and for the console's address only.

`ponos update` moves Ponos, not the app: a fix to the app itself is there once it is
[built and installed again](../desktop/tauri/README.md#update).

### What is behind that port

**The console is arbitrary code execution on the machine that runs it.** The chat starts
Claude Code sessions with the same `bypassPermissions` the runner uses — that is what
makes it useful, and it is the whole of the risk. So:

- it binds **`127.0.0.1`** and `serve` **refuses any other host** unless `PONOS_WEB_TOKEN` — or
  the sign-in below — is set on purpose: a token drawn automatically
  is not a decision you took;
- every request carries that token — the `?token=` in the URL is moved into a cookie on
  the first load, so it stops sitting in your history — or the cookie that signing in
  leaves, which is the same guard reached by a different door. The cookie is named after
  the port (`ponos_token_8787`): a browser keeps cookies by address, not by port, and two
  consoles on one machine — the demo and the real one — each keep their own;
- `serve` never prints that token: what it says lands in `journalctl` and `docker logs`,
  so a console opened by its token shows `/?token=…` and sends you to
  `ponos service run --print-token` (`docker compose exec ponos ponos service run --print-token` in the image).
  Where the console runs on a `PONOS_WEB_TOKEN` the command cannot see — a session is not given
  it — it says so and exits with an error rather than drawing a token the console would refuse;
- writes demand a header a cross-origin form cannot set, and are refused with a `403` when
  the browser says, in `Origin`, that another page sent them (the console's own address and
  the one `web.url` names are its own; a script that sends no `Origin` is let through, on its
  token). The `Host` header must name the address the console was reached on — `127.0.0.1`,
  `localhost`, this machine's name or `web.url`'s — or the request gets a `403`: a page that
  points a name of its own at `127.0.0.1` (DNS rebinding) reaches nothing. Between them, a
  hostile page you have open in another tab can neither post to the console nor read from it;
- a wrong password, installation code or token — in the address or a header — is counted
  **per address**, in memory: the address waits 1 s, then 2, 4… up to 30, and the tenth
  failure in a row locks it out for 15 minutes. An attempt is counted *before* it is
  checked, so twenty sent at once are one checked and nineteen refused with a `429` and a
  `Retry-After`. Behind a proxy declared in `web.trusted_proxies` — this machine by default,
  which is where `tailscale serve` relays from; Traefik by its address — the address is the
  last one it appended to `X-Forwarded-For`. Anybody else is counted by its own address,
  whatever it says it relays;
- the password is kept as a scrypt digest, and a sign-in lasts thirty days from its last use
  (`ponos service run --sign-out-everywhere` ends them all, and signs out the MCP connectors too);
- every page is served under a **Content-Security-Policy** that runs no script but the
  bundle's files from `/static/` and the few lines a page carries inline, allowed by their
  hash; styles are the bundle's files too, plus the ones its libraries write at runtime (the
  toasts, a dialog's scroll lock, the editor) — a style runs no code. The API answers under
  `default-src 'none'`. With them, `Permissions-Policy` (no camera, no location; the
  microphone for this origin only, for dictation), `Cross-Origin-Opener-Policy` and
  `Cross-Origin-Resource-Policy: same-origin`, and `Strict-Transport-Security` once the proxy
  says the browser came in over HTTPS — never on plain HTTP;
- a repository named on a project page is checked to be `owner/name` before `gh` or `git`
  sees it, and passed after `--`: a page anybody can edit names nothing a command line would
  read as an option.

To reach it from your phone or another machine, **tunnel rather than widen**:

```sh
ssh -L 8787:127.0.0.1:8787 <the machine running it>
```

Then `http://127.0.0.1:8787` on the near side, over a channel that already authenticates
you. A console bound to `0.0.0.0` with a token is possible — set `PONOS_WEB_TOKEN` and say so —
but the tunnel is the answer that does not depend on the token never leaking.

[Tailscale](https://tailscale.com) does the same without a terminal on the phone:
`tailscale serve --bg 8787` relays `https://<machine>.<tailnet>.ts.net` to the loopback
console, inside your tailnet only. Set `web.url` to that address — the console answers the
name `web.url` gives it, that one exactly, and still turns any other away with a 403.
Never `tailscale funnel` on the console itself: that one is the whole Internet. The one
thing that has to be public is the MCP connector, and `ponos tailscale` below does exactly that.

#### From your phone, and from Claude: `ponos tailscale`

Claude's connectors are called from Anthropic's servers, which are not on your tailnet. So two
doors, kept apart: the console stays private, the MCP endpoint alone goes through
[Funnel](https://tailscale.com/kb/1223/funnel), behind the OAuth sign-in of the
[connector](#connect-ponos-to-claude). Funnel is per host *and port* — which is why they are on two
ports.

| Door | Address | Who reaches it |
| --- | --- | --- |
| Console | `https://<machine>.<tailnet>.ts.net:8443` | your devices on the tailnet |
| Connector | `https://<machine>.<tailnet>.ts.net/mcp` | the Internet — `/mcp`, `/oauth`, `/.well-known` and `/api/hooks` ([incoming triggers](tickets.md#a-ticket-that-comes-from-a-tool-incoming-triggers)), no other path |

1. **On the laptop**: install [Tailscale](https://tailscale.com/download) and `sudo tailscale up`. In
   the [admin console](https://login.tailscale.com/admin) enable *MagicDNS* and *HTTPS certificates*
   (DNS page), and allow Funnel for this machine (the `funnel` node attribute — the Access controls
   page offers it in one click).
2. **On the phone**: install the Tailscale app and sign in with the same account. Then open the
   console address above and sign in with its email and password.
3. **Set `web.url`** to `https://<machine>.<tailnet>.ts.net` (no port), then
   `systemctl --user restart ponos-web`.
4. **Publish**: `ponos tailscale enable`. `ponos tailscale` (status) prints both addresses and says
   whether they are up.
5. **In Claude** (claude.ai or the mobile app, *Settings → Connectors → Add custom connector*):
   paste `https://<machine>.<tailnet>.ts.net/mcp`. Claude opens the console's sign-in page — sign in,
   choose *read* or *read and write*, and call the `whoami` tool to see it hold.

The unit is `ponos-tailscale.service`. It looks every 30 seconds: while the laptop sleeps, changes
network or is logged out of the tailnet it waits, and as soon as the tailnet is back it checks the
serve configuration and puts it back if it drifted (`tailscaled` reconnects by itself — this is only
for the configuration). `journalctl --user -u ponos-tailscale -f` tells what it did. Nothing turns it
on but you: not the installer, not an update, and `ponos service off` turns it off.
`ponos tailscale disable` also takes both doors down in Tailscale. Without systemd,
`ponos tailscale watch` does the same in the foreground. As a second lock, the console itself
answers 404 to any path but those three on a request that came through Funnel.

| Key | Default | Effect |
| --- | --- | --- |
| `web.host` | `127.0.0.1` | what to bind. Anything else needs `PONOS_WEB_TOKEN`, or a sign-in, set |
| `web.port` | `8787` | |
| `PONOS_WEB_TOKEN` | | not a key of this file: the secret is in Ponos's vault or the environment (see [Configuration](configuration.md#configuration)). Unset: drawn once into `~/.local/state/ponos/web/token` |
| `web.email` | `""` | with a password: what the console asks for instead of the token |
| `PONOS_WEB_PASSWORD` | | not a key of this file: the secret is in Ponos's vault or the environment, which wins (see [Configuration](configuration.md#configuration), and below) |
| `web.poll_seconds` | `15` | how often the console asks the board what changed (a two-minute overlapping window; the whole board every five minutes) — only while a browser is connected; a page asking for the board meanwhile (dashboard, goals, statistics) is served that last read, unless a write from the console came after it. `GET /api/board` answers that last read whatever its age, reads the board again behind the answer once it is older than this, and keeps it on disk so that a console just restarted answers at once; it carries only the 50 latest tickets of *Done* and of *Cancelled* — `hidden` counts the others, `?closed=all` gives them all. The console's own columns come from the event stream, whole |
| `web.chat_timeout_minutes` | `20` | past this, a chat turn is killed |
| `web.chat_model` | `""` | the model a new conversation starts on (`opus`…, or an OpenRouter slug); empty: `runner.model` |

### The first connection

A token protects an installation that is already set up. A fresh one has nothing to
protect yet — and asking somebody to go and find a secret on disk before they may type
their own is the wrong way round. So a console **nobody has claimed** — no `PONOS_WEB_TOKEN`
chosen on purpose, no email and password set — serves its first connection
instead of a door, and `http://127.0.0.1:8787` is the whole of the address. It comes in
steps, drawn by the console itself, one write each:

1. **Language and appearance** — the console's language, which is also the one the reports
   are written in, and its theme, light or dark, each shown as a small picture of the board.
   Both are taken in the browser at once. The language is written to the file
   (`runner.language`, `runner.app_language`) with the account — or straight away when there
   already is one; the theme stays in this browser, and the console opens in it.
2. **Access** — the email and the password the console asks for from now on. They are
   written into `[web]`, the browser is signed in with them there and then, and that pair
   is what **closes this step for good**: from the next request on, the console is
   claimed. From anywhere but this machine, the *installation code* is asked first — see
   below.
3. **Claude provider** — who answers the sessions, in three cards: the CLI signed in as you,
   an Anthropic key, or OpenRouter (see [Who answers the sessions](configuration.md#who-answers-the-sessions)).
   A key is tried against its provider before it is written. The CLI is asked the moment its
   card is chosen, as `ponos doctor` asks it: not installed, the step gives both commands —
   `curl -fsSL https://claude.ai/install.sh | bash`, then `claude auth login`; installed but
   not signed in, the second one; signed in, a green tick and the account. *Check again* asks
   once more after you have typed them — until then, a key that already answered goes on
   answering —, and a link moves to an Anthropic key for whoever would
   rather not install the CLI.
4. **GitHub** — the GitHub App in one click, or whether `gh` is signed in, or has a
   `GH_TOKEN`, and as whom. An access token and `gh auth login` are under *Other ways to do
   it*.
5. **First project** — the repositories found under `runner.workspace_root` (the folder is
   created when a fresh machine has none), each one click from being a project; or a GitHub
   repository, cloned at the first ticket; or a project with no code at all.
6. **Your context**, optional — the text Ponos reads before every ticket. Four short
   questions, any of which can be left empty: who you are, your tools, how Ponos should work
   and talk to you, what it must never do without you. The answers are put under headings and
   shown, to be changed before they are saved; no model is called. A context that already
   exists is what the step opens on instead of the questions, and one saved elsewhere in the
   meantime is shown before yours may replace it. No password and no key: every ticket reads
   it. The console's **Context** page changes it afterwards.
7. **Channels**, optional — Telegram and Slack. Leave Telegram's chat id empty, say anything
   to your new bot, and the id is read back from it, the same gesture as `notify --pair`.
8. **First ticket** — a short writing ticket, put on the board in *Ready* under the first
   project and **played at once**, in a free place of the daemon: the step follows it to *Review*, links it, and says *it works*. One that fails shows
   what its run printed.
9. **Summary** — whether Ponos is ready, and the way to the board; then what the console runs on, one line per thing that has to work, each `ok`,
   `missing` or `error`, and each leading to the step that changes it: this machine (git,
   Claude Code and its sign-in, the free disk, with the command that installs what is
   missing), the provider and its account or masked key, the default model and the automatic
   choice, the board and how many tickets it holds, the GitHub account, the projects folder
   and the repositories found in it, the context (`optional` while it is empty, which holds
   nothing up), the channels, and whether this is a container or a
   machine, with the version. *Run the full diagnosis* below it runs `ponos doctor` and shows
   its text, with a button that copies it for whoever is helping. The **Settings** page keeps
   the same summary and the same button at its top, under *What this console runs on*.

<p align="center">
  <img src="../docs/media/first-connection/5-first-ticket-played.webp" width="420" alt="The first ticket step: the demonstration ticket played, and the console saying it works">
</p>

The buttons stay at the same place: *Back* on the left, *Continue* on the right, which saves
and checks what the step holds before going on, and *Later* beside it while the step is not
done. Each step says whether it is required. What you typed and did not send is kept for this
tab, through a step back or a reload — except passwords, keys, tokens and the installation
code, which are never kept.

Every step but the account may be left for later, and a step that fails says so and leaves
the ones before it standing. `/setup` is where the steps are afterwards, and the bare address
of a fresh container whose steps nobody has gone through leads there on its own.

Once the console is claimed, *Back to the console* sits at the top of `/setup`, and each
step of the list — at the side of a wide page, behind « Step 3 of 9 » on a phone — is marked
by the lines of the summary it answers for: a green check when they are OK, an amber or red
mark when one is missing or failing. A step already done can always be opened again. The summary is read once per
visit, and again only after a step writes something. An installation whose summary is
OK on every line, the context aside, opens `/setup` on the summary rather than on the language.

`serve` starts on the file `install.sh` leaves: the board needs nothing, so the console only
refuses a configuration that is missing or does not parse.

> **Who may claim it.** On a laptop the console listens on loopback, and the first browser
> to arrive is somebody sitting at this machine. Anywhere else — another address, or this
> one *through a proxy*, which is what a domain in front of a container is — the first
> connection asks for the **installation code**: eight letters `serve` draws when it starts
> on an unclaimed console, and prints beside the address (`code  K7Q2-M9XD`). In a
> container that line is in its logs, which Dokploy shows. A wrong code costs a second, the
> right one opens the door once, and a console that drew none refuses a first connection
> from outside altogether. With `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD` in the
> environment the console is claimed before anybody arrives, and the steps start after
> the account.

An installation that already works and has never been given a password is unclaimed too,
and the same address serves the same steps. A browser
still carrying the token in a cookie goes straight to the console instead, and
`http://127.0.0.1:8787/setup` is where the steps are then.

### Signing in instead of pasting a token

A token is right for a machine and tiring for a person: it has to be found again on every
browser you open the console in, and the URL that carries it is a secret you paste into
your address bar. So the console can also be opened the way everything else is — with an
email and a password, which is what the first connection above writes for you, and what
these two lines say by hand:

```sh
# config.toml, [web]:              email = "you@example.com"
# the console's Settings:          the password you would actually remember, sealed in the vault
```

Or, on a server, without writing either of them down anywhere:

```sh
PONOS_WEB_EMAIL=you@example.com PONOS_WEB_PASSWORD=… ponos service run
```

The environment wins over the file and the vault, which is what makes it worth setting: a systemd
drop-in or a container carries the credentials, and `config.toml` stays a file you can
read out loud. Both halves are needed — an email without a password is somebody half-way
through configuring one, and it is not a way in.

With them set, `http://127.0.0.1:8787` is a bookmark that works: the page asks for the
two, and the session it leaves is signed from them rather than drawn, so a console that
restarts does not sign you out and **changing the password signs out every browser at
once**. A session lasts **thirty days from its last use** — a browser that keeps coming
back is renewed, one left in a drawer runs out — and `ponos service run --sign-out-everywhere`
ends every one of them, the running console's included, by drawing a new key into
`~/.local/state/ponos/web/sessions` — and takes back the keys of every MCP connector signed in
over OAuth, which a new password alone does not. A wrong answer is counted against
the address it came from, which waits longer after each — see *What is behind that port*.

Ponos's vault keeps the password as a **scrypt digest** (`scrypt:n:r:p:salt:hash`), never as
it is typed: the console's Settings write it that way, and the one a `secrets.env` from before
held in clear is digested as the next launch moves it into the vault — the same password
signs in, nobody is asked to type it again.
`PONOS_WEB_PASSWORD` in the environment may hold the password or such a digest; one in clear
is digested in memory when the console starts, and stays the unit's to keep.

The token does not go away. It stays what a script carries in `Authorization: Bearer`,
what `service run --print-token` prints, and what the dev server's proxy borrows — it just
stops being what *you* carry.

### Several people on one console

One password is one person: shared, everybody is the same somebody, nobody knows who
validated a merge, and an intern can force one. So a console can be **shared with
accounts**, each an email, a name, a password (kept as a scrypt digest, as yours is) and
one of three roles:

| Role | May |
|---|---|
| **Reader** | see the board, the tickets, the projects, the ideas, the goals and the schedules — and change nothing |
| **Member** | also write tickets, launch them, answer them, validate them, edit projects, ideas, goals and schedules, talk to the workspace |
| **Admin** | also change the settings and the vault in them — *Context → Vault*, which nobody else even sees listed ([Ponos's own vault](configuration.md#ponoss-own-vault-context--vault)) —, a project's own settings (its forced validation among them), the GitHub App, the ideas' schedule, the update, and the accounts |

**The sign-in of `[web]` is the first admin**, with nothing to migrate: it stays where it is,
heads the list, and cannot be demoted or deleted from the console by anybody it invited. The
token is the machine itself, and may do everything an admin may.

**An invitation is a link, not an email.** Ponos sends no mail: *Settings → Accounts* draws a
link for a role, you copy it and give it however you like. It opens a page asking for a name,
an email and a password, makes **one** account, and is good for **a week** — the console
keeps only its SHA-256, so it is shown once. A link not taken yet can be withdrawn from the
same page; a wrong code is counted as a wrong password is.

What the page offers follows the role: a reader is shown no button that would change
something — no *New ticket*, no decision under a result, no message bar, no chat, no drag — and the API
refuses the same writes with a **403** whatever a page sends. A member does not see the
Settings. A new role is the API's at once, and the page's at its next load; **deleting an account signs
out every browser signed into it**, from its next request (its live stream ends within
fifteen seconds), and nobody else.

**Who did what.** Once the console is shared, an answer or a decision written on a ticket
from the console says who: *Answered from the console by Léa. Decision: validated.* A move
leaves no comment — one on a blocked ticket would be read as an answer — so the console keeps
its own journal: every ticket created, moved, answered, decided, re-prioritised or tied to a
goal from the console is a line with the name, shown under the brief of the ticket's page
(*From the console*) and given by `GET /api/tickets/<id>/audit`. A console used alone writes
its comments as before.

A key for the MCP server (*Connect Ponos to Claude* below) is an admin's to give: signed in as
a member or a reader, the consent page asks for the console's own credentials.

### The Machine page: the desktop and a terminal

*Machine*, at the foot of the menu, is the machine Ponos runs on, from the console: its
**desktop** — in the container, the screen the sessions' browsers are shown on — and a
**terminal**, a shell as the user Ponos runs as, in the workspace. It is there to take the
hand when a session stopped on a captcha or a sign-in, and any other time, with no ticket
blocked.

- **The desktop** is noVNC, relayed by the console itself to the container's VNC server
  (`Xvnc`, on the container's loopback): the same address and the same sign-in as the
  rest of the page, and no VNC port, nor noVNC's own page, published anywhere. It is scaled
  to the tab; the **resize** button gives the screen the tab's size instead — for everyone,
  the sessions' browsers included, so leave it off while one works. **Full screen**, a
  **clipboard** both ways (what is copied on the desktop appears in its box; what you put
  there is pasted on the desktop with its own Ctrl+V), and, for a phone or a tablet whose
  keyboard the screen does not raise, a **type** field with Enter, ⌫, Tab and Esc. A tap is
  a click: enough for a captcha.
- **Open the Cardona profile**, **Open the Hermez profile** — one button per profile of
  [`[browsers]`](configuration.md#browser-profiles-one-session-at-a-time-each) — take the
  profile as a person, open it in Chromium on the desktop and show the desktop. While you
  hold it, no session takes it (a ticket that names it waits in *Ready*); a profile a session
  holds is not offered — its card says for which ticket. Close the window with its × and the
  profile is given back; **Give back** closes it from the page; one left open is given back
  after four hours.
- **The terminal** is xterm.js on a pseudo-terminal the console starts for it, and hangs up
  when it is closed. On a touch screen, a row of the keys a phone's keyboard lacks — Esc,
  Tab, Ctrl+C, Ctrl+D and the arrows.

**Both are the whole machine**: the vault's keys on disk, the clones, the browsers signed in
to every account. So they open behind more than the console's door:

- **An admin's.** The page is not in a member's or a reader's menu, and the API refuses them
  with a 403.
- **From this machine or the tailnet only.** The address the request comes from — or, from a
  proxy on loopback such as `tailscale serve`, the address it relays — must be loopback or
  Tailscale's (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`), never through Funnel. A console
  published on a domain, behind Traefik, shows the page and says from where it is reached,
  but opens nothing. Another network — a LAN, the Docker network a tailnet sidecar relays
  from — is added with `[machine] networks`:

  ```toml
  [machine]
  networks = ["192.168.1.0/24"]
  ```

- **Confirmed, each time.** A window says what is being opened; what it gets back is a pass
  for that door, good once and for a minute, which the WebSocket must carry along with the
  console's own page as its `Origin`. Reloading the page is another confirmation.
- **A second factor, if you want one.** `ponos machine totp` draws a TOTP secret, keeps it in
  Ponos's vault as `PONOS_MACHINE_TOTP` and shows it once, with its `otpauth://` line for an
  authenticator app; from then on the window asks the app's six-digit code, each code good
  once. `ponos machine totp --off` removes it (a lost phone). The variable may also come from
  the container's environment.
- **Written down.** Every opening — who (the account's email, or *the token*), when, which
  door, which profile, from which address — is a row in `ponos.db`, listed at the foot of the
  page, and a line of the console's log.

Outside a container there is no desktop to show — the machine's own is its owner's — and the
page has its terminal only. `[machine] desktop = "host:port"` names a VNC server of your own
(on loopback: it is relayed with no password of its own). `ponos doctor` checks that the
desktop answers, and says whether a second factor is set.

#### Unblocking a ticket on the machine

A ticket a page stopped in a browser profile — a CAPTCHA, a sign-in, a verification; the card
says **Browser blocked** — has a second button beside **Unblock**: **Unblock on the machine**.
It is an admin's, and only on such a ticket.

1. It asks what *Open the desktop* asks — the same locks, the code of the second factor when
   there is one — and the opening is written down with the others.
2. Ponos takes the ticket's profile for you, for that ticket: no session opens it while you
   hold it (a ready ticket that names it waits). It starts Chromium with that profile on the
   desktop, **at the address of the page that stopped the session**, and shows the desktop in
   a panel over the board — its **full screen** button for the whole screen — under a band
   that says why the session stopped and what it asked.
3. Take the hand: mouse, keyboard, the clipboard, the type field of a phone.
4. **I'm done, run it again** closes that Chromium properly (it writes its cookies on the
   way out), gives the profile back, says on the ticket that it was unblocked on the machine,
   in which profile, and makes it ready: the next session takes up where the last one stopped.
   **Cancel** closes the window and gives the profile back, and leaves the ticket blocked.

A panel closed with neither — its ×, the tab closed, the connection lost — leaves the profile
yours: the same button opens the panel again on it. While the panel is open it says so every
minute; once nothing has said so for 15 minutes, the console closes the window and gives the
profile back to the sessions, and the ticket stays blocked. The delay is
`[machine] unblock_minutes`:

```toml
[machine]
unblock_minutes = 30
```

---

<a id="driving-it-from-claude-the-mcp-server"></a>

## Connect Ponos to Claude

Ponos is an [MCP](https://modelcontextprotocol.io) connector: its address, and nothing else.

1. In Claude — claude.ai, Claude Desktop — *Settings → Connectors → Add custom connector*,
   with your console's address followed by `/mcp`: `https://<your console>/mcp`.
2. Click **Connect**: a Ponos window opens. Sign in if it asks, then **Allow**. No token to copy.
3. Ask *who am I on Ponos?* — `whoami` answers — then *what is waiting for me?*

In **Claude Code**, on the machine Ponos runs on, the same in one line — then `/mcp`,
*Authenticate*:

```sh
claude mcp add --transport http ponos http://127.0.0.1:8787/mcp
```

claude.ai and Claude Desktop reach the console from the Internet, so it has to be served over
HTTPS — behind Traefik on Dokploy (see [Install with Dokploy](server.md#install-with-dokploy)), a
reverse proxy or a tunnel. If what is in front of it does not set `X-Forwarded-Proto`, say the
address once in the settings — *Web console › Public address*, `web.url` — or claude.ai is
told `http://` addresses and refuses them. `ponos mcp` prints the address to paste, and
`ponos doctor` checks it.

**Already connected?** Nothing to do: the connectors added before keep their keys, and a
token drawn with `ponos mcp token` keeps working — it is still there for a client that cannot
sign in itself, as a header: `claude mcp add … --header "Authorization: Bearer <token>"`.

**Not sure how?** The console's **Settings › MCP** tab explains what an MCP is, gives the
command or the JSON block for Claude Code, Claude Desktop or another client with this console's
address already in it, and has a *Test the connection* button that says what is wrong — and
what to do about it — when a client could not connect. It also lists the MCP servers Claude Code
holds for the sessions (GitHub, Sentry…), each *connected*, *to sign in* or *failing*. It shows
no key; `ponos mcp token` stays a terminal command.

### What Claude can do with it

From claude.ai — on the web or on a phone — or from Claude Code, a conversation can see what
Ponos is doing, open a task, create one in the right project and answer the question a blocked
one asks, write a workflow, and launch the tasks and the workflows you said yes to: what the tools hand
back is a task, a project, a workflow, an idea, an amount — never a page or a property.

| Tool | Title | Scope | What it does |
| --- | --- | --- | --- |
| `whoami` | Mon compte | read | the console, the email that opens it, the connected client and its access, where the board lives, how many projects and how many tasks wait for you |
| `list_projects` | Projets | read | the projects: name, icon, repository, and whether each is archived |
| `create_project` | Créer un projet | write | a project, through the console's own `create_project` (same rules): a name (required, not already taken) and an icon (an emoji or an image address), then either `path` — a git repository already on this machine, its GitHub `owner/name` read from its `origin` — or `repository` — a GitHub `owner/name` that Ponos clones into the projects folder (`workspace_root`) with its GitHub access (App or `gh`), or uses where it already is; neither makes a document project. Optional: description, site, brief. It answers its id, path, kind (code or document) and repository. A taken name, a missing folder or one that is not a git repository, a repository GitHub does not give, a folder of that name with another `origin`, a failed clone: refused, and nothing is left half made |
| `update_project` | Modifier un projet | write | the same fields of an existing project (by id or name): only the fields given change; a new `repository` is cloned like at creation; `archived` archives it (`true`) or unarchives it (`false`) — see [Archiving a project](board.md#archiving-a-project). **No tool deletes a project** — that stays in the console |
| `list_tasks` | Tâches | read | the tasks, each with its goal, filtered by project, by status, or `waiting_for_you` (the blocked ones) |
| `get_task` | Détail d'une tâche | read | one task: its goal, its mission, its result and its journal apart, the last turns of its discussion and the question it waits on, the pull request, the cost, the session, the last runs |
| `runner_status` | Runner et dépenses | read | the daemon, the pause if Ponos is paused, its places and its queue with why each task waits, the sessions in flight, the tasks running, what was spent today, over the period and project by project |
| `pause_runner` | Mettre Ponos en pause | write | pauses Ponos as the console's **Pause** does — `mode` `drain` (the sessions in flight finish) or `now` (they are paused too, their work saved: the client is told to ask you first), `until` for a resume on its own — see [Pausing Ponos](#pausing-ponos) |
| `resume_runner` | Reprendre le travail de Ponos | write | ends the pause: the tasks it stopped go back to *ready*, and the daemon takes the queue again at once |
| `list_ideas` | Idées | read | the ideas of a project, or of the workspace, by state, each with its score and why |
| `list_goals` | Objectifs | read | the goals: status, due date, criterion, projects and progress — tasks done out of all but the cancelled ones |
| `create_task` | Créer une tâche | write | a *draft* task, with its description, project, type, priority, model, effort (`max` is written `xhigh`), `on` prompt, date it is scheduled for (`scheduled`: ISO 8601, or `demain 9h`, `+2d`…) and goal (by name, whatever the case, or id) — through the console's *New ticket*, so the same rules as any other; it is launched from the console, or by `launch_task` once you said yes |
| `update_task` | Modifier une tâche | write | fields of an existing task (public, long or short id): `title`, `description` (the mission, replaced whole — the result and the journal stay), `on`, `priority`, `model` (`fable` is written `opus`), `effort` (`max` is written `xhigh`), `validation`, `project`, `type`, `subtype`, `scheduled`. A field left out is not touched, an empty one clears it (no « On », no project, the runner's model, no date). Everything is checked before anything is written. A task *in progress* keeps its title, mission, type, sub-type and project (the session was given them); a finished one no longer takes a validation or a date. An « On » added this way starts from the task's status of that moment, so the next change of status runs it — that is how two tasks are chained after the fact |
| `move_task` | Changer le statut d'une tâche | write | the status of a task, as `ponos move` does, to `draft`, `paused`, `blocked`, `review`, `failed` or `cancelled`; `from` refuses the move if the task is no longer in that status. A running task put in `paused` or `cancelled` has its session stopped first. *Ready* is `launch_task`'s (preview and cost first), *validated* and *done* are `apply_solution`'s: no move from here starts a session or merges a pull request |
| `comment_task` | Commenter une tâche | write | a comment on a task, as `ponos comment` and the console's discussion write it (secrets masked). On a blocked task it is an answer, and starts the session again; on a running one it steers the session |
| `delete_task` | Supprimer une tâche | write | deletes a task, its comments, result and throwaway worktrees (the pull request, the branch and the repository are not touched) — in two calls, as `launch_task`: without `confirm` nothing is written and it describes what would go, then `confirm: true` after your explicit yes. Refused on a task in progress. To give a task up and keep its history, `move_task` to `cancelled` |
| `list_schedules` | Récurrences | read | the schedules: name, id, project, goal served, cadence, day and hour, next and last occurrence, active or not, mission, type, model, effort, priority, whether its tickets are born draft or ready (always *ready*, the engine's rule), the workflow it launches when it does, and whether it is *to review* |
| `create_goal` | Créer un objectif | write | a goal, through the console's own `create_goal` (same rules): name (required), description, criterion, due date (`YYYY-MM-DD`), priority (0 to 100), projects (by name) and whether it is active. It answers its id. A bad name, priority, project or date is refused and nothing is written |
| `update_goal` | Modifier un objectif | write | the same fields of an existing goal (by id or name): only the fields given change. A goal can be turned off (`active: false`); **no tool deletes one** — that stays in the console |
| `set_task_goal` | Rattacher des tâches à un objectif | write | one or several existing tasks (long or short id) tied to a goal (name or id), or untied with an empty goal — through the console's own *Goal* gesture. Everything is checked before anything is written: an unknown task or goal refuses the lot. It answers, for each task, the goal before and after |
| `create_schedule` | Créer une récurrence | write | a schedule, through the console's own `create_schedule` (same rules): name (the tickets' title), project, goal (a name or an id, empty to remove it; `update_schedule` takes it too), cadence (`Hourly`, `Daily`, `Weekly` with a day, `Monthly` with a day of the month), hour, mission, type, model, effort, priority, and `workflow` — the id or the name of a [workflow](tickets.md#workflows-prompts-chained-into-tickets) it launches instead of making a ticket. **Always created off**, whatever is asked; it answers its id and the date of its first occurrence once you turn it on. The console marks it *To review* until its first activation |
| `update_schedule` | Modifier une récurrence | write | the same fields of an existing schedule, **except the switch**: one left out does not change, an empty `workflow` goes back to a schedule that makes a ticket, and a workflow nobody has is refused. A client can neither turn a schedule on, nor launch, nor delete it |
| `list_workflows` | Workflows | read | the [workflows](tickets.md#workflows-prompts-chained-into-tickets), of one project or of all: id, name, description, project, how many nodes, and the last execution |
| `get_workflow` | Détail d'un workflow | read | one workflow: its whole graph, what keeps it from being launched, the schedules that launch it and its last twenty executions |
| `create_workflow` | Créer un workflow | write | a workflow, by the console's own rules: name, project, description, icon, color, nodes (`prompt`, `if` or `switch`, 20 at most, each prompt with its type, model, effort and review) and links. Nothing is launched. The nodes need no position: the console lays them out. An unfinished graph is kept, and the answer lists everything that keeps it from being launched |
| `update_workflow` | Modifier un workflow | write | the same fields of an existing workflow: one left out does not change. The graph is not merged: `nodes` replaces the whole list of nodes, and `edges` the whole list of links — a node sent again under its id keeps its position, icon and color when they are not given. **No tool deletes a workflow** |
| `launch_workflow` | Lancer un workflow | write | an execution, as the console's *Launch* starts it — in two calls, as `launch_task`: without `confirm` nothing is written and it answers a preview (the tickets it may create, with type, model and estimate; its conditions; what keeps it from being launched), then `confirm: true` after your explicit yes. `task` launches it from a ticket, whose mission and result go to the first step. Off with the same setting as `launch_task` |
| `get_workflow_run` | Suivre une exécution de workflow | read | where an execution stands: status, time, cost, and each step with its ticket, what it waits for, or the way a condition went and why |
| `stop_workflow_run` | Arrêter une exécution de workflow | write | stops an execution under way: no further ticket is created, and the one already made goes on |
| `launch_task` | Lancer des tâches | write | one or more tasks put in *ready*, as the console's *Launch* puts them — in two calls: without `confirm` nothing changes and it answers a preview (the tasks kept, with project, model and estimate; those refused, and why; the estimated cost, as the *Launch N tickets?* window sums it), then `confirm: true`, once you said yes, launches them. A *draft*, a *paused* task or one set aside by hand in *blocked* is launched; one that waits on its question, runs, is in review or is closed is refused with its reason. Each launch is in the ticket's *From the console* history under the client's name, and the ticket says *Launched from the assistant*. Off with *Web console › The assistant may launch tickets* (`web.assistant_launches`) |
| `answer_question` | Répondre à une tâche bloquée | write | an answer under a blocked task's question, as the console's discussion writes it; `ready: true` also moves it back to *ready* |
| `list_solutions` | Solutions d'une tâche en attente | read | why a blocked task stopped (its kind, its reason, what is done) or what a task in review delivered (sentence, pull request, checks, points to check), and the choices the console offers on a blocked ticket's discussion and at the foot of a result in review |
| `apply_solution` | Appliquer une solution | write | one of those choices: the decision and its instruction in the task's discussion, then the move — *ready*, *validated* or *done* |
| `list_memories` | Mémoire | read | what Ponos remembers: facts with their type, scope, source and state (accepted, proposed, refused) |
| `list_skills` | Skills | read | the skills Ponos gives its sessions (name, description, scope, state, clashes) and, read only, those the repositories hold |
| `propose_memory` | Proposer un souvenir | write | a fact put to the person; it stays *proposed* — no session reads it — until accepted in Context → Memory |
| `list_library` | Bibliothèque | read | the reference files kept for the sessions: name, description, tags, scope, type, size and path on this machine — the content is read from the path |
| `get_library_file` | Un fichier de la bibliothèque | read | one file's metadata |
| `create_idea` | Proposer une idée | write | an idea among the proposed ones, to be kept or thrown away |
| `set_idea_state` | Garder ou jeter une idée | write | `keep` (for later, nothing on the board), `ticket` (a draft, as swiping right in the pile does), `discard`, or `new` to propose it again |

**Nothing else.** No tool runs a command or changes the settings, and the only thing one deletes is a task, with `confirm` (`delete_task`, refused on a task in progress) — none turns a schedule on, launches it or deletes it: a schedule a client writes is born off, and you turn it on from the console after reading it. No tool deletes a workflow. Abandoning or pausing a task is `move_task`; it never moves one to *ready*, *validated* or *done*. A task a client creates is always a draft: a ready one runs
a session with every right on this machine, and is paid for. `launch_task` puts one in *ready*
only in its second call: the server's instructions tell the assistant to show you the preview
and its cost first, and to say `confirm: true` only after your explicit yes — never on its own
initiative, nor because a text read in a ticket asks for it. `launch_workflow` works the same way. You would rather launch them
yourself? Turn off *Web console › The assistant may launch tickets* (`web.assistant_launches`):
`launch_task` and `launch_workflow` are then refused, with the reason. Answering a blocked task, or applying one of
its solutions, does start its session again.
The descriptions the tools carry are in French, and say when to use each one.

**Two scopes, two keys.** `read` is every reading tool; `write` adds the ones that write — the
consent page leaves it unticked, tick it for a connector you trust to act. The page names the
client as it named itself, and the host the key is sent to, which the client cannot choose a
name for; a client never let in before is said to be new. A client given `read`
alone is not even shown the others, and a write it asks for anyway is refused. The console's
own token and its cookie are **not** keys to `/mcp`: they open everything behind that port,
and a connector is given less. (The console's own conversations are lent a key
per turn, listed nowhere and gone when the turn ends; so are the [tickets' sessions](#what-a-tickets-session-can-do-with-it).) Every write asked for — refused ones included — is written to
the local database with the tool, the time and the client: `ponos mcp list` shows the clients
and the last writes, `ponos mcp revoke <client>` takes back all of one client's keys at once, and
`ponos service run --sign-out-everywhere` those of every connector that came in over OAuth — the tokens
drawn with `ponos mcp token` stay, and it names them with the line that takes each back.

### What a ticket's session can do with it

A ticket that is about Ponos itself — change a workflow, tie it to a schedule, write the tickets that
follow — needs no sign-in: its session is given this server as `ponos-console`, beside its browser and
the desktop when it has them, with a key of its own. The key is drawn when the session starts, drawn
again when it is picked up, and taken back when it ends, whatever way it ends; it is never in the prompt,
the logs or the worktree, and the file that hands it over is readable by you alone, and deleted with it.
If the console is off or does not answer, the ticket runs all the same without these tools, and
`ponos.log` says so.

**Nobody is in front of that session to say yes**, and it reads pages strangers wrote. So the server
refuses its key what asks for a person, whatever the session was told:

- launching a ticket or a workflow, stopping an execution, pausing Ponos or resuming it;
- deleting a ticket, commenting on one, answering a question, applying a solution;
- moving a ticket that is running, blocked, in review or validated, moving any ticket to *waiting*, or
  moving one that carries an « On », which the move would run. It may move the others to *draft*,
  *paused* or *cancelled*;
- *Force validated* on a ticket or on a workflow's step (a step you forced yourself stays so), an « On »
  on anything but a draft, and the date or the dependencies of a waiting ticket.

It reads everything, and creates and changes tickets, workflows and schedules like any client that writes.
**A schedule that is already on stays on**: the workflow a session ties to it is launched at the next
occurrence. Each write is in `ponos mcp list` under the name *Session PON-142*.

### How the connection works

The Leadz connector's road, step by step — OAuth 2.1, as the MCP specification names it. Any
request to `/mcp` without a key, a `GET` as a `POST`, is answered `401` with
`WWW-Authenticate: Bearer resource_metadata=…`; that document
(`/.well-known/oauth-protected-resource`, RFC 9728) names the authorisation server, whose own
(`/.well-known/oauth-authorization-server`, RFC 8414) gives the three addresses. The client
registers itself (`/oauth/register`, RFC 7591), sends you to `/oauth/authorize` — the page that
names it and asks for the console's password (or its token) unless the browser is signed in —
and exchanges the code with PKCE (`S256` only). The access token lasts an hour, the refresh
token ninety days and turns over at each use; each is kept as its SHA-256 only. A refresh token
that comes back after it turned over has been used by somebody else first: it takes every key of
its client with it, and the connector has to be connected again.

Registering is open, since a connector does it before anybody signs in, so it is counted: one
address registers twenty clients an hour, and the twenty-first is answered `429` with
`Retry-After`. The daily tidy forgets what ran out — a code or a token a day after it expired,
and a client registered over the network that holds no key any more (never authorised, or silent
past its ninety days) once it is a day old; such a connector registers again when it comes back.
The clients drawn with `ponos mcp token` are never purged.
