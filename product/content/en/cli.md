---
name: Command line
title: The ponos command line: drive the board, the sessions and the service from a terminal
description: What the console does, a ponos command does too: status, list, show, move, comment, logs, doctor, schedules, on, edit, export and import, service and update. On prompts and scripts use the same.
order: 8
group: automate
card: The whole board from a terminal.
---
The console is one window on the board; the `ponos` command is the other. The installer puts it on your PATH, and it reads and writes the same `ponos.db` — a ticket moved from the terminal moves on the board, with the same checks and the same journal.

{{film terminal-install | A terminal runs the install command, which checks what the machine has, clones Ponos, builds its environment, installs the command and writes the configuration, ending on "Ponos is installed. Start the console…", then ponos --version. | One line installs it; `ponos --version` says which one you have.}}

## See where things stand

`ponos status` is the console's strip in text: the daemon, the console, the places taken and free per project, the queue and why each ticket waits, the recent tickets. `ponos list` gives the ready tickets, `ponos show <ticket>` a ticket's mission, result and journal — `--result` the result alone, to pipe into a file —, and `ponos logs -f` follows the running session step by step.

{{shot product/dashboard | The top of the Board page: the strip with sessions, places, Pause, tickets handled and dollars spent, and the period's statistics. | The strip `ponos status` prints in a terminal.}}

{{film terminal-cli | A terminal runs ponos status, ponos list, ponos show, ponos schedules, ponos on with a prompt for the review, and ponos mcp list. | The board, read and steered from a terminal.}}

## The commands you will use

| Command | What it does |
| --- | --- |
| `ponos status` | daemon, console, places and queue, recent tickets |
| `ponos list` | the ready tickets, and their project |
| `ponos show <ticket>` | its mission, result and journal (`--result`: the result alone) |
| `ponos move <ticket> <status>` | change its status as the console does (`--from`, `--at`) |
| `ponos comment <ticket> "text"` | comment on it, as a reply from the console does |
| `ponos edit <ticket> --title …` | change its fields: body, priority, model, project, type, `--after`… |
| `ponos on <ticket> "prompt"` | write its On prompt; empty clears it |
| `ponos stop <ticket>` / `ponos resume <ticket>` | pause a session in progress, put it back in Ready |
| `ponos logs <ticket>` | a session's log (`-f`: follow the running one) |
| `ponos schedules` | the recurrences, and when each next runs (`--run <name>`: now) |
| `ponos history` | what has been handled (`--csv --project … --month …`: the costs) |
| `ponos doctor` | full diagnostics |
| `ponos pause` / `ponos resume` | pause Ponos as a whole, and resume it |
| `ponos service on` / `off` / `status` | the daemon and the console |
| `ponos update` | move to the newest version (`--check`: only look) |
| `ponos export` / `import` / `migrate` | this Ponos in one archive, merged back in, or moved whole to another machine |

A ticket is named by its public id (`PON-142`, in any case), its full id, its last eight characters or its URL. The whole list is `ponos --help`.

{{shot product/ticket-journal | The Activity tab of a done ticket: its past session of 13 steps at $3.92, its merged pull request #441 and View the diff. | What `ponos show` and `ponos logs` print, as the console draws it.}}

## From the console, too

A line typed with `>` in a [conversation](/product/conversations/) runs a short list of these commands — `>status`, `>list`, `>doctor`, `>logs`, `>schedules` and a few more — with its output streamed into the page. What starts sessions, replaces the code or deletes worktrees stays in a terminal.

{{shot product/schedules | The Schedules page: four recurrences with their next run, last result, cost this month and switch. | The same recurrences `ponos schedules` lists.}}

Every command and every option is in [every command](https://the-ponos.app/docs/usage/#usage); moving an installation is in [export and import](https://the-ponos.app/docs/installation/#export-and-import).
