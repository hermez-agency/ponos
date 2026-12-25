/**
 * Deleting a project — `web/removal.py`: its page goes to the trash, where the runner no
 * longer looks, and what still points at it is dealt with in the same gesture.
 *
 * Its tickets stay, since they are somebody's work: those the runner could still take are
 * blocked, with a comment that says why — or trashed too, when asked. Its repository, its
 * clone and its branches are not ours to remove; the worktrees of its tickets go, except one
 * that holds changes nobody committed. The ideas found for it are dropped, and what it cost
 * stays in the history. A session running on one of its tickets refuses all of it.
 */

import { bare, Invalid, isProjectless, shortId, STATUS, trim, Voice } from "@ponos/core"
import { forgetIdeas, listTickets, release } from "@ponos/db"

import { Refusal, text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { orWithout, projectNamed } from "./projects.ts"
import { touching } from "./touches.ts"

/** The statuses the runner could still work a ticket from. */
const TAKEN: readonly string[] = [STATUS.ready, STATUS.running]

export function deleteProject(console: PonosConsole, id: string, given: Readonly<Record<string, unknown>>) {
  return touching(console, { kind: "project", action: "deleted", id }, () => taken(console, id, given))
}

async function taken(console: PonosConsole, id: string, given: Readonly<Record<string, unknown>>) {
  const { board, config, daemon, hub, pages, tickets, watch } = console
  const project = bare(id)
  const voice = new Voice(config.runner.language)
  if (isProjectless(project)) throw new Invalid(voice.say("projectless-kept"))
  const { name } = projectNamed(console, project)
  // The dialog asks for it too: a gesture that can skip it is a gesture that will.
  if (trim(text(given["confirm"])) !== name) throw new Invalid(`type the project's name, “${name}”, to delete it`)
  const mine = listTickets(board, { project })
  const live = new Set(console.sessionsNow().map(({ source }) => source))
  const running = mine.find((ticket) => live.has(shortId(ticket.id)))
  if (running) {
    throw new Refusal(
      409,
      `a session is running on “${running.title || running.id}”, a ticket of “${name}”: ` +
        "stop it or wait for it to end, then delete the project",
    )
  }

  const trashing = Boolean(given["trash_tickets"])
  const stopped = trashing ? [] : mine.filter(({ status }) => TAKEN.includes(status))
  for (const ticket of mine) {
    release(board, ticket.id)
    if (trashing) tickets.ledger.trash(ticket.id)
  }
  for (const ticket of stopped) {
    tickets.ledger.change(ticket.id, { status: "blocked" })
    tickets.ledger.comment(ticket.id, voice.say("project-deleted", { project: name }))
  }
  pages.trash(project)
  const ideas = forgetIdeas(board, project)
  // With no daemon they stay until its own tidying, which takes what no ticket needs.
  const { removed, kept } = await orWithout({ removed: [], kept: [] }, () => daemon.dropWorktrees(mine.map((ticket) => shortId(ticket.id))))
  hub.publish("projects", { deleted: project })
  watch.nudge()
  return {
    id: project,
    name,
    // Where the page would be taken back from: a trashed page has no address here.
    url: "",
    tickets: mine.length,
    blocked: stopped.length,
    trashed: trashing ? mine.length : 0,
    ideas,
    worktrees: removed.length,
    kept: kept.map((path) => path.split("/").at(-1) ?? path),
  }
}
