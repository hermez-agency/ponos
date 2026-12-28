import { z } from "zod"

export const ByKind = z.object({
  code: z.boolean(),
  publication: z.boolean(),
  writing: z.boolean(),
  external: z.boolean(),
  diagnostic: z.boolean(),
}).describe("One switch for each type of ticket. A diagnostic's is always off: it closes by itself once its fix tickets are written, and there is nothing of it to validate.")

export const DiagnosticHost = z.object({
  address: z.string().describe("`user@host`, a port after a colon at most."),
  entry: z.string().describe("The vault entry that opens it; empty, the keys the machine already has."),
  label: z.string().describe("What the machine is, for the person reading the report."),
}).describe("A machine a project's diagnostics may open a shell on — see diagnostic.py.")

export const GuardBlock = z.object({
  ticket: z.string(),
  title: z.string(),
  at: z.string(),
  text: z.string(),
})

export const GuardRules = z.object({
  read_only: z.array(z.string()),
  forbidden: z.array(z.string()),
  commands: z.array(z.string()),
  push_default: z.boolean(),
  force_push: z.boolean(),
  delete_branch: z.boolean(),
})

export const Picture = z.object({
  kind: z.enum(["image", "emoji", ""]),
  src: z.string().optional(),
  emoji: z.string().optional(),
  url: z.string().optional().describe("The address a pasted picture lives at — somebody else's, so not a secret."),
  pending: z.boolean().optional().describe("Chosen here, and not yet taken by the board."),
  error: z.string().optional().describe("Why the board did not take it — it is tried again at the next reading."),
  conflict: z.enum(["board", "console", ""]).optional().describe("Changed on both sides between two readings: which side's picture won."),
}).describe("One of a project's two pictures, as the console draws it. `src` is the console's own address for the image, never the board's: the server keeps a copy and serves that.")

export const Pictures = z.object({
  id: z.string(),
  cover: Picture,
  icon: Picture,
}).describe("What a picture's change answers: both pictures of the project, as they now are.")

export const Project = z.object({
  id: z.string().describe("Empty for a project the configuration names and the board has never heard of."),
  name: z.string(),
  kind: z.string(),
  url: z.string(),
  repository: z.string().optional().describe("What the project page declares, when it declares anything."),
  path: z.string().optional(),
  description: z.string().optional().describe("What it does, in a sentence, and its public address — the page's columns, empty when it has none."),
  site: z.string().optional(),
  configured: z.string().optional().describe("The `[projects]` entry of the configuration, where there is one."),
  located: z.string().optional().describe("Where the clone really is on this machine — said only by the project's own page, empty when there is none."),
  source: z.enum(["board", "config"]).optional().describe("Where this row came from: the board, or the file on this machine."),
  cover: Picture.optional().describe("The banner of its page, and the mark in front of its name. See `Picture`."),
  icon: Picture.optional(),
  builtin: z.boolean().optional().describe("« Sans projet », where the tickets without a project go: never deleted, never given a repository. See `projectless.py`."),
  shelved: z.boolean().optional().describe("Archived — put away, not deleted: hidden from the lists and the pickers, no ideas and no schedule for it, its tickets kept. See `projects.SHELVED`."),
})

export const ProjectBrief = z.object({
  content: z.string(),
  version: z.string().describe("What `saveProject` is handed back as `base`: refused if the page no longer says it."),
  losses: z.record(z.string(), z.int()).describe("What a save would drop of the page, by kind and count — empty: a page is its Markdown."),
}).describe("A project's brief as the editor opens it, and what saving it would not keep.")

export const ProjectBrowser = z.object({
  value: z.enum(["ponos", "chrome"]).describe("What applies to it: its own word, or `[browser] default`."),
  own: z.boolean().describe("Whether the project says so itself."),
  global: z.enum(["ponos", "chrome"]).describe("`[browser] default`, whatever the project says."),
  missing: z.string().describe("Why Ponos's browser cannot start on this machine, \"\" when it can."),
  project: z.string().describe("The project's name, which its profile is kept under."),
  sites: z.array(z.string()).describe("The domains its profile holds cookies for: the sites it is signed in to."),
}).describe("The browser of a project's external tickets — see browser.py.")

