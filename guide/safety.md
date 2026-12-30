# Safety

[The guide](README.md) · [Ponos](../README.md)

What keeps a session away from what it should not touch.

## What protects your code

An agent working with nobody there to stop it needs a frame. Eight guardrails, all of
them on the program's normal path:

- **The main repository is never touched.** Every ticket gets a disposable `git worktree`
  on its own branch. Your working copy, your uncommitted files and your current branch
  stay exactly as you left them — and two tickets on the same project can move at once.
- **The agent commits, the runner publishes.** Pushing a branch and opening a PR are
  outward-facing gestures: they happen afterwards, once it is established that there are
  commits at all. A session that declares itself done without committing anything is
  blocked — unless the worktree is clean and its report says the work happened outside the
  repository (a Dokploy setting, a redeployment, a DNS record, tickets created elsewhere):
  that ticket is *Done*, its report written into the page, since there was nothing to
  commit. Uncommitted changes, or a report saying it changed the code, still block it.
- **A session that stops without its report is asked for it, once.** No `ANSWER.md` on a
  ticket that needs one, or — on a code ticket — no commit, no change and no `RESULT`
  line: the runner picks the same conversation back up (`claude --resume`) and asks it for
  the account of what it did, and for nothing else. Only if that fails too is the ticket
  blocked, and a ticket is never picked up this way twice (`ponos.db` remembers it). A
  session that answered a question you asked in a comment — *what is X?* — and has nothing
  left to do ends `RESULT: ok`; one that still says `blocked` without asking anything, with
  its deliverable there, goes to *In review* rather than back to *Blocked*.
- **An ambiguous ticket is not guessed.** The prompt explicitly asks the agent to answer
  `RESULT: blocked` and stop rather than decide in your place. The ticket goes to the
  `blocked` status with the question in a comment — laid out by the runner, one line per
  idea: what is done (with its link), why it stops, then the question in one of three
  kinds the session chooses. **Yes-no** ends on `→ yes / no`; **choice** numbers two to
  four options on one line, so that `2`, *la 2* or the option's own words answer it;
  **free** is the question alone, saying what to give. The session hands these over as
  `DONE:`, `WHY:`, `QUESTION:`, `MODE:` and `OPTION:` lines before its `RESULT`; the
  checks go under « What was done » on the page, and the steps stay in the run journal. However it arrives — from
  Telegram or Slack, from the console, from the MCP — the answer reaches the next run with the
  question and the option it chose. A prompt file of your own that does not ask for these
  lines blocks as before, with its `RESULT` line as a free question.
- **A failing ticket takes only itself down.** The others in the same run carry on. Its
  worktree is kept for the post-mortem, and the session ID reopens the conversation
  exactly where it stopped: `claude --resume <id>`. The next attempt picks that same
  branch up — rebased onto the base branch first — rather than starting from nothing or
  refusing the ticket because the branch is there.
- **Answering a comment cannot change anything.** A conversation runs in the repository
  itself, but under `reply_permission_mode` — `plan` by default, which Claude Code cannot
  write from. Asking it a question in a comment can cost you a minute of its time and
  nothing else.
