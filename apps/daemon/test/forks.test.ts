import { join } from "node:path"

import { type Database, forgetFork, pendingFork, Run } from "@ponos/db"
import { beforeEach, expect, test, vi } from "vitest"

import { askFork, ForkRefused, NoSuchRun } from "../src/forks.ts"
import { board, machine, type Machine, write } from "./support.ts"

const TICKET = "f".repeat(32)

function said(uuid: string, parent: string | null = null) {
  return { type: "assistant", uuid, parent_tool_use_id: parent, message: { content: [{ type: "text", text: "One." }] } }
}

const describe = () => [{ label: "One.", detail: "", said: true }]

let on: Machine
let held: Database
let run: Run
let id: number

beforeEach(() => {
  on = machine()
  vi.stubEnv("CLAUDE_CONFIG_DIR", undefined)
  held = board(on)
  run = Run.start(held, { ticket: TICKET, session: "s-1" }, { describe })
  run.event(said("u-1"))
  run.event(said("u-2", "call-x"))
  id = run.id ?? 0
})

function transcript(...uuids: string[]): void {
  const lines = uuids.map((uuid) => `{"type":"assistant","uuid":"${uuid}"}\n`)
  write(join(on.root, ".claude", "projects"), { "-other/s-2.jsonl": "", "-work-app/s-1.jsonl": lines.join("") })
}

test("a branch is refused where no session can start, before anything is written", async () => {
  transcript("u-1")
  const asked = (position: number) => askFork(held, { run: id, position })
  await expect(asked(1)).rejects.toThrow("still going")
  run.end("failed", { code: "crashed" })
  await expect(asked(2), "a subagent's step").rejects.toThrow("cannot start from this step")
  transcript("u-9")
  await expect(asked(1), "the message is not in it").rejects.toThrow("no longer on this machine")
  await expect(asked(1)).rejects.toBeInstanceOf(ForkRefused)
  await expect(askFork(held, { run: 999, position: 1 })).rejects.toBeInstanceOf(NoSuchRun)
  expect(pendingFork(held, TICKET)).toBeNull()
})

test("a session the machine no longer has is no session to cut", async () => {
  run.end("failed")
  await expect(askFork(held, { run: id, position: 1 })).rejects.toThrow("no longer on this machine")
})

test("a branch is kept until it is taken, the second asked replacing the first", async () => {
  run.end("failed")
  transcript("u-0", "u-1")
  const first = await askFork(held, { run: id, position: 1, message: "  This time, by the API.  " })
  const fork = { ticket: TICKET, run: id, position: 1, session: "s-1", anchor: "u-1" }
  expect(first).toEqual({ ...fork, message: "This time, by the API." })
  expect(pendingFork(held, TICKET)).toEqual(first)
  await askFork(held, { run: id, position: 1, message: "é".repeat(5000) })
  expect(pendingFork(held, TICKET)).toEqual({ ...fork, message: "é".repeat(4000) })
  forgetFork(held, TICKET)
  expect(pendingFork(held, TICKET)).toBeNull()
})

test("a table that cannot be read starts the ticket from its start", () => {
  held.client.exec("DROP TABLE forks")
  expect(pendingFork(held, TICKET)).toBeNull()
  expect(() => forgetFork(held, TICKET)).not.toThrow()
})
