/**
 * What a session is doing, one line at a time, read from its stream — the reading half of
 * `progress.py`. The run journal and the board's `Progress` column both say these steps.
 *
 * What the agent *said* is kept whole: it is the part a person reads. What it *did* is a line.
 * What a tool answered is the log's business, except when it failed, which is exactly when
 * somebody watching wants to know.
 */

import { flat, head, length, lines, trim, trimEnd } from "./text.ts"

/** One line of the story: what was done, and to what. */
export interface Step {
  label: string
  detail: string
  /** Prose: what the agent said, as opposed to what it did. */
  said: boolean
}

export type StreamEvent = Readonly<Record<string, unknown>>

/** What survives of a tool step: a command, not a file. */
export const LINE = 200
/** What survives of what the agent said, in characters. */
export const PROSE = 5700
/** The label of the step that carries the session's todo list, as JSON in its detail. */
export const PLAN = "Plan"
/** The label of a message a person sent while the session ran. */
export const MESSAGE = "Message"

/** A task is a sentence, and a list longer than this is no plan any more. */
const MOST_TASKS = 40
const TASK = 120

/** The tools worth naming, and the input that says what each was pointed at. */
const TOOLS: Readonly<Record<string, readonly [string, ...string[]]>> = {
  Bash: ["Bash", "command"],
  Read: ["Read", "file_path", "notebook_path"],
  Write: ["Write", "file_path"],
  Edit: ["Edit", "file_path"],
  MultiEdit: ["Edit", "file_path"],
  NotebookEdit: ["Edit", "notebook_path"],
  Glob: ["Search", "pattern"],
  Grep: ["Search", "pattern"],
  Task: ["Sub-agent", "description", "prompt"],
  WebFetch: ["Web", "url"],
  WebSearch: ["Web", "query"],
  SlashCommand: ["Command", "command"],
}
/** What the input of any other one is likely to say it with. */
const HINTS = ["file_path", "command", "pattern", "query", "url", "description", "path", "prompt"]

export const TASK_STATUSES = ["pending", "in_progress", "completed"] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export interface Task {
  content: string
  /** What is being done, while it is: “Writing the tests”. */
  active: string
  status: TaskStatus
}

const isTable = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const text = (value: unknown): string => {
  if (typeof value === "string") return value
  return value ? (typeof value === "object" ? JSON.stringify(value) : String(value)) : ""
}

const shortened = (said: string, limit: number): string =>
  length(said) <= limit ? said : `${trimEnd(head(said, limit - 1))}…`

/** On one line, short enough for a bullet. */
export function oneLine(said: string, limit = LINE): string {
  return shortened(flat(said), limit)
}

/** What the agent said: its line breaks are its own, only the blank ones go. */
function prose(said: string): string {
  return shortened(lines(said).map(flat).filter(Boolean).join("\n"), PROSE)
}

/** The tasks of a `TodoWrite` call; its own output is read back the same way. */
export function planOf(todos: unknown): Task[] {
  if (!Array.isArray(todos)) return []
  return todos
    .slice(0, MOST_TASKS)
    .filter(isTable)
    .filter((todo) => trim(text(todo["content"])))
    .map((todo) => ({
      content: oneLine(text(todo["content"]), TASK),
      active: oneLine(text(todo["activeForm"]) || text(todo["active"]), TASK),
      status: TASK_STATUSES.find((status) => status === todo["status"]) ?? "pending",
    }))
}

/** The tasks a `Plan` step carries, none when its detail is no plan. */
export function readPlan(detail: string): Task[] {
  try {
    return planOf(JSON.parse(detail))
  } catch {
    return []
  }
}

/**
 * “3/5 — writing the tests”: how far the plan is, and the task under way, if one is. The only
 * figure ever said: a share of the steps would be a guess dressed as one.
 */
export function planSummary(tasks: readonly Task[]): string {
  if (tasks.length === 0) return ""
  const done = `${tasks.filter(({ status }) => status === "completed").length}/${tasks.length}`
  const current = tasks.find(({ status }) => status === "in_progress")
  return current ? `${done} — ${oneLine(current.active || current.content, LINE - done.length - 3)}` : done
}

export function stepLine({ label, detail }: Step): string {
  return detail ? `${label} · ${detail}` : label
}

/** As the Python spells JSON, which a journal already holds. */
function planDetail(tasks: readonly Task[]): string {
  const task = (one: Task) =>
    `{${(["content", "active", "status"] as const).map((key) => `"${key}": ${JSON.stringify(one[key])}`).join(", ")}}`
  return `[${tasks.map(task).join(", ")}]`
}

const step = (label: string, detail = ""): Step => ({ label, detail, said: false })

function called(block: Record<string, unknown>): Step[] {
  const name = text(block["name"]) || "tool"
  const input = isTable(block["input"]) ? block["input"] : {}
  if (name === "TodoWrite") {
    const tasks = planOf(input["todos"])
    return tasks.length > 0 ? [step(PLAN, planDetail(tasks))] : []
  }
  const [label, ...keys] = TOOLS[name] ?? [name.split("__").at(-1) ?? name]
  const key = [...keys, ...HINTS].find((one) => input[one])
  return [step(label, key === undefined ? "" : oneLine(text(input[key])))]
}

function answered(content: unknown): string {
  if (!Array.isArray(content)) return text(content)
  return content
    .filter(isTable)
    .map((part) => text(part["text"]))
    .join(" ")
}

/** The steps an event of the stream is worth, in reading order. */
export function describeEvent(event: StreamEvent): Step[] {
  const { type, message } = event
  if (type === "ponos" && event["subtype"] === "message") {
    // The runner's own: what a person sent while the session ran, where the hooks handed it over.
    const said = oneLine(text(event["text"]))
    return said ? [step(MESSAGE, said)] : []
  }
  const content = isTable(message) ? message["content"] : null
  const blocks = Array.isArray(content) ? content.filter(isTable) : []
  if (type === "assistant") {
    return blocks.flatMap((block) => {
      if (block["type"] === "tool_use") return called(block)
      const said = block["type"] === "text" ? prose(text(block["text"])) : ""
      return said ? [{ label: said, detail: "", said: true }] : []
    })
  }
  if (type !== "user") return []
  return blocks
    .filter((block) => block["type"] === "tool_result" && block["is_error"])
    .map((block) => step("Error", oneLine(answered(block["content"]))))
}
