/** What a session's last words are read as — the pure cases of `test_execution.py`. */

import { join } from "node:path"

import { expect, test } from "vitest"

import { answerIn, isDoneElsewhere, isSettled, reportIn } from "../src/execution/answer.ts"
import { answeredAnyway } from "../src/execution/kept.ts"
import { matches } from "../src/globs.ts"
import { signalName } from "../src/resources.ts"
import { isSignalled } from "../src/session/ending.ts"
import { OUTCOME } from "../src/session/outcome.ts"
import { folder, write } from "./support.ts"

test("a report loses its trailing RESULT lines, whatever their markup", () => {
  expect(reportIn("Done.\n\n**RESULT: ok — x**")).toBe("Done.")
  expect(reportIn("Done.\n# Result: ok\nRESULT: ok — x\n")).toBe("Done.")
  expect(reportIn("RESULT: said early.\nThen more.")).toBe("RESULT: said early.\nThen more.")
})

test("an answer file is read stripped, and a missing one is empty", () => {
  const at = folder()
  expect(answerIn(at)).toBe("")
  write(at, { "ANSWER.md": "\n  The text.\n\n" })
  expect(answerIn(at)).toBe("The text.")
  expect(answerIn(join(at, "nowhere"))).toBe("")
})

test("work done on a dashboard is told from a report about the code, in both languages", () => {
  for (const said of ["Variable ajoutée sur Dokploy, service redéployé.", "The DNS record is set at the registrar.", "Déployé en production."]) {
    expect(isDoneElsewhere(said), said).toBe(true)
  }
  for (const said of [
    "J'ai modifié le fichier de configuration, puis déployé sur Vercel.",
    "Fixed the component and redeployed.",
    "deploy.py now waits for Dokploy.",
    "Rien à signaler.",
  ]) {
    expect(isDoneElsewhere(said), said).toBe(false)
  }
})

test("a change that was there already is told from one that was lost", () => {
  for (const said of ["déjà corrigé sur main", "already fixed by #12", "Rien à changer : la page est en place", "merged in 1a2b3c4d", "aucun correctif n'est nécessaire"]) {
    expect(isSettled(said), said).toBe(true)
  }
  for (const said of ["I fixed the file app.py", "terminé", "corrigé dans le code, déjà testé : app.ts"]) expect(isSettled(said), said).toBe(false)
})

const job = (...comments: string[]) => ({ comments }) as unknown as Parameters<typeof answeredAnyway>[0]

test("only a blocked session that asks nothing, on a ticket spoken on, has answered anyway", () => {
  const blocked = { ...OUTCOME, blocked: true, question: null }
  expect(answeredAnyway(job("Do it."), blocked)).toBe(true)
  expect(answeredAnyway(job(), blocked)).toBe(false)
  expect(answeredAnyway(job("Do it."), { ...blocked, overBudget: true })).toBe(false)
  expect(answeredAnyway(job("Do it."), { ...blocked, blocked: false })).toBe(false)
})

test("a death by signal is told from a failure, and named", () => {
  expect([-9, 137, -15, 143].map(signalName)).toEqual(["SIGKILL (signal 9)", "SIGKILL (signal 9)", "SIGTERM (signal 15)", "SIGTERM (signal 15)"])
  const died = { ...OUTCOME, code: 137 }
  expect(isSignalled(died)).toBe(true)
  for (const other of [{ timedOut: true }, { stopped: true }, { ok: true }, { code: 1 }]) expect(isSignalled({ ...died, ...other })).toBe(false)
})

test("a glob of generated files covers what git's own would", () => {
  expect(matches("*.lock", "uv.lock")).toBe(true)
  expect(matches("*.lock", "sub/uv.lock")).toBe(false)
  expect(matches("docs/**/*.html", "docs/index.html")).toBe(true)
  expect(matches("docs/**/*.html", "docs/a/b/index.html")).toBe(true)
})
