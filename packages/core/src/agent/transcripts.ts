/**
 * The conversations Claude Code files in its own directory. It is somebody else's storage:
 * looked for rather than guessed, and anything unexpected is a session left as it is.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { trim } from "../text.ts"
import { isTable, type Table } from "./guard-rules.ts"
import { isSlug } from "./openrouter.ts"
import { claudeDir, type Installation, installation } from "./paths.ts"

export function projectsDir(machine: Installation = installation()): string {
  return join(claudeDir(machine), "projects")
}

/** The file of a session, "" when Claude Code keeps none. */
export function transcriptPath(session: string, machine?: Installation): string {
  const projects = projectsDir(machine)
  try {
    const kept = readdirSync(projects).map((name) => join(projects, name, `${session}.jsonl`))
    return kept.find((path) => existsSync(path)) ?? ""
  } catch {
    return ""
  }
}

/** Whether that conversation can be resumed: one stopped in its first second may hold no line. */
export function isFiled(session: string, machine?: Installation): boolean {
  return transcriptPath(session, machine) !== ""
}

/**
 * The model to name for a session resumed without one: "default", or "" to name none.
 *
 * Claude Code resumes a session on the model it last used. When that is an OpenRouter slug and
 * OpenRouter does not answer this session — the provider was changed since — nobody knows the
 * name: it goes back to the default of whoever answers now, rather than to the bill of a
 * provider left behind.
 */
export function resumedModel(session: string, environment: Readonly<Record<string, string | undefined>>, machine?: Installation): string {
  if (environment["ANTHROPIC_BASE_URL"] !== undefined) return ""
  const models = entriesOf(transcriptPath(session, machine)).map(({ message }) => (isTable(message) ? said(message["model"]) : ""))
  // `<synthetic>` is what the CLI says itself: « Not logged in ».
  const last = models.findLast((model) => model && !model.startsWith("<")) ?? ""
  return isSlug(last) ? "default" : ""
}

const said = (value: unknown): string => (typeof value === "string" ? value : "")

function entriesOf(path: string): Table[] {
  try {
    return readFileSync(path, "utf8").split("\n").flatMap((line) => {
      try {
        const read: unknown = JSON.parse(line)
        return isTable(read) && !read["isSidechain"] ? [read] : []
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

/** The words of a prompt; null for what a tool answered, which is filed as the user's too. */
function promptOf({ isMeta, message, type }: Table): string | null {
  if (type !== "user" || isMeta || !isTable(message)) return null
  const { content } = message
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return null
  const blocks = content.filter(isTable)
  if (blocks.some((block) => block["type"] === "tool_result")) return null
  return blocks.filter((block) => block["type"] === "text").map((block) => said(block["text"])).join("\n")
}

/**
 * Where to cut a session so that it ends before its last prompt, if that prompt says `text`:
 * the uuid of the message it answered, which `--resume-session-at` keeps, or "" when it opened
 * the session. Null when the last prompt is another: the message never reached the session, and
 * there is nothing to cut.
 */
export function cutBefore(session: string, text: string, machine?: Installation): string | null {
  const entries = entriesOf(transcriptPath(session, machine))
  const last = entries.findLast((entry) => promptOf(entry) !== null)
  if (!last || !(promptOf(last) ?? "").includes(trim(text))) return null
  const known = new Map(entries.filter(({ uuid }) => uuid).map((entry) => [said(entry["uuid"]), entry]))
  let parent = said(last["parentUuid"])
  // It may answer the CLI's own bookkeeping: the cut is at a message.
  for (let entry = known.get(parent); entry && entry["type"] !== "assistant" && entry["type"] !== "user"; entry = known.get(parent)) {
    parent = said(entry["parentUuid"])
  }
  return parent
}
