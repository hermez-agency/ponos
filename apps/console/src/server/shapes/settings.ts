import { z } from "zod"

export const BrowserProfile = z.object({
  slug: z.string().describe("The file it is kept under."),
  project: z.string().describe("The project it belongs to, \"\" when no known project has that name any more."),
  sites: z.array(z.string()),
  updated: z.string(),
}).describe("One project's profile in Ponos's browser.")

export const BrowserLive = z.object({
  id: z.string(),
  project: z.string(),
  ticket: z.string(),
  url: z.string(),
  title: z.string(),
  at: z.string(),
  person: z.boolean().describe("Opened from the console, for somebody to drive."),
  waiting: z.string().describe("What it stopped on — a second factor, a CAPTCHA — \"\" otherwise."),
}).describe("A browser running now: a session's, or one opened for a person.")

export const Browser = z.object({
  missing: z.string().describe("Why it cannot start here, \"\" when it can."),
  install: z.array(z.string()).describe("The commands that install it into Ponos's Python."),
  profiles: z.array(BrowserProfile),
  live: z.array(BrowserLive),
}).describe("Ponos's browser: whether it is installed, its profiles, and the browsers running.")

export const BrowserOpened = z.object({
  id: z.string(),
})

export const BudgetProposal = z.object({
  daily_usd: z.number(),
  days: z.int().describe("The ordinary days counted."),
  discarded: z.int().describe("The days set aside, above `fence`."),
  highest: z.number().describe("The highest ordinary day."),
  fence: z.number(),
})

export const Sizes = z.object({
  worktrees: z.int(),
  logs: z.int(),
  scratch: z.int(),
})

export const Worktree = z.object({
  name: z.string(),
  size: z.int(),
})

export const Cleaned = z.object({
  sizes: Sizes,
  worktrees: z.array(Worktree),
  free_mb: z.number().nullable(),
  disk_mb: z.number().nullable(),
  min_free_disk_mb: z.number(),
  short: z.boolean(),
  stale_worktree_days: z.int(),
  total: z.int(),
  measured_at: z.string(),
  tidied_at: z.string(),
  retention_days: z.int(),
  logs_max_mb: z.int(),
  clean_done_worktrees: z.boolean(),
  removed: z.int(),
  logs: z.int(),
  freed: z.int(),
}).describe("What a tidy asked from the console removed, and the room left after it.")

export const Disk = z.object({
  sizes: Sizes,
  worktrees: z.array(Worktree),
  free_mb: z.number().nullable(),
  disk_mb: z.number().nullable(),
  min_free_disk_mb: z.number(),
  short: z.boolean(),
  stale_worktree_days: z.int(),
  total: z.int(),
  measured_at: z.string(),
  tidied_at: z.string(),
  retention_days: z.int(),
  logs_max_mb: z.int(),
  clean_done_worktrees: z.boolean(),
}).describe("The room the runner takes on this machine — see cleanup.py.")

export const Docker = z.object({
  available: z.boolean(),
  installed: z.boolean(),
}).describe("Whether Docker is installed on the runner's machine, and whether its daemon answers.")

export const Entry = z.object({
  name: z.string(),
  folder: z.boolean(),
})

export const Folder = z.object({
  folder: z.string(),
  parent: z.string().describe("Empty at the root."),
  entries: z.array(Entry),
  more: z.int().describe("How many more there were than the list holds."),
}).describe("A folder of the runner's machine, for a path field to pick from.")

export const Limits = z.object({
  daily_usd: z.number().describe("0 is no limit."),
  per_ticket_usd: z.number(),
  proposal: BudgetProposal.nullable().describe("What the last 30 days propose for `daily_usd` — None without enough of them."),
})

export const McpClient = z.object({
  id: z.string(),
  name: z.string(),
  scope: z.string(),
})

export const McpOverview = z.object({
  local: z.string(),
  public: z.string().describe("Empty while `web.url` is not set."),
  clients: z.array(McpClient),
}).describe("The addresses the console's MCP server is reached at, and who holds a key — never a key.")

export const OwnValidation = z.object({
  id: z.string(),
  name: z.string(),
})

export const Pair = z.object({
  name: z.string(),
  value: z.string(),
}).describe("One row of a `name = value` table: a project and its path, an owner and its GitHub account. Which table it belongs to is the section's `pairs`.")

export const Saved = z.object({
  saved: z.array(z.string()),
  after: z.array(z.string()),
})

export const SettingField = z.object({
  name: z.string(),
  kind: z.enum(["text", "path", "int", "bool", "choice", "events", "lines", "secret"]),
  label: z.string(),
  help: z.string(),
  choices: z.array(z.string()),
  options: z.record(z.string(), z.string()).optional().describe("A choice's value and the words it is shown in — the file keeps the value."),
  advanced: z.boolean().optional().describe("Folded under \"advanced settings\" until somebody asks for them."),
  fallback: z.unknown(),
  after: z.string(),
  stated: z.boolean(),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).nullable(),
  preview: z.string().optional(),
  variable: z.string().optional().describe("A secret's name, in Ponos's vault or the environment — never config.toml."),
  unit: z.string().optional().describe("What a number counts — \"seconds\", \"days\" — drawn beside its box."),
  placeholder: z.string().optional().describe("What an empty box says when there is no default to show."),
  environment: z.string().optional().describe("The variable the runner reads this from instead of the file, when it is set."),
  grid: z.enum(["", "level", "type", "subtype"]).optional().describe("A cell of the model table: the model of a `level`, where a `type` starts, or how a `subtype` moves it."),
  short: z.string().optional().describe("The word heading its row or its column in that table."),
  unavailable: z.string().optional().describe("Why it cannot be turned on on this machine — Docker missing — or empty when it can."),
})

