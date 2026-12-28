/* Which workflows a search keeps, without a DOM.
 *
 * Kept apart like `schedule-search.ts`, so `node --test` reads it as it stands. A workflow is looked for by what
 * its card says — its name, its description, its project — and by the titles of its steps, which are what is
 * remembered of one whose name was forgotten. */

import { folded } from "./settings-search.ts"

/** What the list is asked for: the words typed, and a project's id ("" for any). */
export interface WorkflowFilter {
  q?: unknown
  project?: unknown
}

/** One workflow, as the search reads it. */
export interface Findable {
  name: string
  description?: string
  project: string
  project_name: string
  nodes: readonly { title?: string }[]
}

/** Whether a search is on. */
export const filtering = ({ q, project }: WorkflowFilter = {}): boolean =>
  [q, project].some((value) => String(value ?? "").trim() !== "")

/** Whether a workflow is kept: it is of the project asked for, and says every word. */
export function keeps(workflow: Findable, filter: WorkflowFilter = {}): boolean {
  const project = String(filter.project ?? "").trim()
  if (project && workflow.project !== project) return false
  const words = folded(String(filter.q ?? "")).split(/\s+/).filter(Boolean)
  const { name, description = "", project_name: its, nodes } = workflow
  const said = folded([name, description, its, ...nodes.map(({ title = "" }) => title)].join(" "))
  return words.every((word) => said.includes(word))
}
