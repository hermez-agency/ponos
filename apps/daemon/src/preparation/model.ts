/**
 * The model a ticket runs on, chosen when nobody wrote one — `preparation.py`.
 *
 * Rules rather than a session, so it costs nothing and cannot fail a ticket. The pick goes in
 * the Model column, for the board to show what the ticket ran on: `writtenModel` is what keeps
 * it from reading, on the next attempt, as a model somebody chose.
 */

import { allowedModel, chooseModel, isCode, isFable, type ModelChoice, subtype, titleOf, TYPES, type Voice } from "@ponos/core"
import { modelGrid } from "@ponos/core/agent"
import { chosenRun, type TicketRecord } from "@ponos/db"

import { isSlug } from "../provider.ts"
import { setColumns } from "../reports/columns.ts"
import { comment } from "../reports/comments.ts"
import { isRefusal } from "../reports/desk.ts"
import { fail } from "../reports/endings.ts"
import type { PreparationDesk, PreparedJob } from "./desk.ts"

/** The model somebody wrote on the ticket. The runner's own last pick is none, or a run that failed could never climb. */
export function writtenModel({ board }: Pick<PreparationDesk, "board">, { id, model }: TicketRecord): string {
  return model && chosenRun(board, id)?.model === model ? "" : model
}

/** Whether the job has a model it can run on, "" being the configuration's; false when the ticket stops here. */
export function settleModel(desk: PreparationDesk, job: PreparedJob): boolean {
  const { config, voice } = desk
  const theirs = job.agent.model
  // Chosen by a person on the ticket: taken as written, and said.
  if (isFable(job.model)) job.notes.push(voice.say("fable-by-hand"))
  else if (theirs && allowedModel(theirs) !== theirs) {
    job.model = allowedModel(theirs)
    job.notes.push(voice.say("fable-refused"))
  }
  const model = job.model || theirs
  if (isSlug(model) && !config.openrouter.key) {
    // Without the key the CLI would fail on a model it has never heard of, and say so obscurely.
    fail(desk, job.ticket, {
      code: "access.credentials",
      reason: voice.say("openrouter-key-missing", { model }),
      detail: voice.say("openrouter-key-missing-detail"),
      blocked: true,
    })
    return false
  }
  if (!model && config.runner.auto_model) choose(desk, job)
  return true
}

function choose(desk: PreparationDesk, job: PreparedJob): void {
  const { board, config, voice } = desk
  const { ticket } = job
  const earlier = chosenRun(board, ticket.id)
  const choice = chooseModel(titleOf(ticket), job.body, {
    kind: job.kind,
    code: isCode(job.project),
    priority: ticket.priority,
    grid: modelGrid(config.runner),
    // One begun on Fable before it was turned off carries on, or stays, on what is allowed now.
    earlier: earlier && { ...earlier, model: allowedModel(earlier.model) },
    escalate: config.runner.auto_model_escalate,
    subtype: job.subtype,
  })
  const { model } = choice
  if (!model) return
  Object.assign(job, { model, chosen: true, escalated: choice.escalated })
  const reason = reasonOf(voice, choice)
  desk.say(`    · model ${model} (${choice.level}) — ${reason}`)
  try {
    setColumns(desk, ticket, { model })
  } catch (error) {
    if (!isRefusal(error)) throw error
    desk.say(`    ! the model could not be written on the ticket (${error.message})`)
  }
  // The session carried on is the one the first comment was about.
  if (choice.signals[0]?.[0] === "model-resumed") return
  comment(desk, ticket, voice.report(voice.verdict("chosen", model), voice.sentence(reason)))
}

/** Each signal as the board spells it: “ticket Rédaction”, not “ticket writing”. */
function reasonOf(voice: Voice, { signals }: ModelChoice): string {
  return signals
    .map(([phrase, values]) => {
      const spelled = { ...values }
      const { kind, subtype: key } = values
      if (typeof kind === "string") spelled["kind"] = Object.hasOwn(TYPES, kind) ? TYPES[kind as keyof typeof TYPES] : kind
      if (typeof key === "string") spelled["subtype"] = subtype(key)?.option ?? key
      return voice.say(phrase, spelled)
    })
    .join(", ")
}
