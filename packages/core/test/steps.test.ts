/** How `test_progress.py` reads the steps of a session. */

import { expect, test } from "vitest"

import { describeEvent, planOf, planSummary, PROSE, readPlan, stepLine } from "../src/index.ts"

const did = (name: string, input: unknown) => ({ type: "tool_use", name, input })
const said = (text: string) => ({ type: "text", text })
const steps = (...content: unknown[]) => describeEvent({ type: "assistant", message: { content } })
const answered = (block: unknown) => describeEvent({ type: "user", message: { content: [block] } })

test("an event becomes the line a person would write", () => {
  const read = steps(
    said("I will read the config.\n\nThen the tests."),
    did("Bash", { command: "npm test -- --watch=false" }),
    did("Read", { file_path: "src/app/config.ts" }),
  )
  expect(read.map(stepLine)).toEqual([
    "I will read the config.\nThen the tests.",
    "Bash · npm test -- --watch=false",
    "Read · src/app/config.ts",
  ])
  expect(read.map((step) => step.said)).toEqual([true, false, false])
})

test("what the agent said is kept whole, up to a turn no step can hold", () => {
  const paragraph = "Le ticket parle de la documentation. ".repeat(20)
  expect(steps(said(paragraph))[0]?.label).toBe(paragraph.trim())
  const [long] = steps(said("x".repeat(PROSE + 500)))
  expect([long?.label.length, long?.label.endsWith("…")]).toEqual([PROSE, true])
})

test("a tool nobody named still says what it touched", () => {
  expect(steps(did("mcp__github__create_pull_request", { url: "x/y#3" })).map(stepLine)).toEqual(["create_pull_request · x/y#3"])
  expect(steps(did("Read", {}), { type: "tool_use" }).map(stepLine)).toEqual(["Read", "tool"])
})

test("only a tool that failed is worth a line, the payload never is", () => {
  expect(answered({ type: "tool_result", content: "ok" })).toEqual([])
  expect(answered({ type: "tool_result", is_error: true, content: [{ text: "exit 1" }] }).map(stepLine)).toEqual(["Error · exit 1"])
  expect(describeEvent({ type: "result", num_turns: 4 })).toEqual([])
})

test("a todo list becomes a plan, which says how far it is", () => {
  const todos = [
    { content: "Do a", activeForm: "Doing a", status: "completed" },
    { content: "Do b", activeForm: "Doing b", status: "in_progress" },
    { content: "Do c", status: "nonsense" },
    { content: "  " },
  ]
  const [plan] = steps(did("TodoWrite", { todos }))
  expect(plan?.label).toBe("Plan")
  expect(plan?.detail.startsWith('[{"content": "Do a", "active": "Doing a", "status": "completed"}, ')).toBe(true)
  const tasks = readPlan(plan?.detail ?? "")
  expect(tasks.map(({ status }) => status)).toEqual(["completed", "in_progress", "pending"])
  expect(planSummary(tasks)).toBe("1/3 — Doing b")
  expect(planSummary(planOf([{ content: "x", status: "completed" }]))).toBe("1/1")
  expect([planSummary([]), readPlan("not json"), planOf(null), steps(did("TodoWrite", { todos: [] }))]).toEqual(["", [], [], []])
})

test("a message sent while the session ran is a step of its own", () => {
  const sent = describeEvent({ type: "ponos", subtype: "message", text: "Attends\nun peu" })
  expect(sent.map(stepLine)).toEqual(["Message · Attends un peu"])
  expect(describeEvent({ type: "system", subtype: "init" })).toEqual([])
})
