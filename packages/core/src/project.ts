/**
 * What a ticket is worked in, for and as: its project, the goal it serves, the agent
 * it is given to — the shapes of `projects.py`, `goals.py` and `agents.py`.
 *
 * Only what the rows say. Finding a project's clone on the machine, and reading the
 * three out of the board, belong to who has a disk and a database.
 */

import { z } from "zod"

export const Project = z.object({
  name: z.string(),
  /** Its clone on the machine; null for a project without a repository. */
  path: z.string().nullable().default(null),
  page_id: z.string().default(""),
  github: z.string().default(""),
  /** The text of its page: standing instructions. */
  brief: z.string().default(""),
  /** Which declaration of its page is out of date, when it was found by another. */
  note: z.string().default(""),
  /** What a run had to fetch before the project existed here at all. */
  cloned: z.string().default(""),
})
export type Project = z.infer<typeof Project>

/** A project with a repository is worked on in git; the others are not. */
export function isCode(project: Pick<Project, "path">): boolean {
  return project.path !== null
}

export const Goal = z.object({
  name: z.string().default(""),
  brief: z.string().default(""),
  criterion: z.string().default(""),
  due: z.string().default(""),
})
export type Goal = z.infer<typeof Goal>

export const Agent = z.object({
  name: z.string().default(""),
  brief: z.string().default(""),
  model: z.string().default(""),
})
export type Agent = z.infer<typeof Agent>
