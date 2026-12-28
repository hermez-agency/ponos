import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { unprefixed } from "./ticket-title.ts"

type Case = { project: string; title: string; shown: string }

// The runner's own cases (`packages/core/test/naming-planning.test.ts`): one rule, written twice.
const cases = JSON.parse(readFileSync(new URL("../../../../packages/core/test/titles.json", import.meta.url), "utf8")) as Case[]

test("a title loses the name of its project, by the runner's rule", () => {
  for (const { project, title, shown } of cases) assert.equal(unprefixed(title, project), shown, title)
})

test("a ticket without a project keeps its title", () => {
  assert.equal(unprefixed("Hermez — Faire X", undefined), "Hermez — Faire X")
})
