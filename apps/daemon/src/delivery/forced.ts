/**
 * Validating made in advance: a type, a project or a ticket whose validation is forced —
 * `delivery.py`. Only ever after a session that succeeded, and said in its report.
 */

import { firstLine, type Kind, type Project } from "@ponos/core"
import { forgetRebases, isRepair, type TicketRecord } from "@ponos/db"

import { ChecksNotGreen } from "../github/checks.ts"
import { isBehind, mergeBlocker } from "../github/pull-requests.ts"
import type { Job } from "../session/outcome.ts"
import { checked, type Checked } from "./checks.ts"
import type { DeliveryDesk } from "./desk.ts"
import { refusalOf } from "./endings.ts"
import { setAside } from "./red-base.ts"

/**
 * The line saying a ticket of that type is validated without you, and who decided it; "" when
 * it waits for you. The ticket that repairs a red base is, whatever those say: every other
 * pull request of its repository waits behind it.
 */
export function forced(desk: DeliveryDesk, kind: Kind, project: Project, ticket?: TicketRecord): string {
  const { board, config, settings, voice } = desk
  const chosen = settings.forcedValidation(config.runner, kind, project.page_id, ticket?.id)
  const source = chosen || (ticket && kind === "code" && isRepair(board, ticket.id) ? "repair" : "")
  if (!source) return ""
  return voice.say("forced-validation", { kind: desk.kindName(kind), source: voice.say(`forced-by-${source}`) })
}

export interface Forced {
  /** Why it was not merged, "" once it is. */
  refusal: string
  /** Only *not yet*: left in validated, where the next pass takes it up. */
  later: boolean
}

export type ForcedJob = Pick<Job, "ticket" | "project" | "workdir" | "base">

/**
 * Merge a pull request just opened, once its CI is green: nobody has looked at it. Behind,
 * conflicting or still running when its turn comes is about the branch, and the validated
 * column answers it. What is red here and only here is a question, and waits in review.
 */
export async function forceMerge(desk: DeliveryDesk, job: ForcedJob, url: string): Promise<Forced> {
  const answer = await attempt(desk, job, url, await checked(desk, job, url))
  if (answer.refusal) {
    desk.say(`    ! ${url} not merged: ${answer.refusal}${answer.later ? " — left validated for the next pass" : ""}`)
  }
  return answer
}

async function attempt(desk: DeliveryDesk, job: ForcedJob, url: string, { state, said }: Checked): Promise<Forced> {
  const { voice } = desk
  if (state === "failed" || state === "unstarted") return { refusal: said || voice.say("forced-checks-red"), later: false }
  if (state === "billing") return { refusal: said, later: true }
  if (state === "base-red") {
    await setAside(desk, { ...job, url })
    return { refusal: voice.say("forced-base-red"), later: true }
  }
  const replays = desk.config.runner.rebase
  return desk.line.inTurn(url, async () => {
    const blocker = replays ? await mergeBlocker(desk.github, url) : ""
    if (blocker) return { refusal: voice.say(blocker === "BEHIND" ? "forced-behind" : "forced-conflicting"), later: true }
    const refusal = await refusalOf(desk, url)
    if (!refusal) {
      forgetRebases(desk.board, job.ticket.id)
      desk.line.landed(url)
      return { refusal: "", later: false }
    }
    const pending = voice.say("checks-pending")
    const later = state === "pending" || (replays && isBehind(refusal))
    if (refusal instanceof ChecksNotGreen) {
      return refusal.state === "failed"
        ? { refusal: voice.say("forced-checks-red"), later }
        : { refusal: pending, later: true }
    }
    const line = firstLine(refusal)
    return { refusal: state === "pending" && !isBehind(refusal) ? `${pending} ${line}` : line, later }
  })
}
