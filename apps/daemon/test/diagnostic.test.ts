import { diagnosticAccess, Voice } from "@ponos/core"
import { listTickets } from "@ponos/db"
import { expect, test } from "vitest"

import { fixesIn, fixMission, readFixes, Unreadable } from "../src/fixes.ts"
import { diagnosticPrompt } from "../src/prompts/diagnostic.ts"
import { bench } from "./bench.ts"
import { python } from "./python.ts"
import { folder, write } from "./support.ts"
import { pass } from "../src/pass.ts"

const fix = (changes: object = {}) => ({ title: "Say the *right* model", context: "c", expected: "e", done: "d", out: "o", ...changes })

test("what a diagnostic is told and how its fixes are read are the Python's", () => {
  const accesses = [
    { access: {}, variables: {} },
    { access: { mcp: ["leadz"], urls: "https://a.test, ftp://no", hosts: [{ address: "me@box:22", entry: "BOX", label: "the box" }, { address: "other" }, { address: "bad host" }] }, variables: { BOX: ["BOX_USER", "BOX_PASSWORD"] } },
    { access: { hosts: [{ address: "me@box", entry: "GONE" }] }, variables: {} },
  ]
  const fixes = [
    [fix(), fix({ after: [0, 0], priority: 140, subtype: "bug" }), fix({ type: "writing", subtype: "bug", after: [1, 0], priority: 12.7 })],
    { tickets: [fix({ subtype: "nonsense", title: "  a\n b ", priority: true })] },
    [], "text", null, [3], [fix({ context: " " })], [fix({ type: "diagnostic" })], [fix({ after: [0] })], [fix({ title: "", done: null })],
  ]
  const theirs = python("diagnostics", { prompts: accesses, fixes }) as { prompts: string[]; fixes: [unknown[], string][] }
  expect(accesses.map(({ access, variables }) => diagnosticPrompt(diagnosticAccess(access), new Map(Object.entries(variables))))).toEqual(theirs.prompts)
  const ours = fixes.map((raw) => {
    try {
      return [fixesIn(raw), ""]
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error
      return [[], error.message]
    }
  })
  // Python says a tuple of the types with its brackets.
  expect(ours).toEqual(theirs.fixes.map(([found, why]) => [found, why.replace(/\((.*)\)$/, (_, kinds: string) => kinds.replaceAll("'", ""))]))
})

test("no file is no fix, a broken one is said, and a mission holds its four parts", () => {
  const at = folder()
  expect(readFixes(at)).toEqual([])
  write(at, { "FIXES.json": "[{" })
  expect(() => readFixes(at)).toThrow("FIXES.json is not JSON")
  const [one] = fixesIn([fix()])
  if (!one) throw new Error("one was written")
  expect(fixMission(new Voice("fr"), one, "http://c/1")).toBe(
    "### Contexte\n\nc\n\n### Attendu\n\ne\n\n### Fini quand\n\nd\n\n### Hors périmètre\n\no\n\n*Écrit par le diagnostic http://c/1*",
  )
})

/** A diagnostic whose session wrote that. */
async function investigated(files: Record<string, string>, { ready = false, answer = "RESULT: ok — found it" } = {}) {
  const at = bench({ play: { writes: files, answer } })
  at.run.settings.setDiagnostic(at.site, "Site", { ...diagnosticAccess({ urls: "https://prod.test" }), ready })
  const ticket = at.ticket("The chat does not answer", { kind: "diagnostic", subtype: "" })
  const [entry] = await pass(at.run, { reference: ticket.id })
  const made = listTickets(at.board).filter(({ id }) => id !== ticket.id)
  return { ...at, ticket: at.now(ticket), entry, made }
}

const WRITTEN = { "ANSWER.md": "## Cause\n\nA key.\n", "FIXES.json": JSON.stringify([fix({ title: "First" }), fix({ title: "Second", after: [0], priority: 80, subtype: "bug" })]) }

test("a cause found: its fixes in the drafts, in order, after it; its report on the page; itself done", async () => {
  const { claude, comments, made, site, ticket } = await investigated(WRITTEN)
  expect([ticket.status, ticket.result]).toEqual(["done", expect.stringContaining("A key.")])
  const [first, second] = made.toSorted((one, other) => one.title.localeCompare(other.title))
  expect([first, second].map((one) => [one?.title, one?.status, one?.kind, one?.project])).toEqual([
    ["First", "draft", "code", site],
    ["Second", "draft", "code", site],
  ])
  expect(first?.after).toEqual([ticket.id])
  expect(second).toMatchObject({ after: [ticket.id, first?.id].toSorted(), priority: 80, subtype: "bug" })
  expect(comments(ticket)).toContain("Fix tickets created (2), in draft, each after this diagnostic: First, Second.")
  const prompt = JSON.stringify(claude.seen())
  expect(prompt).toContain("This ticket is a diagnostic")
  expect(prompt).toContain("https://prod.test")
})

test("fixes nobody can read: blocked, and none created; a cause not found creates none either", async () => {
  const broken = await investigated({ ...WRITTEN, "FIXES.json": "[{}]" })
  expect([broken.ticket.status, broken.made]).toEqual(["blocked", []])
  expect(broken.comments(broken.ticket)).toContain("its fix tickets cannot be read (ticket 0 of FIXES.json has no title, context, expected, done, out)")
  const unknown = await investigated(WRITTEN, { answer: "RESULT: blocked — no access to the logs" })
  expect([unknown.ticket.status, unknown.made]).toEqual(["blocked", []])
})

test("a project that wants them ready has them wait for the diagnostic, then start", async () => {
  const { made } = await investigated(WRITTEN, { ready: true })
  expect(made.map(({ status }) => status).toSorted()).not.toContain("draft")
})
