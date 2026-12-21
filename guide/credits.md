# Credits and limits

[The guide](README.md) · [Ponos](../README.md)

What happens when the subscription's window is spent, and how to stop before it.

## When the credits run out

A Claude subscription is metered in windows: a few hours of work, then the CLI answers
*usage limit reached* to everything until the window rolls over. A runner nobody is
watching reads that as every other broken session — and one spent window costs a whole
board, because each ticket it touches comes back as a failure with a log to read, and by
the time the credits return there is nobody left to put any of them back.

So it waits instead. When a session dies on the quota:

- **the ticket goes back to *ready*, ticked as waiting for credit** — and not to
  *blocked*, which is the column that means *you* are needed; a column that also means
  "come back at six" has stopped saying anything. A comment says why and asks nothing of
  you. Its branch, its worktree and whatever it had already committed are left exactly as
  they are, and so is its session: once the credit is back, the daemon picks that very
  conversation back up rather than starting the ticket over;
- **nothing else is started**. The wait is written to
  `~/.local/state/ponos/ponos.db`, and the daemon reads it at every free place and starts
  nothing at all meanwhile: no session, no claim, no answer in a thread. What was queued behind it is ticked the same way, rather than
  sitting in *ready* looking like a runner gone quiet;
- **the daemon carries on once it is over**, and it takes the ticked tickets *first* — before
  anything else in *ready*. They are the ones already half done, and a board that spends
  the returning credit on starting things rather than on finishing them is a board that
  never finishes anything. Claiming one unticks it.

How long it waits is what Claude Code said. `Claude AI usage limit reached|1758031200` is
the CLI naming the moment; when it names none, the wait is a quarter of an hour and a
session that finds the limit still standing simply writes a new one. Guessing a full window would
be the expensive mistake — what was hit is the *end* of one, and it may be a minute away.

`ponos status` says how much of it is left, and the console says the same thing at
the top of *Live*, because a daemon that runs above a board that does not move has only one
honest reading otherwise: it is broken.

The `Waiting for credit` checkbox is a tick and not a status for a reason: what waits is
still *ready*, and the tick is the note saying why nobody has got to it yet.

A sign-in that expired is waited out the same way. When a session dies on *Failed to
authenticate: OAuth session expired and could not be refreshed*, the ticket goes back to
*ready* without being blocked, nothing else is started, and one notification asks you to
sign Claude in again (`claude auth login`). No clock ends that wait: the daemon asks
`claude auth status` at every free place, and the first answer that finds Claude signed
in again carries on by itself, with the ticket it put back.

The daemon does not wait for a session to die to find it out. Every five minutes, beside
the places — the queue empty, out of credit or under the reserve alike — it asks
`claude auth status`, which starts no session and spends nothing. Claude counts as signed
out when it says so, or when the date its sign-in ends (`loginExpiresAt`: a
`claude auth login` has a fixed end that using it does not push back) is past; a
`CLAUDE_CODE_OAUTH_TOKEN` counts as signed in. Then, on Telegram and Slack:

- **one alert** when it is found: « Ponos est déconnecté de Claude — reconnecte
  (`claude auth login`), le travail reprend tout seul », with since when and how many
  tickets wait (*ready*, and waiting for credit);
- **a reminder** an hour in, then every four hours, for as long as it lasts — when the
  last one went is kept in `ponos.db`, so a restarted daemon does not send it again;
- **one alert on the way back**, « Ponos est reconnecté à Claude — le travail reprend »,
  with how long it lasted;
- and, signed in, **once a day in the last three days** of a sign-in: « la connexion de
  Claude se termine le JJ/MM à HH:MM — relance `claude auth login` avant ».

While it lasts, a usage that cannot be read is not reported as *unknown* on top of it: the
sign-in is the one thing you are told about.

Set `runner.wait_for_credits = false` to have the old behaviour back — an exhausted quota
reported as the session failure it looks like. There is one case for it: an
`ANTHROPIC_API_KEY` runner, which is billed per token and hits nothing to wait for.

