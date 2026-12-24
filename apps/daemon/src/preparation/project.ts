/** Where a ticket is worked: its project, or the repository somebody answers with — `preparation.py`. */

import { casefold, isProjectless, matchProject, type Project, PROJECTLESS_ID, Question } from "@ponos/core"
import type { Page, TicketRecord } from "@ponos/db"

import { NoRepository } from "../projects.ts"
import { isRefusal } from "../reports/desk.ts"
import { fail } from "../reports/endings.ts"
import { answersTo } from "./answers.ts"
import type { PreparationDesk } from "./desk.ts"

/** The plainest possible ticket: nothing to commit and nowhere to commit it, so the answer goes in its page. */
const NOWHERE: Project = { name: "", path: null, page_id: PROJECTLESS_ID, github: "", brief: "", note: "", cloned: "" }

/** The project the ticket points at; null, failed, when nobody can find it. */
export async function locate(desk: PreparationDesk, ticket: TicketRecord): Promise<Project | null> {
  if (!ticket.project || isProjectless(ticket.project)) return NOWHERE
  return resolved(desk, ticket, () => ticket.project)
}

/**
 * The one caller allowed to fetch a repository that is declared and not on this machine: a
 * project created from its GitHub link alone never had a clone made. A dry run fetches none.
 */
async function resolved(desk: PreparationDesk, ticket: TicketRecord, find: () => string): Promise<Project | null> {
  try {
    return await desk.resolver.resolve(find(), { fetch: !desk.dryRun })
  } catch (error) {
    if (!(error instanceof NoRepository) && !isRefusal(error)) throw error
    const reason = desk.voice.say("no-project")
    fail(desk, ticket, { code: "project.no-repo", reason, detail: error.message, blocked: true })
    return null
  }
}

/**
 * The project a code ticket without one is worked in; null, blocked, to ask it. Never a
 * repository guessed: one button per project that has one, and the answer is written on the
 * ticket, so that it holds for every pass after this one.
 */
export async function repositoryFor(desk: PreparationDesk, ticket: TicketRecord): Promise<Project | null> {
  const projects = codeProjects(desk)
  for (const { read, text } of answersTo(desk, ticket, "project.which-repo")) {
    const found = matchProject(read.kind === "option" ? read.label : text, projects)
    if (!found || isProjectless(found)) continue
    return resolved(desk, ticket, () => {
      desk.ledger.change(ticket.id, { project: found })
      ticket.project = found
      return found
    })
  }
  const { voice } = desk
  const reason = voice.say("project-which-repo")
  const why = voice.sentence(reason)
  const question = Question.parse({
    ask: voice.say("project-which-repo-question"),
    mode: "choice",
    options: projects.map(({ title }) => title),
    why,
    category: "question",
  })
  fail(desk, ticket, { code: "project.which-repo", reason, detail: why, blocked: true, question })
  return null
}

const key = ({ title }: Page): string => casefold(title)

/** The projects that name a repository or a folder, by name. */
function codeProjects({ ledger, resolver }: PreparationDesk): Page[] {
  let pages: Page[]
  try {
    pages = ledger.query("projects")
  } catch (error) {
    if (!isRefusal(error)) throw error
    return []
  }
  return pages
    .filter(({ id }) => !isProjectless(id) && resolver.declares(id))
    .toSorted((one, other) => (key(one) < key(other) ? -1 : Number(key(one) > key(other))))
}