export const ProjectCheck = z.object({
  repository: z.string().optional().describe("The repository as it will be kept: `https://github.com/owner/name`."),
  cloned: z.string().optional().describe("Where this machine already has its clone; empty, it is cloned at the first ticket."),
  repository_error: z.string().optional(),
  path: z.string().optional(),
  origin: z.string().optional().describe("The folder's `origin` remote — a GitHub address when it is GitHub's."),
  path_error: z.string().optional(),
}).describe("What a repository and a folder turn out to be, asked while a new project is written.")

export const ProjectDeleted = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().describe("Where the page can be restored from; empty when the board has no such address."),
  tickets: z.int(),
  blocked: z.int(),
  trashed: z.int(),
}).describe("What deleting a project did, as the server counts it.")

export const ProjectDetail = z.object({
  id: z.string().describe("Empty for a project the configuration names and the board has never heard of."),
  name: z.string(),
  kind: z.string(),
  url: z.string(),
  repository: z.string().optional().describe("What the project page declares, when it declares anything."),
  path: z.string().optional(),
  description: z.string().optional().describe("What it does, in a sentence, and its public address — the page's columns, empty when it has none."),
  site: z.string().optional(),
  configured: z.string().optional().describe("The `[projects]` entry of the configuration, where there is one."),
  located: z.string().optional().describe("Where the clone really is on this machine — said only by the project's own page, empty when there is none."),
  source: z.enum(["board", "config"]).optional().describe("Where this row came from: the board, or the file on this machine."),
  cover: Picture.optional().describe("The banner of its page, and the mark in front of its name. See `Picture`."),
  icon: Picture.optional(),
  builtin: z.boolean().optional().describe("« Sans projet », where the tickets without a project go: never deleted, never given a repository. See `projectless.py`."),
  shelved: z.boolean().optional().describe("Archived — put away, not deleted: hidden from the lists and the pickers, no ideas and no schedule for it, its tickets kept. See `projects.SHELVED`."),
  content: z.string(),
  version: z.string(),
}).describe("One project, opened: the row, and what is written on its page.")

export const ProjectDiagnostic = z.object({
  mcp: z.array(z.string()).describe("The admin MCP servers they may ask, by name, read only."),
  hosts: z.array(DiagnosticHost),
  urls: z.array(z.string()).describe("The production addresses they may `curl`, GET only."),
  ready: z.boolean().describe("Whether their fix tickets go straight to Ready rather than to the drafts."),
  entries: z.array(z.string()).describe("The names of the vault's entries, to choose a host's from."),
}).describe("What a project's diagnostics may reach, and where their fix tickets land.")

export const ProjectGuards = z.object({
  rules: GuardRules.describe("The file's `[guards]` and the project's own, together."),
  own: z.boolean().describe("Whether the project's `.ponos.toml` adds rules of its own."),
  blocks: z.array(GuardBlock).describe("The latest refusals, newest first."),
}).describe("What a project's sessions may not do, and what was refused lately — see guards.py.")

export const ProjectIdeas = z.object({
  enabled: z.boolean().describe("What applies to it: its own word, or the file's."),
  own: z.boolean().describe("Whether the project says so itself, against the file saying for it."),
  schedule: z.string().describe("`runner.ideas_schedule`, so the page can say that nothing is scheduled at all."),
}).describe("Whether ideas are found for a project on a schedule — see idea_schedule.py.")

