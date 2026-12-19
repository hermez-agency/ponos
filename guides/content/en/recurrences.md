---
name: Recurrences
title: Recurring tickets with Claude Code: set up a schedule step by step
description: Make Ponos write the same ticket every hour, day, week or month — a dependency review on Mondays, a report on the first — and run it like any other, without an avalanche when your machine was off.
order: 4
---
A recurrence — a *schedule* — is a ticket written once and born again at its hour: Monday's dependency review, the monthly cost report, the nightly backup check. It is not a second engine beside the runner: when the moment comes, Ponos creates the ticket in *Ready*, and from there it is a ticket like any other — same queue, same session, same review.

{{film schedules | The Schedules page: the list of recurrences with their next run, then the same as a month calendar, then the list again. | The recurrences, as a list and as a calendar.}}

## 1. Open the Schedules page

**Schedules** in the menu. Its list groups the recurrences by when they next fire — *Today*, *This week*, *Later*, and *Paused* at the end — each with its rule, its next run, how its last ticket ended and what its tickets cost this month. A project's own recurrences are also in its *Schedules* tab.

## 2. Create one

Click **New schedule**. The window writes the recipe:

1. **When?** — *Every hour*, *Every day*, *Every week* or *Every month*;
2. **the hour**, and for a weekly or monthly one **the day** (Monday, or 1 to 31). A line under them says when the next ticket will be born;
3. **the project**, the **model** and the **priority** each ticket inherits;
4. a **goal**, if its tickets work toward one.

The **mission** of the schedule is the brief, copied into each ticket it makes — write it as you would a ticket's, with what to do and when it is done. Each ticket then reads on its own, and its history shows what was asked that day.

## 3. Set its type and its review

Set the **type** when you know it. A ticket born with a type is never classified, and a long, well-written brief can otherwise read as *Writing* when you meant *Code*. A schedule without a type whose project has a repository makes code tickets.

The **review** of its tickets is *As the project* by default, or *Never* or *Always*. A line of the list that says *Leaves without review* is one whose tickets are validated as soon as their session succeeds.

## 4. Turn it on

A new schedule is created switched off unless you tick **Turn on right away**. On the list, its switch turns it on and off, without deleting anything. A schedule written this minute does not fire this minute: its first occurrence is the next one due.

{{shot product/schedule | One recurrence opened, Weekly dependency review: Active, Run now, its cadence and next run, its last result, its review, its model and its cost this month, and the When? choices from every hour to every month. | A recurrence opened: its rule, its next run, and *Run now*.}}

## 5. Try it now

**Run now**, on the schedule, makes its ticket without waiting for the hour. From a terminal:

```sh
ponos schedules                            # what repeats, and when it next does
ponos schedules --run "Weekly dependency review"
```

It is refused while the last ticket is still open, or if one was already made today — `--force` makes it anyway.

## 6. Know the two rules

- **Catching up makes one ticket, never the missed ones.** Machine off for three days: waking up gives one ticket for the occurrence due, not twelve. The next run is computed from now.
- **An occurrence still open holds the next one back.** While the last ticket is ready, running, in review or validated, no second one is made — its *Runs* tab shows the occurrence skipped. A blocked one is not waited for: the next is a fresh try.

## 7. Watch it over time

*Calendar* lays the runs out by day, week or month: those made, those to come. A schedule opened has three tabs — *Tickets*, every ticket it made; *Runs*, every time it came due and what happened; *Statistics*, its figures week by week. Its hours are read in the runner's timezone — `TZ` in a container.

{{shot product/schedules-calendar | The Schedules page as a month calendar: the runs already made and the runs to come, day by day. | The month at a glance: what ran, what will.}}

How a schedule is born and why it never piles up is in [What comes back on its own](https://the-ponos.app/docs/tickets/#what-comes-back-on-its-own).
