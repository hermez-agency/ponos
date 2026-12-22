---
name: The On prompt
title: A prompt on every change of status: automate what happens when a ticket moves
description: Write an On prompt on a ticket and Ponos runs it each time the ticket's status changes: create the deployment ticket once it is validated, comment elsewhere, move the next ticket along.
order: 7
group: automate
card: A prompt on every status change.
---
Some tickets have a sequel. Once the fix is validated, somebody must create the deployment ticket; once the article is done, somebody must relay it. The **On** prompt is that somebody: a prompt written on the ticket, which Ponos runs **each time the ticket's status changes** — whoever changes it: you in the console, a channel, the MCP, or Ponos itself.

## One prompt, every transition

The session is told the old status, the new one, and the ticket: title, page, discussion with its last report, project, pull request, cost. One prompt answers every transition, so it says which ones concern it:

> If it goes to **Validated**, create the deployment ticket in the *Infra* project. Any other change: do nothing.

{{shot product/ticket-mission | The Mission tab of "Rate limit the search endpoint", with its Automation block holding the On prompt "If it goes to validated, create the deployment ticket." | The *Automation* section, under the mission.}}

## Where to write it

- In *New ticket*, the **Automation (On)** box among the advanced options, with an example.
- Later, in the **Automation** section of the ticket's *Mission* tab, with the list of its executions: the transition each answered, its state, what it cost, how long it took and what it said. A ticket that has one wears a small ⚡ on that tab.
- From a terminal: `ponos on <ticket> "prompt"`; an empty prompt clears it.
- On a [recurrence](/product/recurrences/): every ticket it makes is born with the prompt copied as written. A weekly article can say *when it goes to Done, create the ticket « Relay the article on LinkedIn and X »*.

{{shot product/new-ticket | The New ticket dialog filled in, with its title, brief, project, type, priority, schedule, Plan first and model. | The *Automation (On)* box sits among the advanced options of *New ticket*.}}

{{film terminal-cli | A terminal runs ponos status, ponos list, ponos show, ponos schedules, then ponos on with "When it is in review, post the summary to #product", and ponos mcp list. | `ponos on` writes the prompt from a terminal.}}

## Acting on other tickets

The session changes other tickets with Ponos's own commands, never with the console's API nor by writing into `ponos.db`:

```sh
ponos move <ticket> <status> [--from <status>] [--at <when>]
ponos comment <ticket> "text"
ponos edit <ticket> --after PON-36
ponos schedule <ticket> <when>
```

`--from` refuses when the ticket is no longer in that status, so *« when this one is Done, move the next from Draft to Ready »* cannot fire twice. `--at` dates it: `ponos move <id> ready --at "lundi 9h"`. To simply chain two tickets, a dependency (`--after`) is better still: the next one waits in *Waiting*, visible on the board, and starts on its own.

## The limits it runs under

- **Seen, not told**: the board is read every 30 seconds, only the tickets that have a prompt; turning it on does not replay your board.
- **Once per transition**, even across a restart.
- **No loop**: a ticket an execution created is one generation below it, and past three generations nothing runs.
- **A ceiling**: $1 and ten minutes per execution, in a scratch directory of its own — never your repository. Work for the repository is a ticket it creates.
- **Errors stay on the ticket**, as a comment; its status never changes because of one.

Every execution is also a line of `ponos history`, and counts in the day's spending.

{{shot product/journal | The Journal page: what happened in Ponos, newest first — tickets created, moved from one status to another — with filters by project, event and period. | The status changes an On prompt answers, as the Journal shows them.}}

*Settings › Prompt on status change* turns it all off. The details are in [a prompt on every change of status](https://the-ponos.app/docs/tickets/#a-prompt-on-every-change-of-status) and [acting on other tickets](https://the-ponos.app/docs/tickets/#acting-on-other-tickets-from-an-on-prompt).