### When the network is cut

A session that ends on `EAI_AGAIN`, `ECONNRESET`, `ENOTFOUND`, an overloaded API or a
5xx is not a question and not a failure of the ticket. It is not blocked: a comment says
`↩️ network cut, new try at HH:MM`, and the ticket goes back in line — *Ready*, or
*Validated* for a publication, which then resumes the publication already validated
instead of proposing its texts again — dated 5, then 15, then 45 minutes later, its
conversation carried on. Before each new try Ponos checks that the API answers; a session
is never paid for nothing. After `runner.network_retries` tries (3; `0` turns this off)
the ticket stops on the real cause, *Network or API cut* (`session.network`). The history
has a `network-retry` entry for each, and what the sessions cost counts in the day's total.

### What a session may do alone

`[permissions]` is a policy every session reads — it is put in the prompt of every ticket
that works, a document ticket and a publication included — so that it stops asking the
same question twice. It has two lists of sentences, written in your own words and edited on
the *Execution* page of the Settings, where the defaults are shown and can be changed:

- `allowed` — what a session does without asking. By default: tag and publish a release of
  the project's repository after the merge into `main`; clone a missing repository of the
  project's GitHub owner, or of an owner `[github]` names, and create its Ponos project;
  re-run a CI; merge a validated pull request.
- `ask` — what always waits for your word, the ticket ending blocked with the question. By
  default: publishing on a public registry, opening a pull request or an issue on somebody
  else's repository, anything that sends a message to someone but you, deleting production
  data, changing a DNS, spending money.

A list the file does not carry is the default; a list written `[]` is an answer — nothing
allowed, or nothing held back. Two things hold whatever the lists say. A session that needs
a `sudo` password, an `npm login` or a code received by e-mail cannot be given one, so it
does not ask yes or no: it prepares the exact commands, ends blocked with the code
`access.sudo` or `access.credentials` (`CODE:` and one `COMMAND:` line each, next to the
other lines of the question) and the ticket starts again by itself when you answer « fait ».
And a ticket aimed at another repository than its project's — one of the project's GitHub
owner, or of an owner `[github]` names — is not a question when `allowed` lets the session
clone it: it creates the project and attaches the ticket there. An installation that already
wrote its own lists keeps them: nothing rewrites `config.toml`.

### Stopping before the wall

Waiting for a spent window is the cure; not spending it all is the treatment.
`runner.credit_reserve_percent` is the share of each window the runner refuses to touch —
5 by default, so it starts nothing past 95 % and there is still a subscription left for
the terminal *you* open. Settings › Credits says it the way you think it — « Stop at 95 % »,
from 50 to 100, saved as `100` minus that — and shows both windows, with their reset hour and
the hour of the reading, beside it. A change counts at the next free place, without restarting the runner.

It reads the same two figures Claude Code's own `/usage` shows — the session window and
the week — by asking the endpoint `/usage` asks, with the sign-in the CLI already keeps
(`~/.claude/.credentials.json`, or `CLAUDE_CONFIG_DIR`; read, never written), at most every
three minutes. When that fails it falls back on Claude Code's own cache, but only while it is
under fifteen minutes old — an interactive session refreshes it, the runner's headless ones
never do. It takes the more constraining of them: 20 % of the week and 97 % of the
session is 97 % spent. Past the line:

- **nothing new is started**: not a ticket, not a publication, not an answer in a thread;
- **what is running is not killed** — it finishes. Stopping a session halfway to save
  credit would spend what it has already cost and get nothing for it;
- **everything that costs no credit carries on**: a pull request you validated this
  morning is still merged this afternoon, merged ones are still closed, the board is still
  swept. That is the whole difference between this line and a spent window, which stops
  every new session outright;
- **the tickets it did not start are ticked as waiting for credit** where they stand, and
  come back first when the window rolls over;
