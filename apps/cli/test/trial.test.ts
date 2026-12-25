/** `dist/trial.js` on boards of its own: what a version is asked before it takes the place of another. */

import { readdirSync } from "node:fs"
import { dirname, resolve } from "node:path"

import { expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, launched } from "./lines.ts"

const TRIAL = resolve(import.meta.dirname, "../dist/trial.js")

test.for([
  ["nobody has claimed", {}],
  ["opens with an email and a password", { PONOS_WEB_PASSWORD: "a long enough one" }],
  ["opens with a token of its owner's", { PONOS_WEB_TOKEN: "a-token-set-by-hand" }],
])("a console that %s is one that answers", { timeout: 60_000 }, async ([, keys]) => {
  const at = home(CONFIGURATION.replace("[web]\n", '[web]\nemail = "someone@ponos.example"\n'), keys as Record<string, string>)
  seed(at)
  const said = await launched(process.execPath, [TRIAL], at.environment)
  expect(said).toMatchObject({ code: 0, err: "" })
  expect(said.out).toMatch(/^it opens a copy of this board: \d+ ticket\(s\), and its console answers\n$/)
  // Tried on a copy, of which nothing is left.
  expect(readdirSync(dirname(at.state)).filter((name) => name.startsWith("ponos-trial-"))).toEqual([])
})
