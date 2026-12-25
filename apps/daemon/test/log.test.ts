import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { afterEach, expect, test, vi } from "vitest"

import { closeJournal, journalPath, journalTail, log, openJournal } from "../src/log.ts"
import { machine } from "./support.ts"

afterEach(() => {
  closeJournal()
  vi.restoreAllMocks()
})

/** A state directory of the case's own, and what was printed meanwhile. */
function journal() {
  const { state } = machine()
  const printed: string[] = []
  vi.spyOn(process.stdout, "write").mockImplementation((text) => Boolean(printed.push(String(text))))
  openJournal({ state: () => state, mask: (text) => text.replaceAll("s3cret", "••••") })
  return { state, printed }
}

test("the journal is this account's alone, the file a rotation opens included, and five are kept", () => {
  const { state } = journal()
  const path = journalPath(state)
  const long = "x".repeat(400_000)
  for (let line = 0; line < 20; line += 1) log.quiet(`${line} ${long}`)
  const kept = readdirSync(join(state, "logs")).filter((name) => name.startsWith("ponos.log")).toSorted()
  expect(kept).toEqual(["ponos.log", "ponos.log.1", "ponos.log.2", "ponos.log.3", "ponos.log.4", "ponos.log.5"])
  for (const name of kept) {
    const { mode, size } = statSync(join(state, "logs", name))
    expect([name, mode & 0o777, size <= 1_000_000]).toEqual([name, 0o600, true])
  }
  expect(readFileSync(path, "utf8")).toContain(" 19 x")
})

test("what is said goes to the output and the file, an error's trace to the file alone, a key to neither", () => {
  const { printed, state } = journal()
  log.info("with s3cret")
  log.error("it broke\n    at here")
  log.quiet("only written")
  expect(printed).toEqual(["with ••••\n", "it broke\n"])
  expect(journalTail(state).map((line) => line.replace(/^[\d-]+ [\d:]+ /, ""))).toEqual([
    "INFO ponos: with ••••",
    "ERROR ponos: it broke",
    "    at here",
    "INFO ponos: only written",
  ])
})

test("before it is opened nothing is written, and what is quiet is not said at all", () => {
  const { state } = machine()
  const complained = vi.spyOn(console, "error").mockImplementation(() => {})
  log.quiet("nobody")
  log.warning("aloud")
  expect(complained.mock.calls).toEqual([["warning: aloud"]])
  expect([existsSync(journalPath(state)), journalTail(state)]).toEqual([false, []])
})
