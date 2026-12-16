---
name: Safety
title: What protects your code — and your accounts — when Claude Code works alone
description: Ponos runs Claude Code with nobody watching, so the frame is written in the code rather than asked in a prompt: nothing merged or published without your yes, one disposable worktree per ticket, hooks that refuse forbidden actions, keys kept out of tickets, a console on 127.0.0.1 — and what it does not guarantee.
---
A coding agent that works while you sleep is only useful if what it does while you sleep can be undone. Ponos's answer is not "trust the model": every ticket comes back to you before anything leaves your machine, and the rules that matter are enforced by the program, where a session cannot talk its way past them. Here is each of them, what it really does, and where it stops.

## Nothing ships without your yes

A merge, a post, an email: the runner does none of them until a person has moved that ticket to *Validated*. A session cannot put a ticket there, and no configuration key merges a pull request the way `open_pull_request` opens one — [merging is the only gesture](https://the-ponos.app/docs/tickets/#merging-is-the-only-gesture).

- **Validating is a validation of the commit you read.** The head of the pull request is recorded when the ticket goes to *In review*. If another commit landed since, Ponos does not merge: the ticket comes back to *In review*, its comment naming both commits, and the new one is what your next *Validate* covers.
- **A red check is never merged.** Before every merge the runner reads the pull request's checks: a failed job blocks the ticket and names the job, one still running leaves it *Validated* until it is done. Ponos never asks GitHub for an automatic merge (`--auto`): a merge that lands quietly twenty minutes later is a merge nobody watched — [Validated, and what it sets off](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off).
- **A publication is prepared, not published.** The post or the email is written into the ticket, word for word; it goes out when you validate it, and not before.

{{shot use-cases/code | The ticket's window in the Ponos console, In review: its result lists the files changed and links the pull request, CI green, cost $0.84. | A code ticket back in *In review*: what changed, the pull request and its CI. Nothing is merged until you move it to *Validated*.}}

## One disposable worktree per ticket

- **Your repository is never touched.** Every ticket gets its own `git worktree` on its own branch. Your working copy, your uncommitted files and your current branch stay exactly as you left them, and two tickets on one project move at once.
- **The agent commits, the runner publishes.** Pushing a branch and opening a pull request happen afterwards, once there are commits at all — never from inside the session.
- **A ticket that is not code pushes nothing.** A text, an external action, a publication or a diagnostic has no branch: every `git push` and every `gh pr create` its session tries is refused.
- **A failing ticket takes only itself down.** Its worktree is kept for the post-mortem, and the session can be reopened exactly where it stopped (`claude --resume`) — [what protects your code](https://the-ponos.app/docs/safety/#what-protects-your-code).

## Guards in code, not in the prompt

What a prompt asks, a session can forget; what a Claude Code `PreToolUse` hook refuses, it cannot. Before each tool, Ponos checks the call against the `[guards]` of your `config.toml` and of the project's own `.ponos.toml` — read on the base branch, not on the ticket's, so a branch that rewrites the rules is not the one that applies them.

```toml
# .ponos.toml, at the root of the repository
[guards]
read_only = ["LICENSE", "**/package.json"]
forbidden = [".env", "secrets/**"]
commands = ["terraform\\s+destroy"]
```

Paths read but never written, paths neither read nor written, commands looked for in every Bash call, and three git actions — a push to the default branch, a force push, a branch deletion — refused unless `allow_git` names them. The agent is told why and changes its way; the refusal is written into the ticket's journal, and the project's settings list the rules and the latest refusals.

{{shot safety/guards | The Guards card of a project's settings in the Ponos console: read-only and forbidden paths, forbidden commands, git actions refused, and the latest refusals with their ticket. | A project's guards, and what they refused: a push to `main`, a write to `.env`, a force push, an edit of `package.json` — each stopped before the tool ran.}}

## Your keys never go in a ticket

A ticket is a page of the board, a prompt, a transcript and sometimes a pull request — the worst place for a token. So keys stay where they already live: the GNOME keyring, `pass`, Bitwarden, the environment, or Ponos's own vault (*Context → Vault*), where each entry is sealed on its own with AES-256-GCM under a key kept outside the file.

- **A project gets the keys it is granted, and no others.** They reach its sessions as environment variables; the prompt gives their names, never their values. Ponos's own variables are never handed to a project.
- **A value read is a value masked.** Every value read — and every value of Ponos's vault, given or not — is replaced by `••••` before it goes out: comments, results, transcripts, the log, Telegram and Slack, the console's answers, what `gh` is handed for a pull request.
- **The console warns before you paste one.** A message that looks like a token is held back once, with the reason, before it becomes a comment — [keys a ticket may use](https://the-ponos.app/docs/configuration/#keys-a-ticket-may-use-the-vault).

{{shot safety/vault | The Vault tab of the Ponos console: four entries, each with its variable name, the projects it is given to and its description, and no value shown. | Ponos's vault: which project gets which key. A value is never shown again — replaced or revoked, never read back.}}

## A console that stays on your machine

Anything that can talk to the console can start a Claude Code session as you, so its door is narrow on purpose — [what is behind that port](https://the-ponos.app/docs/console/#what-is-behind-that-port).

- **It listens on `127.0.0.1`.** Bound to any other address with neither a token nor a sign-in, it refuses rather than serves, and a password or a token typed wrong makes the next try wait longer.
- **Host and Origin are checked.** The `Host` header must name the address the console was reached on — what stops a hostile page from pointing its own domain at 127.0.0.1 — and a write needs a header a cross-origin form cannot set, from a page of the console's own origin.
- **From your phone, through Tailscale — never Funnel.** `tailscale serve` relays the console inside your tailnet only; a request that comes through Funnel reaches the MCP connector's routes and nothing else. The one door `ponos tailscale` opens to the Internet is the MCP connector for Claude, behind its OAuth sign-in — [from your phone, and from Claude](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale).

## External actions: a log, and a stop at the first doubt

A ticket that acts outside any repository — a DNS zone, a service's settings — is told three rules on top of the others: **stop at the first doubt** (an account you are not sure of, a value the ticket does not give, a screen that does not look like the ticket says), do what the ticket asks and nothing irreversible it does not name, and hand back the log of what was really done: every action, where, the value before and after, the proof, and what was checked afterwards.

A ticket that is ambiguous is not guessed either: it stops with one question — yes or no, a choice, or a free answer — which you can answer from your phone. And a ticket interrupted in the middle of a publication is never silently redone: it stops and asks whether the thing went out.

{{shot use-cases/external-action | The ticket's window in the Ponos console, Done: its result is a table of three DNS records with their value before, after, and the check that they answer. | An external action's result: each record, before and after, and how it was checked.}}

## What Ponos does not guarantee

- **It is not a sandbox.** Sessions run with `bypassPermissions` by default — nobody is there to approve a command — so inside its worktree a session can run anything your user can. The isolation is the worktree and the guards, not a container.
- **The guards are a net, not a prison.** A Bash command can write a file in a hundred ways; the hook catches the usual ones. A hook that cannot read its rules lets the session go on rather than stopping the ticket.
- **An account the machine can write to is not protected by a worktree.** A publication or an external action uses the credentials the machine already holds — an MCP server, a CLI logged in, a key. Read the ticket before you validate it: validating is the trust boundary.
- **Masking cannot unpush.** A key committed into a branch stays in its history, and a value under six characters is too short to mask — so it is not handed to a session at all.
- **You can switch your own yes off.** *Review* can validate a type of ticket, a project or a ticket without waiting for you; it is off by default — [validated without waiting](https://the-ponos.app/docs/tickets/#review-validated-without-waiting-for-you). The ticket that repairs a red `main` is merged without waiting, once its CI is entirely green.
- **Green CI means the checks you have.** A repository with no CI is merged on your yes alone, and a merge made by hand is your repository's to stop: set branch protection on `main` too.

## FAQ

### Can Claude Code push to main through Ponos?
Not by default: a push to the default branch, a force push and a branch deletion are refused by a hook before the command runs, unless your configuration allows them. And the runner itself only pushes the ticket's own branch, then merges its pull request once you validate it.

### What happens if the pull request changes after I reviewed it?
It is not merged. The runner compares the pull request's head with the one recorded when the ticket went to review; if they differ, the ticket comes back to *In review* naming both commits, and your next *Validate* covers the new one.

### Does a ticket ever see my API keys?
A session sees the keys its project is granted, as environment variables, and its prompt only names them. Every value read is masked before it reaches the ticket, the console, your phone or a pull request.

### Can I reach the console from my phone without exposing it?
Yes: `tailscale serve` relays it inside your tailnet, or an `ssh -L` tunnel does the same from a terminal. A request that came through Tailscale Funnel gets no console page, only the MCP connector for Claude, behind its sign-in.

### Is it safe to leave it running unattended?
It is built for that, within the limits above: nothing leaves your repositories or your accounts without your yes, a session that doubts stops and asks, and a failing ticket takes only itself down. What it does not do is sandbox the session — run it under a user whose credentials you would hand to it.
