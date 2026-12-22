---
name: Recurrences
title: Recurring tickets for Claude Code: a ticket every hour, day, week or month
description: A recurrence is a ticket that comes back on its own: hourly, daily, weekly or monthly. Ponos creates it in Ready at its hour, it runs like any other ticket, and its cost is counted month by month.
order: 5
group: automate
card: Tickets that come back on their own.
---
Monday's dependency review, the report on the first of the month, the weekly digest: whatever recurs used to be retyped by hand, or not done at all. A **recurrence** is a ticket written once, with how often it is born. When its moment comes, Ponos creates that ticket in *Ready* — and from there it is an ordinary ticket: same queue, same session, same pull request. The recurrence only presses the button for you.

{{shot product/schedules | The Schedules page: Nightly backup check every day at 03:00, Weekly dependency review every Monday at 09:00, Weekly digest on Fridays at 17:00, Monthly cost report, each with its next run, last result, cost this month and on/off switch. | What repeats, when it next runs, and how it went last time.}}

## Writing one

*New schedule* asks for the cadence — **every hour, day, week or month** —, the hour, the day for a weekly or monthly one, and the project, model and priority its tickets inherit. A line under them says when the next ticket is born. The recurrence's mission is the brief, copied into each ticket so it reads on its own. It can also serve a goal, and every ticket it makes is tied to it.

{{shot product/schedule | The recurrence "Weekly dependency review" opened: Active, Run now, its cadence, next run, last result, review, model and cost this month, and the "When?" choices Every hour, day, week or month. | One recurrence, its switch, and *Run now*.}}

## Two rules that keep it calm

- **Catching up makes one ticket, never the missed ones.** A laptop shut for three days wakes up to one occurrence, not twelve: the next run is computed from now.
- **An occurrence still open holds the next one back.** While the last ticket is ready, running, in review or validated, no second one is made, and the page says it was skipped. A blocked one is not waited for: the next is a fresh try.

And a recurrence written this minute does not fire this minute.

## The list and the calendar

The page opens on a **list** grouped by when each one next fires — *Today*, *This week*, *Later*, and *Paused* — with the next run, how the last ticket ended, what its tickets cost this month, a *Leaves without review* badge when they are validated without you, and a *Waits for your answer* link to one blocked on a question. **Unticking the switch stops it**, without deleting anything. The **calendar** lays the occurrences out by day, week or month; the board's *Agenda* view shows them too, in violet with a ↻.

{{film schedules | The recurrences page: the list of schedules, then the month calendar of runs made and to come, then the list again. | The same recurrences, as a list and as a calendar.}}

{{shot product/schedules-calendar | The recurrences as a month calendar, with the runs already made and those to come. | When the next one lands.}}

## Run it now, follow what it costs

**Run now** makes its ticket at once, without waiting for Monday. A recurrence's panel has three tabs: *Tickets*, every one it made; *Runs*, every time it came due, with the ticket it made or why it made none; *Statistics*, its figures week by week. Each recurrence also chooses the review of its tickets — *As the project*, *Never* or *Always* — and can carry an [On prompt](/product/on-prompt/), copied onto every ticket it makes.

From a terminal:

```sh
ponos schedules                                  # what comes back on its own, and when
ponos schedules --run "Weekly dependency review" # its ticket now (--force: even if one is open)
```

The rules are in [what comes back on its own](https://the-ponos.app/docs/tickets/#what-comes-back-on-its-own).
