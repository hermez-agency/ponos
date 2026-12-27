/**
 * Advancing the executions of the workflows — `workflow_runs.py`.
 *
 * Read off `ponos.db` at every look and never held in memory: a daemon restarted in the middle
 * of an execution finds it where it was.
 *
 * **A ticket's id is drawn and written down before the ticket is.** A daemon killed between the
 * two then creates the ticket it had announced, not a second one; `made` tells that ticket from
 * one somebody deleted since.
 *
 * **A node waits for its ticket to be done**, not merely validated: what follows may build on
 * what it merged. Blocked or in review, it holds the execution where it is; cancelled or
 * deleted, it can never be done, and ends it.
 *
 * **A condition is asked with no tool at all.** What it judges is what an earlier session wrote,
 * which may quote a web page: the model that reads it can only answer.
 */

import { randomUUID } from "node:crypto"
import { rmSync } from "node:fs"
import { join } from "node:path"

import { allowedModel, firstLine, flat, head, publicId, STATUS, titleOf, trim } from "@ponos/core"
import {
  carriedTo,
  createTicket,
  decisionOf,
  decisionPrompt,
  endWorkflowRun,
  getTicket,
  type GoingRun,
  goingWorkflows,
  keepWorkflowStep,
  logFile,
  type NodeResult,
  nodeSettings,
  nodeTitle,
  orderedNodes,
  privateDir,
  quotedResult,
  stateDir,
  takenTo,
  type TicketRecord,
  type WorkflowNode,
  type WorkflowStep,
  workflowStepsOf,
} from "@ponos/db"

import { isMishap } from "./aside.ts"
import { providerEnvironment } from "./provider.ts"
import { holdCredits, outOfCredit } from "./reports/credits.ts"
import { type CreditDesk, isRefusal } from "./reports/desk.ts"
import { nowSeconds } from "./reports/time.ts"
import { paid, type PaidDesk } from "./session/paid.ts"

/** How long a condition may take to be answered. */
const TIMEOUT_MINUTES = 3
/** How many times a model that fails is asked, and how long after, in seconds. */
const TRIES = 3
const RETRY = 60

export interface WorkflowDesk extends CreditDesk, PaidDesk {
  readonly board: PaidDesk["board"]
  readonly config: PaidDesk["config"]
  readonly ledger: CreditDesk["ledger"]
  readonly masking: PaidDesk["masking"]
  underReserve: () => Promise<boolean>
  isPaused: () => boolean
}

/** Take every execution as far as it can go now. One that cannot go on is said, and the others do. */
export async function advanceWorkflows(desk: WorkflowDesk): Promise<void> {
  if (desk.dryRun) return
  let going: GoingRun[]
  try {
    going = goingWorkflows(desk.board)
  } catch (error) {
    if (!isRefusal(error)) throw error
    desk.say(`  ! workflows not read: ${firstLine(error)}`)
    return
  }
  for (const run of going) {
    try {
      await new Advance(desk, run).go()
    } catch (error) {
      if (!isMishap(error)) throw error
      desk.say(`  ! workflow ${run.name} — ${firstLine(error)}`)
    }
  }
}

/** One execution, as it is found at one look. */
class Advance {
  readonly #desk: WorkflowDesk
  readonly #run: GoingRun
  readonly #steps: Map<string, WorkflowStep>

  constructor(desk: WorkflowDesk, run: GoingRun) {
    this.#desk = desk
    this.#run = run
    this.#steps = workflowStepsOf(desk.board, run.id)
  }

