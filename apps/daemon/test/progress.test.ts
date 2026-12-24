/** The live line of `test_progress.py`; how a step is read is in `packages/core/test/steps.test.ts`. */

import { describeEvent, LINE, type Step } from "@ponos/core"
import { StoreError } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { Live } from "../src/progress.ts"

const did = (label: string, detail: string): Step => ({ label, detail, said: false })

function reporting({ refuses = false } = {}) {
  const lines: string[] = []
  const said: string[] = []
  let now = 0
  vi.spyOn(performance, "now").mockImplementation(() => now * 1000)
  const publish = (line: string) => {
    if (refuses) throw new StoreError("403 forbidden")
    lines.push(line)
  }
  const live = new Live({ publish, say: (message) => said.push(message) })
  return { live, lines, said, wait: (seconds: number) => (now += seconds) }
}

test("steps are written on the cadence, and not before", () => {
  const { live, lines, wait } = reporting()
  for (let index = 0; index < 5; index += 1) {
    wait(1)
    live.add(did("Read", `file-${index}.py`))
  }
  expect(lines).toEqual([])
  wait(6)
  live.add(did("Bash", "pytest"))
  expect([lines, live.written]).toEqual([["Bash · pytest"], 6])
})

test("what still waits is written when the session ends, and the column emptied", () => {
  const { live, lines } = reporting()
  live.add(did("Edit", "src/x.py"))
  live.close()
  expect(lines).toEqual(["Edit · src/x.py", ""])
  const quiet = reporting()
  quiet.live.close()
  expect(quiet.lines).toEqual([])
})

test("the same step twice in a row is said once", () => {
  const { live, lines } = reporting()
  for (const file of ["x", "x", "y", "x"]) live.add(did("Read", file))
  live.flush()
  expect([live.written, lines]).toEqual([3, ["Read · x"]])
})

test("a paragraph is one short line on the board", () => {
  const { live, lines } = reporting()
  live.add({ label: "Le ticket parle de la documentation. ".repeat(20), detail: "", said: true })
  live.flush()
  expect(lines[0]?.length).toBe(LINE)
})

test("a board that refuses costs the report, and not the ticket", () => {
  const { live, said, wait } = reporting({ refuses: true })
  for (let index = 0; index < 10; index += 1) {
    wait(11)
    live.add(did("Read", `file-${index}.py`))
  }
  live.close()
  expect(live.isOff).toBe(true)
  expect(said).toEqual(["    ! live steps switched off for this ticket: 403 forbidden"])
})

test("a plan says how far it is, whatever was done since", () => {
  const { live, lines } = reporting()
  const todos = ["completed", "completed", "in_progress", "pending"].map((status, index) => ({
    content: `Do ${index}`,
    activeForm: `Doing ${index}`,
    status,
  }))
  const input = { type: "tool_use", name: "TodoWrite", input: { todos } }
  live.event({ type: "assistant", message: { content: [input] } })
  live.add(did("Bash", "npm test"))
  live.flush()
  expect(lines).toEqual(["2/4 — Doing 2"])
  expect(describeEvent({ type: "result" })).toEqual([])
})