- **you are told once**, at the line and again on the way back — not at every look. Four
  hours at a ten-second cadence is fourteen hundred looks, and a phone that rings on each
  of them is a phone that stops being read.

The reading is taken again at every free place: the sessions in flight are what fills the
window. `0`
spends the lot, which is what the runner did before this setting existed; `50` is the most
it will accept. If there is no reading under fifteen minutes old — the endpoint does not
answer, the sign-in expired, a payload whose shape changed — the usage is *unknown*, never
0 %: `ponos status` and `ponos doctor` say « usage unknown — last read 19/11 15:44 », you
are told once, and the runner carries on as it does at `0`, because a runner that stopped
working over a failed lookup would be a far worse failure than the one this guards against.
The line applies again at the first fresh reading.

### Spending limits

`[budget]` draws three lines in dollars; empty is no limit, which is where an installation
starts. They count what the Claude CLI reports a session cost: **on a subscription, that is not
necessarily what you pay**.

- **`budget.daily_usd`** is read where a session is about to *start*, against what the
  sessions started since local midnight cost — every one of them, those that name, classify
  or repair a ticket included, each written down the moment it ends. A cost the database
  refuses is not lost: the error goes to `ponos.log`, the line waits in `spending.owed` beside
  `ponos.db`, counted all the same, and the next session written down takes it along. Past it nothing new begins — not a ticket, not
  a publication, not an answer in a thread — and what is running finishes. The ready tickets
  are ticked as waiting, Telegram and Slack are told once, and the console shows a banner;
  merges and everything else that costs nothing carry on. It lifts at midnight.
- **`budget.per_ticket_usd`** is handed to each session as `--max-budget-usd`: the CLI stops
  at the limit, between two steps, and the ticket goes to *blocked* with the reason. Answering
  it starts a new session, with a new allowance.

- **`budget.on_usd`** (one dollar when the line is absent; empty or `0` for none) is the same
  ceiling for one execution of a ticket's [`On` prompt](tickets.md#a-prompt-on-every-change-of-status).

**Told before the limit.** At 80 % of `daily_usd`, then when it is reached, a desktop
notification and a message on your channels — each once a day.

**No limit is said, with a figure to start from.** `ponos doctor`, the dashboard and Settings →
*Models and costs* → *Spending limits* say so while `daily_usd` is not set, and propose an
amount from the 30 days before today:

1. the cost of each day anything was spent (a day Ponos was off is not counted, nor is today);
2. days far above the others are set aside — above the third quartile plus 1.5 times the
   interquartile range, and never below twice the third quartile — so that the day a loop ran
   away does not set the limit meant to stop it;
3. the highest day left, plus 20 %, rounded up to the next $5.

With fewer than five days of spending, nothing is proposed. Nothing is ever set for you.

The cost of a session that ended *blocked* or *failed* is written in the ticket's **Cost** like
any other — it was paid for all the same, and the daily limit counts it.

### Before a ticket starts: the estimate

The limits stop a session once it has spent; the estimate says beforehand what a ticket is
likely to cost. The « New ticket » form, a card in *Ready* and the page of a ticket in *Ready*
or in the drafts read « ≈ $0.80 · 5 min, up to $2.40 »: the median cost and duration of the
tickets like it that ran, and their 80th centile — what one ticket in five went past. The
tooltip says how many tickets it stands on; `GET /api/tickets/<id>` answers it as `estimate`,
and `GET /api/estimate?project=<id>&type=code&subtype=bug&model=` for a ticket being written.

It is read off the run journal in `ponos.db`, not asked of a model. A ticket's runs are added
up — one stopped on a question and taken again is one bill — and the tickets compared with
are, in this order, those of the same project, type, sub-type and model (the model only when
the ticket names one), then of the same project and type, then of the same type: the first of
the three with at least five tickets. Fewer than five everywhere, or no cost reported,
and nothing is shown — not a zero. The sub-type is written into the journal
from this version on: the runs before it are compared on their project and type.
