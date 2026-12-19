---
name: Writing a good ticket
title: How to write a ticket Claude Code can run alone, field by field
description: What to put in a Ponos ticket so its session runs without guessing — the title, the brief, what to do and when it is done, then the type, priority, plan first, model and date.
order: 2
---
A session reads the ticket and nothing else you have in mind. The fields of *New ticket* are what it has to go on, and most of them can stay empty: Ponos fills what it can, and asks when it cannot.

{{shot product/new-ticket | The New ticket dialog filled in: the title Add a dark mode to the pricing page, a brief in Markdown, the project Acme Website, a goal, the type, the priority, Scheduled for, Plan first and the model. | *New ticket*: a title, a brief, and settings that can mostly stay empty.}}

## 1. A title, or none

The title is what the agent must do, in one line — *Add a dark mode to the pricing page*. It also names the branch. Leave it empty if you like: a very short session reads the brief and writes one back onto the ticket, in the brief's language.

## 2. The brief, as you would tell a colleague

The brief is what the session receives as its description. Write what you would tell a developer who does not know the subject: what must change, where, and how you will know it is done. It is Markdown, in a rich editor.

A brief that reads well has three parts:

- **Context** — why this ticket exists, and anything the session cannot find in the repository.
- **What to do** — the change, concretely: the page, the endpoint, the files if you know them. *File concerned*, under the editor, adds a *Files concerned* heading to fill in.
- **Done when** — what you will see once it is done: a test passing, a page that shows something. *Done criterion* adds an *It is done when* heading with a checkbox.

A brief too thin to act on is not guessed: the ticket comes back *Blocked* with a question. A ticket with neither title nor brief comes back with that question at once.

{{shot product/ticket-mission | A ticket in review, Rate limit the search endpoint, its Mission tab: the context, What to do, Done when, and an automation prompt; the side panel shows its status, project, type Code and Security, priority, cost, model and review setting. | The *Mission* tab: context, *What to do*, *Done when* — what the session read.}}

## 3. The type: pick it, or let Ponos

The type decides the road the ticket takes, not its subject:

| Type | What comes back |
| --- | --- |
| **Code** | a pull request, from a disposable worktree |
| **Writing** | a text, written into the ticket |
| **External action** | done in a browser or a service, every action logged |
| **Publication** | prepared first; published once you validate |
| **Diagnostic** | the cause, found read only, and the tickets that fix it |

*Auto* — no type — means a short session on a light model classifies the ticket and says why in a comment. A doubt between two types, when one of them reaches outside, stops the ticket on a question instead of running it.

## 4. The priority

A score from 0 to 100; empty is 50. Ready tickets run highest first, the oldest first on a tie. A ticket scored 75 or more never runs on the lightest model.

## 5. Plan first, for the big ones

On a code ticket, **Plan first** makes the first session only plan: it reads the repository, writes its steps, the files it will touch, the risks and its cost estimate, then asks *shall I run this plan?* A yes runs it; anything else amends the plan. Use it when a misread ticket would be expensive.

## 6. The model

Empty, Ponos chooses from rules read off the ticket — its type, sub-type, length, the words that announce heavy work — and writes the choice and its reason in a comment. Pick `opus`, `sonnet` or `haiku` to decide yourself. `fable` runs only when you choose it here.

## 7. Scheduled for

Empty, the ticket starts as soon as a place is free. A shortcut — *in 1 h*, *tonight*, *tomorrow morning*, *next Monday* — or a date and hour holds it in *Waiting* until then.

## 8. Launch it, or keep it as a draft

When the form knows tickets like this one, it shows an estimate: the usual cost and time, and what one ticket in five went past. **Launch the ticket** sends it to *Ready*; **Save as draft** keeps it until you come back. The *Review* field — *As the project*, *Never*, *Always* — decides whether its result waits for you before it is validated.

What each field of a ticket means is in [the documentation](https://the-ponos.app/docs/board/#the-tickets-database), and the types in detail in [The type of a ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket).
