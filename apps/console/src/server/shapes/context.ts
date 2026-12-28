import { z } from "zod"

export const Context = z.object({
  text: z.string(),
  page: z.string().describe("The page it is written on, \"\" where the workspace has none."),
  editable: z.boolean(),
}).describe("The standing context: what reaches every ticket before the ticket itself.")

export const ContextSaved = z.object({
  ok: z.boolean(),
  text: z.string().describe("What the page now says, trimmed."),
})

export const LibraryFile = z.object({
  id: z.int(),
  name: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  projects: z.array(z.string()).describe("The ids of the projects it is for; empty for every project."),
  project_names: z.array(z.string()),
  kind: z.string().describe("image, video or document."),
  type: z.string(),
  size: z.int(),
  created: z.string(),
  updated: z.string(),
  path: z.string().describe("Where a session reads it on this machine."),
}).describe("One reference file of the library — see library.py.")

export const Library = z.object({
  files: z.array(LibraryFile),
  tags: z.array(z.string()).describe("Every tag in use."),
  count: z.int().describe("Files in the library, whatever the filters."),
  total: z.int().describe("Bytes the library takes."),
  max_mb: z.int().describe("The most a file may weigh."),
})

export const LibraryKept = z.object({
  files: z.array(LibraryFile),
  tags: z.array(z.string()).describe("Every tag in use."),
  count: z.int().describe("Files in the library, whatever the filters."),
  total: z.int().describe("Bytes the library takes."),
  max_mb: z.int().describe("The most a file may weigh."),
  kept: LibraryFile,
})

export const Memory = z.object({
  id: z.int(),
  text: z.string(),
  kind: z.string().describe("person, preference, project or reference."),
  scope: z.string().describe("\"\" for every project, else the project's id."),
  scope_name: z.string(),
  source: z.string().describe("ticket, chat or manual."),
  source_ref: z.string().describe("The ticket or the conversation it came from; `file:<name>` for an imported file."),
  status: z.string().describe("accepted (sessions read it), proposed (waiting) or refused."),
  created: z.string(),
  updated: z.string(),
}).describe("One thing Ponos remembers — see memory.py.")

export const Memories = z.object({
  memories: z.array(Memory),
  kinds: z.array(z.string()),
  auto_accept: z.boolean().describe("Whether a proposal is accepted without waiting."),
  importable: z.int().describe("Memory files of the console's assistant not imported yet."),
  limit: z.int().describe("Characters in one memory."),
  capacity: z.int().describe("Characters of memories a prompt carries at most."),
})

export const MemoriesImported = z.object({
  memories: z.array(Memory),
  kinds: z.array(z.string()),
  auto_accept: z.boolean().describe("Whether a proposal is accepted without waiting."),
  importable: z.int().describe("Memory files of the console's assistant not imported yet."),
  limit: z.int().describe("Characters in one memory."),
  capacity: z.int().describe("Characters of memories a prompt carries at most."),
  imported: z.int(),
})

export const RepositorySkill = z.object({
  name: z.string(),
  description: z.string(),
  project: z.string(),
  project_name: z.string(),
  repository: z.string(),
})

export const SkillClash = z.object({
  project: z.string(),
  project_name: z.string(),
})

export const Skill = z.object({
  id: z.int(),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  scope: z.array(z.string()).describe("Project ids; empty for every session."),
  files: z.int().describe("Files beside the SKILL.md."),
  created: z.string(),
  updated: z.string(),
  scope_names: z.array(z.string()),
  conflicts: z.array(SkillClash).describe("Projects in its scope whose repository already holds a skill of that name: theirs wins."),
}).describe("A skill Ponos gives its sessions — see skills.py.")

export const SkillFile = z.object({
  path: z.string(),
  size: z.int(),
})

export const SkillOpened = z.object({
  id: z.int(),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  scope: z.array(z.string()),
  files: z.int(),
  created: z.string(),
  updated: z.string(),
  markdown: z.string(),
  body: z.string(),
  attached: z.array(SkillFile),
})

export const Skills = z.object({
  skills: z.array(Skill),
  repositories: z.array(RepositorySkill).describe("What the repositories hold, read only."),
  file_limit: z.int().describe("Bytes in one attached file."),
})
