---
name: Stop or pause
title: How do I stop or pause a session, or Ponos as a whole?
description: Pause on a ticket in progress saves its work and stops its session; Abandon gives the ticket up. Pause, over the board, stops Ponos as a whole, until you resume or for a set time.
order: 9
---
**Pause**, on a ticket in progress, stops its session: what the worktree holds is committed as a save, and the ticket goes to *Paused*. Nothing takes it back on its own — **Resume** puts it in *Ready*, and the next session opens on the work already there. **Abandon**, behind the "…", asks first, removes the worktree and files the ticket under *Cancelled*.

To stop **Ponos as a whole** — a budget to watch, a demo, a week away — **Pause**, beside the places over the board, has two modes, each until you resume, for an hour, until tomorrow 9:00 or until a date:

- **Stop launching** — the sessions in flight finish, nothing new starts;
- **Stop everything now** — the sessions in flight are paused too, their work saved; they go back to *Ready* at the resume.

While paused, nothing is merged or published either, and the console stays up.

From a terminal:

```sh
ponos stop <ticket>                   # pause that session
ponos pause                           # stop launching, until ponos resume
ponos pause --now --until "+1h"       # stop everything now, resume in an hour
ponos resume                          # back at work
```

The details: [Pausing Ponos](https://the-ponos.app/docs/console/#pausing-ponos).