export const SettingFold = z.object({
  key: z.string(),
  title: z.string(),
  blurb: z.string(),
}).describe("A folded block at the end of a page — the board's names, for one.")

export const SettingGroup = z.object({
  key: z.string(),
  title: z.string(),
  blurb: z.string(),
}).describe("One of the six pages of the settings.")

export const SettingSection = z.object({
  key: z.string(),
  title: z.string(),
  blurb: z.string(),
  pairs: z.string(),
  group: z.string().describe("The page this card is on."),
  fold: z.string().describe("The folded block it sits in, if any."),
  layout: z.string().describe("`grid` for the model table; empty for a column of fields."),
  fields: z.array(SettingField),
})

export const UsageWindow = z.object({
  name: z.enum(["five_hour", "seven_day"]),
  percent: z.number(),
  resets_at: z.number().describe("When it rolls over, in seconds since the epoch — 0 when it is not said."),
})

export const Usage = z.object({
  windows: z.array(UsageWindow),
  read_at: z.number().describe("When it was read, in seconds since the epoch."),
  last_read: z.number().describe("When it was last read at all — 0 if never; what to say when `windows` is empty."),
}).describe("What the subscription said last, beside the line that stops the runner.")

export const Settings = z.object({
  path: z.string(),
  usable: z.boolean(),
  problem: z.string(),
  groups: z.array(SettingGroup),
  folds: z.array(SettingFold),
  sections: z.array(SettingSection),
  github: z.array(Pair),
  docker: Docker.optional().describe("Whether Docker answers here, which the local CI needs."),
  own_validation: z.array(OwnValidation).optional().describe("The projects that decide their automatic validation for themselves."),
  budget: Limits.optional().describe("The spending limits, and the one proposed."),
  usage: Usage.optional().describe("The subscription's two windows, as last read — empty `windows` when nobody knows."),
})

export const Trigger = z.object({
  id: z.string(),
  name: z.string(),
  preset: z.string(),
  project: z.string(),
  project_name: z.string(),
  kind: z.string(),
  subtype: z.string(),
  priority: z.int(),
  status: z.string(),
  title: z.string(),
  brief: z.string(),
  per_hour: z.int(),
  created_at: z.string(),
  revoked: z.boolean(),
  last_at: z.string(),
  count: z.int(),
}).describe("Un déclencheur entrant, sans sa clé : elle n'est dite qu'à sa création.")

export const TriggerCreated = z.object({
  hook: Trigger,
  key: z.string().describe("L'unique fois où la clé est dite."),
})

export const TriggerPreset = z.object({
  key: z.string(),
  name: z.string(),
  title: z.string(),
  brief: z.string(),
  kind: z.string(),
  subtype: z.string(),
})

export const TriggerProject = z.object({
  id: z.string(),
  name: z.string(),
})

export const TriggerRevoked = z.object({
  id: z.string(),
})

export const Triggers = z.object({
  hooks: z.array(Trigger),
  presets: z.array(TriggerPreset),
  projects: z.array(TriggerProject),
  per_hour: z.int(),
}).describe("Les déclencheurs, les préréglages que le formulaire propose, et les projets.")

export const VaultEntry = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["token", "login", "note"]),
  variables: z.array(z.string()).describe("Les variables qu'une session reçoit : le nom, ou `<NOM>_USER` et `<NOM>_PASSWORD`."),
  projects: z.array(z.string()),
  description: z.string(),
  expires: z.string(),
  created: z.string(),
  updated: z.string(),
  print: z.string().describe("La fin de la valeur, quatre caractères au plus — rien sous douze."),
  url: z.string().describe("L'adresse du site de l'entrée (http ou https) : où un login se connecte — le navigateur de Ponos ne le tape nulle part ailleurs —, où une clé se gère ou se renouvelle."),
  url_variable: z.string().describe("La variable où une session reçoit cette adresse, `<NOM>_URL` — vide sans adresse."),
  last_used: z.string(),
  last_ticket: z.string(),
  last_project: z.string(),
}).describe("Une entrée du coffre de Ponos, sans sa valeur : aucune route ne la renvoie.")

export const VaultKey = z.object({
  source: z.enum(["", "keyring", "env", "file"]),
  where: z.string(),
}).describe("Où la clé maîtresse est gardée — jamais la clé.")

export const Vault = z.object({
  entries: z.array(VaultEntry),
  key: VaultKey,
  projects: z.array(z.string()),
  reserved: z.array(z.string()).describe("Les variables qui sont à Ponos (et tout `PONOS_*`) : jamais le nom d'une entrée, que la page refuse pendant la frappe."),
  proven: z.boolean().describe("Le coffre est déverrouillé pour ce navigateur : une écriture n'a pas à redemander le mot de passe."),
  relocks_after: z.int().describe("Les secondes sans action après lesquelles il se reverrouille."),
}).describe("Le coffre : ses entrées, où est sa clé, et les projets qu'une entrée peut viser.")

export const VaultMoment = z.object({
  action: z.enum(["created", "replaced", "projects", "described", "url", "revoked", "read", "rotated", "login", "login-failed", "login-second-factor", "login-refused"]),
  by: z.string(),
  ticket: z.string(),
  project: z.string(),
  detail: z.string().describe("Ce que l'adresse est devenue, pour `url` — vide si elle a été retirée."),
  at: z.string(),
})

export const VaultHistory = z.object({
  entries: z.array(VaultMoment),
})

export const VaultLock = z.object({
  proven: z.boolean(),
  relocks_after: z.int(),
}).describe("Le coffre de ce navigateur, déverrouillé ou non, après `/api/vault/unlock` ou `/lock`.")