- **A session acts on Ponos with a key that launches nothing.** It is lent one to the console for as
  long as it runs, and the server refuses that key what takes your yes — launching, deleting,
  answering, deciding, resuming: see
  [What a ticket's session can do with it](console.md#what-a-tickets-session-can-do-with-it).
- **Rules the agent cannot ignore: the guards.** What a prompt asks, a session can forget;
  what a `PreToolUse` hook of Claude Code refuses, it cannot. Before each tool, Ponos checks
  the call against the `[guards]` of `config.toml` and of the project's own `.ponos.toml`
  (read on the base branch, not the ticket's): `read_only` paths (read, never written),
  `forbidden` paths (neither), `commands` (regular expressions looked for in each Bash
  command), and three git actions — a push to `main`, `master` or the base branch, a force
  push, a branch deletion — refused unless `allow_git` names them. A project's lists add to
  the file's, and its own `allow_git` replaces it; one project's rules never reach another.
  The agent is told the reason and changes its way; the refusal is a `Guard` line in the
  ticket's journal, and the project's settings page lists the rules and the latest refusals.
  ```toml
  # .ponos.toml, at the root of the repository
  [guards]
  read_only = ["LICENSE", "**/package.json"]
  forbidden = [".env", "secrets/**"]
  commands = ["terraform\\s+destroy"]
  ```
  It is a net, not a prison: a Bash command can write a file in a hundred ways, and the hook
  spots the usual ones (redirections, `sed -i`, `rm`, `mv`, `cp`, `tee`…). A hook that cannot
  read its rules lets the session go on rather than stopping the ticket.
- **A ticket that is not code pushes nothing.** A *Writing*, *External action*,
  *Publication* or *Diagnostic* ticket has no branch: what it produces — a report, a
  journal of what was done — goes into the ticket's result, and its session is told to
  change no repository. A guard holds it to that, wherever the session is: every
  `git push` and every `gh pr create` is refused, and so are those of a publishing session
  and of an `On` prompt. A session that commits anyway keeps its commits on a local branch
  of the project's repository; the ticket names the files and the branch, and says that
  its type opens no pull request. A ticket born from a schedule has the schedule told too,
  in a comment on its page — *its session writes into the repository* — for its mission to
  be corrected: a journal kept in a file whose commits are never merged is a journal the
  next pass never reads. The way out, for a ticket that really delivers files — an
  article written into a repository, a migration carried out with its pull request — is a
  line of its own in its mission (or its schedule's, or the `On` prompt):
  ```
  deliver: pull_request
  ```
  A *Code* ticket is not concerned: its session commits, and the runner pushes its branch
  and opens its pull request, as ever.
- **One scheduler, never two.** The daemon holds a file lock for as long as it lives: a
  `ponos run` that finds it held asks the daemon to look rather than starting tickets
  beside it, so no ticket is claimed twice and no place counted twice.
- **A restart never kills a session.** The sessions are not the daemon's children, and each
  is written down in `ponos.db` with its ticket: a daemon that restarts — an update, a crash,
  `ponos service on` — takes them back and finishes their tickets.
- **A ticket is never stuck for good.** A ticket still marked *in progress* under this
  host's name, with no session written down for it and none being followed, was abandoned —
  by a reboot or a crash between two sessions. It goes back in the queue with a comment
  saying so, instead of sitting claimed forever, its *Progress* line emptied. Tickets claimed by another machine are left alone — which
  machine claimed one is the *Runner* column, and a board without it is taken to be run
  by a single machine: there, every ticket in progress no run is holding goes back.
  `ponos doctor` says which columns are missing and what each one switches off. One
  exception, and it is the point of the next guardrail: a ticket abandoned *mid
  publication* is never silently redone — it goes to *Blocked* asking whether the thing
  went out.
  Its run in the journal is closed too, *failed* on `worktree.interrupted` at the time of
  its last step, so the console and `ponos logs` never count it as still going; a run whose
  session is still alive is left as it is.
- **Nothing reaches the outside world without your column.** A merge, a post, an email:
  the runner does none of them until a human has moved that ticket to *Validated*. A
  session cannot put itself there, and no configuration key merges a pull request the way
  `open_pull_request` opens one.
- **A red job is never merged.** Before every merge the runner reads the pull request's
  checks: one that failed blocks the ticket (`merge.checks-failed`, the jobs named), one
  still running leaves it *Validated* until they are done. That is the runner's own rule; the
  repository's is the **branch protection** on its base, which also stops a merge made by
  hand. On GitHub: *Settings → Branches → Add branch ruleset* (or classic protection) on
  `main`, *Require status checks to pass*, and pick the jobs of your CI — or from a
  terminal, with the names `gh pr checks` prints:

  ```sh
  gh api -X PUT repos/<owner>/<repo>/branches/main/protection --input - <<'EOF'
  {"required_status_checks":{"strict":false,"contexts":["core (3.11)","quality"]},
   "enforce_admins":false,"required_pull_request_reviews":null,"restrictions":null}
  EOF
  ```

  This repository requires `quality`, `frontend` and `image`.

One thing to know: by default the runner starts the session with
`permission_mode = "bypassPermissions"`, because a session with nobody to ask cannot ask,
and would stall on the first test it needs to run. The isolation comes from the worktree,
not from the permission model. If you would rather have it the other way round,
`"acceptEdits"` forbids unapproved shell commands — at the cost of sessions that stop
often.

And one thing to weigh, if you use *Validated*. A publishing session runs under that same
permission mode, and its work is by definition **outward-facing**: it uses the credentials
that machine holds — an MCP server, a CLI already logged in, a key in the environment — to
post, send or deploy. The worktree protects your code; nothing protects an account the
machine can already write to. Which is why that session is started by one gesture and one
only, why it is told to publish what the page holds rather than to decide anything, and why
it is asked to stop rather than improvise when the tool it needs is missing. Read the
ticket before you validate it: validating is the trust boundary of this whole tool. If the
board is shared with people you would not hand those credentials to, leave the column out
— without it nothing in the runner reaches outside your repositories.
