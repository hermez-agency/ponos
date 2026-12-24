/**
 * The hook itself: Claude Code's event on one side, its answer and the session's journals on
 * the other.
 *
 * **It never blocks by accident.** Rules that cannot be read, an event that is no JSON: the
 * session goes on, and the error goes to the standard error. A net that breaks must not stop
 * a ticket. Each refusal is a line beside the rules, which the runner copies into the
 * ticket's journal; so is each action on the desktop, before it is taken.
 */

import { closeSync, readFileSync, writeFileSync } from "node:fs"

import { openPrivate } from "@ponos/db/disk"

import * as computer from "../computer.ts"
import { decide, isTable, rulesFrom, type ToolCall, toolCall } from "./decision.ts"

/** Where the refusals of a session are written, beside its rules. */
export function blocksPath(rules: string): string {
  return rules.replace(/\.[^./]+$/, "") + ".blocks.jsonl"
}

const why = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** One line more in a journal; `what` is not written when it cannot be. */
function append(path: string, line: object, what: string): void {
  try {
    const at = `${new Date().toISOString().slice(0, 19)}+00:00`
    const descriptor = openPrivate(path, "a")
    try {
      writeFileSync(descriptor, `${JSON.stringify({ at, ...line })}\n`)
    } finally {
      closeSync(descriptor)
    }
  } catch (error) {
    console.error(`ponos guards: ${what} not written: ${why(error)}`)
  }
}

/** What a refused call was about — never what an action on the desktop would have typed. */
function detailOf({ tool, input }: ToolCall): string {
  if (tool.startsWith(computer.PREFIX)) return computer.describe(computer.entry(tool, input))
  return String(input["command"] || input["file_path"] || input["path"] || "")
}

/** What the agent is told: the reason, and that another way is wanted. */
function message(reason: string): string {
  return (
    `Garde-fou Ponos : ${reason}. Cette règle est appliquée par Ponos, pas par le prompt : ` +
    "ne cherche pas à la contourner. Change de méthode, ou, si le ticket l'exige " +
    "vraiment, termine bloqué en expliquant ce qu'il faudrait autoriser."
  )
}

function table(text: string, what: string): Readonly<Record<string, unknown>> {
  const read: unknown = JSON.parse(text)
  if (!isTable(read)) throw new TypeError(`${what} is no JSON object`)
  return read
}

/** What to answer Claude Code about the event it wrote; "" when the call may go on. */
export function answer(stdin: string, rulesPath: string): string {
  let [call, reason]: [ToolCall | null, string] = [null, ""]
  try {
    call = toolCall(table(stdin, "the event"))
    reason = decide(call, rulesFrom(table(readFileSync(rulesPath, "utf8"), "the rules file")))
  } catch (error) {
    console.error(`ponos guards: ${why(error)}`)
    return ""
  }
  if (!reason) {
    if (call.tool.startsWith(computer.PREFIX)) {
      append(computer.journalPath(rulesPath), computer.entry(call.tool, call.input), "action")
    }
    return ""
  }
  const detail = Array.from(detailOf(call)).slice(0, 300).join("")
  append(blocksPath(rulesPath), { tool: call.tool, detail, reason }, "block")
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: message(reason),
    },
  })
}
