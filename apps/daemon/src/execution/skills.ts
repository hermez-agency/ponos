/** The skills of its project, placed where a ticket works — `execution.py`. */

import { installSkills } from "../skills.ts"
import type { ExecutionDesk, RunningJob } from "./desk.ts"
import { spared } from "./given.ts"

export function placeSkills({ say, skills }: ExecutionDesk, { project, workdir }: RunningJob): void {
  const nothing = { placed: [], keptFromRepository: [] }
  const { keptFromRepository, placed } = spared(`skills not placed in ${workdir}`, nothing, () =>
    installSkills(skills, workdir, project.page_id),
  )
  if (placed.length > 0) say(`    · skills placed: ${placed.join(", ")}`)
  if (keptFromRepository.length > 0) say(`    · skills the repository already has, kept: ${keptFromRepository.join(", ")}`)
}
