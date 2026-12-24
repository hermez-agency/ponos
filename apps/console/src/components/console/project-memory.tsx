import { Worded } from "@/lib/i18n"
import { settingsFrench } from "@/lib/settings-store"

import { GlobalMemories, MemoryList } from "./memory-list"
import type { ProjectItem } from "@/resources/projects"

/* The memory a project's Context tab shows under its brief: the memories of that
 * project alone, as editable as on Context → Memory, and the global ones a
 * session of the project is told as well, folded and read-only. Loaded apart,
 * with the words of the settings pages, so the project's first paint does not
 * carry them. */
export function ProjectMemory({ project }: { project: ProjectItem }) {
  return (
    <Worded words={settingsFrench}>
      <MemoryList scope={project.id} />
      <GlobalMemories projectName={project.name} />
    </Worded>
  )
}