  /** Each node after those that lead to it, until one ends the execution or somebody else did. */
  async go(): Promise<void> {
    const { edges } = this.#run.graph
    for (const node of orderedNodes(this.#run.graph)) {
      const step = this.#steps.get(node.id)
      if (!step || step.status === "done" || step.status === "skipped" || step.status === "failed") continue
      if (step.status === "running") {
        if (!this.#follow(node, step)) return
        continue
      }
      const coming = takenTo(this.#run.graph, this.#steps, node.id)
      if (!coming) continue
      const isLinked = edges.some(({ target }) => target === node.id)
      if (isLinked && coming.length === 0) {
        step.status = "skipped"
        if (!this.#keep(step)) return
      } else if (node.type === "prompt") {
        Object.assign(step, { status: "running", ticket: randomUUID().replaceAll("-", "") })
        if (!this.#keep(step) || !this.#follow(node, step)) return
      } else if (!(await this.#decide(node, step))) return
    }
    const isOver = [...this.#steps.values()].every(({ status }) => status === "done" || status === "skipped")
    if (isOver && endWorkflowRun(this.#desk.board, this.#run.id, "done")) this.#desk.say(`  ✓ workflow ${this.#run.name} — done`)
  }

  /** Whether the execution was still going to write it in. */
  #keep(step: WorkflowStep): boolean {
    return keepWorkflowStep(this.#desk.board, this.#run.id, step)
  }

  /** End the execution on the node that cannot go on; false, which is what its callers hand back. */
  #stop(step: WorkflowStep, note: string, detail: string): false {
    const { board, say } = this.#desk
    step.status = "failed"
    if (this.#keep(step) && endWorkflowRun(board, this.#run.id, "failed", { note, detail })) {
      say(`  ! workflow ${this.#run.name} stopped — ${note} ${detail}`.trimEnd())
    }
    return false
  }

  /** A prompt under way: its ticket created, or read. False once the execution is over. */
  #follow(node: WorkflowNode, step: WorkflowStep): boolean {
    const ticket = getTicket(this.#desk.board, step.ticket)
    if (!step.made) {
      if (!ticket) this.#create(node, step.ticket)
      step.made = true
      return this.#keep(step)
    }
    if (!ticket) return this.#stop(step, "ticket-deleted", nodeTitle(node))
    if (ticket.status === STATUS.cancelled) return this.#stop(step, "ticket-cancelled", publicId(ticket) || titleOf(ticket))
    if (ticket.status !== STATUS.done) return true
    Object.assign(step, { status: "done", output: "next" })
    return this.#keep(step)
  }

  /**
   * What reaches a node, as the tickets ended. One no prompt comes before — the first, or what
   * a condition leads to from it — is handed what the launch was given.
   */
  #reaching(node: string): { results: readonly NodeResult[]; given: boolean } {
    const sources = carriedTo(this.#run.graph, this.#steps, node)
    if (sources.length === 0) return { results: this.#run.given, given: true }
    const results = sources.map((source): NodeResult => {
      const ticket = getTicket(this.#desk.board, this.#steps.get(source.id)?.ticket ?? "")
      return [nodeTitle(source), ticket?.result || ticket?.pull_request || ""]
    })
    return { results, given: false }
  }

  #create(node: WorkflowNode, id: string): TicketRecord {
    const { board, masking, say, voice } = this.#desk
    const { results, given } = this.#reaching(node.id)
    const quoted = results.map(([name, result]) => `**${name}**\n\n${quotedResult(result)}`)
    const context = quoted.length > 0 ? ["---", voice.say(given ? "workflow-given" : "workflow-context"), ...quoted] : []
    const ticket = createTicket(board, masking.mask(nodeTitle(node)), {
      id,
      project: this.#run.project,
      status: STATUS.ready,
      mission: masking.mask([trim(String(node["text"])), ...context].join("\n\n")),
      ...nodeSettings(node),
    })
    say(`  ✳ ${publicId(ticket)} — created by the workflow ${this.#run.name}, ready`)
    return ticket
  }

  /** Ask which way a condition goes; left pending while nothing new may be started. */
  async #decide(node: WorkflowNode, step: WorkflowStep): Promise<boolean> {
    const desk = this.#desk
    const { config, masking } = desk
    if (nowSeconds() < step.retry_at || desk.isPaused() || (await desk.underReserve())) return true
    const light = config.runner.classify_model
    const short = this.#run.id.slice(0, 8)
    const cwd = join(stateDir(), "scratch", `workflow-${short}-${randomUUID().slice(0, 8)}`)
    let outcome
    try {
      privateDir(cwd)
      outcome = await paid(desk, "", {
        prompt: decisionPrompt(node, this.#reaching(node.id).results),
        cwd,
        log: logFile(stateDir(), `workflow-${short}`),
        model: allowedModel(light),
        permissionMode: config.runner.reply_permission_mode,
        timeoutMinutes: TIMEOUT_MINUTES,
        environment: providerEnvironment(config, light),
        chrome: false,
        tools: false,
      })
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
    // A quota or a sign-in gone is no try of this node: it waits, like all that would start now.
    holdCredits(desk, outcome)
    if (outOfCredit(desk, outcome)) return true
    if (!outcome.ok) {
      Object.assign(step, { tries: step.tries + 1, retry_at: nowSeconds() + RETRY })
      return step.tries < TRIES ? this.#keep(step) : this.#stop(step, "model-failed", nodeTitle(node))
    }
    const chosen = decisionOf(node, outcome.answer)
    if (!chosen) return this.#stop(step, "answer-invalid", masking.mask(head(flat(outcome.answer), 300)))
    Object.assign(step, { status: "done", output: chosen.output, reason: masking.mask(chosen.reason) })
    return this.#keep(step)
  }
}
