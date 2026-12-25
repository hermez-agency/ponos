import { existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { ticketOfLog } from "@ponos/db"
import { expect, test } from "vitest"

import { keepRotation, lastRotation, rotate } from "../src/rotation.ts"
import { machine, type Machine } from "./support.ts"

/** A log of `size` bytes last written `age` seconds ago. */
function log({ state }: Machine, name: string, size: number, age: number): string {
  mkdirSync(join(state, "logs"), { recursive: true })
  const path = join(state, "logs", name)
  writeFileSync(path, "x".repeat(size))
  const moment = Date.now() / 1000 - age
  utimesSync(path, moment, moment)
  return path
}

test("the oldest logs go first, down to ninety percent", async () => {
  const on = machine()
  // Seven files of 100 bytes, against a ceiling of 600: two out, one being still over 540.
  const files = [1, 2, 3, 4, 5, 6, 7].map((n) => log(on, `20261101-00000${n}-0000000${n}.jsonl`, 100, 1000 - n * 100))
  expect(await rotate(600, new Set())).toMatchObject({ removed: 2, freed: 200, size: 500, blocked: false })
  expect(files.map((path) => existsSync(path))).toEqual([false, false, true, true, true, true, true])
})

test("a folder under its ceiling is left alone", async () => {
  const on = machine()
  const kept = log(on, "20261101-000001-00000001.jsonl", 100, 50)
  expect(await rotate(100, new Set())).toMatchObject({ removed: 0, size: 100, blocked: false })
  expect(existsSync(kept)).toBe(true)
})

test("protected tickets and the service's journal stay, however far over", async () => {
  const on = machine()
  const kept = [
    log(on, "ponos.log", 300, 5000),
    log(on, "20261101-000001-aaaaaaaa.jsonl", 300, 4000),
    log(on, "20261101-000002-aaaaaaaa-on.jsonl", 100, 3900),
  ]
  const free = [log(on, "20261101-000003-bbbbbbbb.jsonl", 100, 3000), log(on, "ponos.log.1", 100, 6000)]
  expect(await rotate(500, new Set(["aaaaaaaa"]))).toMatchObject({ size: 700, blocked: true })
  expect(kept.every((path) => existsSync(path))).toBe(true)
  expect(free.some((path) => existsSync(path))).toBe(false)
})

test("a ticket is read from the name of its logs", () => {
  expect(ticketOfLog("20261101-120000-1a2b3c4d.jsonl")).toBe("1a2b3c4d")
  expect(ticketOfLog("20261101-120000-1a2b3c4d-on.jsonl.gz")).toBe("1a2b3c4d")
  expect(ticketOfLog("20261101-120000-1a2b3c4d.setup.log")).toBe("1a2b3c4d")
  expect(ticketOfLog("ponos.log")).toBe("")
  expect(ticketOfLog("20261101-120000-ideas-1a2b3c4d.jsonl")).toBe("")
})

test("the last rotation is remembered for the doctor", () => {
  const { state } = machine()
  expect(lastRotation()).toBeNull()
  const found = { at: 1, removed: 3, freed: 30, size: 7, cap: 10, blocked: true }
  keepRotation(found)
  expect(lastRotation()).toEqual(found)
  writeFileSync(join(state, "logs-rotation.json"), '{"at": 1}')
  expect(lastRotation()).toBeNull()
})
