---
name: Use cases
title: What Claude Code can do from a ticket — four kinds of task
description: Ponos runs Claude Code on your tickets, and not only on code: a pull request you review, a text written in the ticket, a change made in a service with its log, a post published once you say yes. One page per kind, with a real ticket and what came back.
order: 0
---
A ticket in Ponos has a **type**, and the type decides the road it takes — not what it is about. Pick it yourself, or let a small model read the ticket and choose; when it hesitates between two roads, it asks rather than guesses.

Each page below starts from one ticket as you would write it, shows what Ponos handed back on a demonstration board — the console itself, the data made up —, then what you decide and what keeps the work in its lane.

## FAQ

### Do I have to choose the type of every ticket?
No. Leave it empty and a short session on a light model reads the ticket and picks one, with a sentence saying why. A doubt between a text and a publication, or anything touching the outside world, stops the ticket with a question instead of running it.

### Does it need a repository?
Only code does. Writing, external actions and publications run in a scratch directory and change no repository, even on a project that has one.