export const ProjectLocalCi = z.object({
  enabled: z.boolean().describe("What applies to it: its own word, or the file's."),
  own: z.boolean().describe("Whether the project says so itself, against `runner.local_ci` saying for it."),
  global: z.boolean().describe("`runner.local_ci`, whatever the project says."),
  command: z.string().describe("What runs its CI; empty, its GitHub workflows through `act` when it is installed."),
  docker: z.boolean().describe("Whether Docker answers on this machine."),
  unavailable: z.string().describe("Why it cannot be turned on here, or empty when it can."),
}).describe("Whether a project's CI runs on this machine before its pull request — see local_ci.py.")

export const ProjectNotes = z.object({
  id: z.string(),
  kept: z.array(z.string()).describe("The notes every ticket of the project is told."),
  proposed: z.array(z.string()).describe("What sessions proposed and nobody has kept or thrown away yet."),
  limit: z.int().describe("Characters in one note."),
  capacity: z.int().describe("Characters in the kept ones together."),
}).describe("What a project's sessions learned — see notes.py.")

export const ProjectPath = z.object({
  value: z.string().describe("The path the project holds itself; empty, the page's."),
}).describe("Where a project's repository is, by its own word — see project_settings.py.")

export const ProjectPlan = z.object({
  priority: z.int().nullable().describe("The lowest priority score planned first; none for no threshold."),
  subtypes: z.array(z.string()).describe("The sub-types always planned first, by key."),
  column: z.boolean().describe("Whether the board has the checkbox to tick."),
}).describe("When the project's tickets are ticked « Plan d'abord » by themselves — see planning.py.")

export const ProjectPrefix = z.object({
  value: z.string(),
  fixed: z.boolean().describe("True for « Sans projet », whose prefix is the same everywhere and is not chosen."),
}).describe("What the project's tickets are numbered under: `PON` for `PON-142`.")

export const ProjectPreview = z.object({
  command: z.string(),
  url: z.string(),
  pages: z.array(z.string()),
  chrome: z.boolean().describe("Whether a Chrome is installed here to take them."),
}).describe("What is started to photograph a project's pages — see preview.py; empty, nothing is.")

export const ProjectSelfReview = z.object({
  enabled: z.boolean().describe("What applies to it: its own word, or the file's."),
  own: z.boolean().describe("Whether the project says so itself, against `runner.self_review` saying for it."),
  global: z.boolean().describe("`runner.self_review`, whatever the project says."),
}).describe("Whether a project's branches are reviewed before their pull request — see review.py.")

export const ValidationField = z.object({
  kind: z.enum(["code", "publication", "writing", "external", "diagnostic"]),
  name: z.string().describe("The global setting's key, `runner.force_validated_code`."),
  label: z.string(),
  help: z.string(),
}).describe("One switch of the automatic validation, worded as the global card words it.")

export const Validation = z.object({
  own: z.boolean().describe("Whether the project has its own switches; false, the file's apply."),
  values: ByKind.describe("What applies to its tickets: its own switches, or the file's."),
  global: ByKind.describe("The file's, whatever the project says."),
  fields: z.array(ValidationField),
})

export const ProjectVault = z.object({
  entries: z.record(z.string(), z.string()).describe("The project's own: `VARIABLE` → the item it is read from."),
  provider: z.string().describe("Where an item is read from when it names no other provider."),
}).describe("The keys a project's sessions are given — see vault.py.")

export const ProjectSettings = z.object({
  id: z.string(),
  validation: Validation,
  ideas: ProjectIdeas,
  local_ci: ProjectLocalCi,
  self_review: ProjectSelfReview,
  setup: z.string().describe("The command run in each fresh worktree before its session; empty, the repository's `.ponos/setup.sh` if any."),
  preview: ProjectPreview,
  plan: ProjectPlan,
  browser: ProjectBrowser,
  diagnostic: ProjectDiagnostic,
  path: ProjectPath,
  vault: ProjectVault,
  guards: ProjectGuards,
  prefix: ProjectPrefix,
}).describe("What a project decides for itself — see project_settings.py.")

export const Projects = z.object({
  projects: z.array(Project),
  workspace_root: z.string(),
})
