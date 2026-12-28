/** A model of a workflow is launched as it stands once its project is chosen: the server's own word on each, in both languages. */

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { PROJECTLESS_ID } from "@ponos/core"
import { checkGraph, getWorkflow, launchWorkflow, openDatabase, saveWorkflow } from "@ponos/db"
import { expect, onTestFinished, test } from "vitest"

import { linkProblems, nodeProblems } from "../src/lib/workflow-problems.ts"
import { begunFrom, WORKFLOW_TEMPLATES } from "../src/lib/workflow-templates.ts"
import { WORKFLOW_TEMPLATES_FRENCH } from "../src/lib/workflow-templates-french.ts"

const LANGUAGES = {
  English: (text: string) => text,
  French: (text: string) => WORKFLOW_TEMPLATES_FRENCH[text] ?? `not translated: ${text}`,
}
const EACH = Object.entries(LANGUAGES).flatMap(([language, t]) => WORKFLOW_TEMPLATES.map((template) => ({ language, t, id: template.id, template })))

function board() {
  const folder = mkdtempSync(join(tmpdir(), "ponos-models-"))
  const on = openDatabase(join(folder, "ponos.db"))
  onTestFinished(() => {
    on.close()
    rmSync(folder, { recursive: true, force: true })
  })
  return on
}

test.each(EACH)("“$id” is saved and launched without a touch, in $language", ({ t, template }) => {
  const on = board()
  const begun = begunFrom(template, t)
  const id = saveWorkflow(on, "", { ...begun, project: PROJECTLESS_ID })
  const kept = getWorkflow(on, id)
  // What the server keeps is what was drawn: no icon, no colour and no setting it does not know.
  expect(kept).toMatchObject({ name: begun.name, icon: template.icon, color: template.color, description: begun.description })
  expect(kept?.graph.nodes).toEqual(begun.nodes)
  expect(kept?.graph.edges).toHaveLength(template.edges.length)
  expect(() => launchWorkflow(on, id)).not.toThrow()
})

test.each(WORKFLOW_TEMPLATES)("“$id” has nothing to fix nor to look at: every way out leads somewhere, and every step has its icon", ({ nodes, edges }) => {
  expect(() => checkGraph({ nodes, edges } as never)).not.toThrow()
  expect([...nodeProblems(nodes), ...linkProblems(nodes, edges)]).toEqual([])
  const ways = nodes.flatMap(({ id, type, outputs = [] }) =>
    type === "if" ? [`${id} yes`, `${id} no`] : type === "switch" ? [...outputs.map((output) => `${id} ${output.id}`), `${id} default`] : []
  )
  const led = new Set(edges.map(({ source, output }) => `${source} ${output}`))
  expect(ways.filter((way) => !led.has(way))).toEqual([])
  expect(nodes.filter(({ icon }) => !icon)).toEqual([])
  // Without a type, a ticket stops to ask for one.
  expect(nodes.filter(({ type, kind }) => type === "prompt" && !kind)).toEqual([])
})

test("nothing of a model is left in English, and nothing translated is of no model", () => {
  const said = new Set<string>()
  for (const template of WORKFLOW_TEMPLATES) begunFrom(template, (text) => (said.add(text), text))
  expect(new Set(Object.keys(WORKFLOW_TEMPLATES_FRENCH))).toEqual(said)
})
