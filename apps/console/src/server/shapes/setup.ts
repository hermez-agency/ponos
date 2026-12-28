import { z } from "zod"

import { Named } from "./conversation.ts"

export const ChannelCheck = z.object({
  name: z.string(),
  ok: z.boolean(),
  said: z.string(),
})

export const ChannelsProvisioned = z.object({
  steps: z.array(z.tuple([z.string(), z.string()])).describe("Each a kind — `created`, `kept` — and the sentence that says it."),
  problem: z.string(),
  channels: z.array(ChannelCheck),
})

export const Claimed = z.object({
  steps: z.array(z.tuple([z.string(), z.string()])).describe("Each a kind — `created`, `kept` — and the sentence that says it."),
  problem: z.string(),
  email: z.string(),
}).describe("The first connection made: the browser that made it is signed in as `email`.")

export const ClaudeLogin = z.object({
  ok: z.boolean(),
  said: z.string(),
  command: z.string().describe("What to run in a terminal to sign it in."),
  installed: z.boolean().describe("Is `claude` on the PATH at all — else `install` comes before `command`."),
  install: z.string().describe("What to run in a terminal to install it."),
})

export const Demo = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  status: z.string(),
  progress: z.string(),
  running: z.boolean(),
  code: z.int().nullable().describe("The run's exit code, null while it runs or when it was not started here."),
  said: z.string(),
  cause: z.string().describe("The known reason the session cannot start, in English; empty when none is known."),
  command: z.string().describe("What mends `cause`, as it is typed in a terminal; empty when nothing does."),
}).describe("Where the demonstration ticket stands, and — once its run ended badly — why.")

export const Doctor = z.object({
  code: z.int(),
  text: z.string(),
}).describe("`ponos doctor`, as the terminal prints it.")

export const Need = z.object({
  name: z.string(),
  ok: z.boolean(),
  required: z.boolean(),
  said: z.string(),
  fix: z.string(),
}).describe("One thing the machine needs, and the command that installs it when it is missing.")

export const Repository = z.object({
  name: z.string(),
  path: z.string(),
  remote: z.string(),
})

export const ProjectChoices = z.object({
  root: z.string(),
  said: z.string(),
  repositories: z.array(Repository),
  projects: z.array(Named),
}).describe("The repositories this machine already has, and the projects already on the board.")

export const ProviderChecked = z.object({
  ok: z.boolean(),
  said: z.string(),
  command: z.string().optional().describe("For the CLI only: what to run in a terminal to sign it in."),
  installed: z.boolean().optional().describe("For the CLI only: is `claude` on the PATH at all."),
  install: z.string().optional().describe("For the CLI only: what to run in a terminal to install it."),
  kept: z.string().optional().describe("For the CLI only: the provider left in use while nobody is signed in, empty for none."),
})

export const SetupBoard = z.object({
  state: z.enum(["ok", "missing", "error"]),
  tickets: z.int().nullable().describe("Null when the board could not be counted."),
  said: z.string(),
})

export const SetupChannels = z.object({
  state: z.enum(["ok", "missing", "error"]),
  active: z.array(z.string()),
})

export const SetupContext = z.object({
  written: z.boolean(),
}).describe("The standing context, which nobody has to write: said, never held against anybody.")

export const SetupEnvironment = z.object({
  state: z.enum(["ok", "missing", "error"]),
  container: z.boolean(),
  version: z.string(),
})

export const SetupGithub = z.object({
  state: z.enum(["ok", "missing", "error"]),
  account: z.string(),
  via: z.enum(["token", "app", "GH_TOKEN", "gh"]),
  said: z.string(),
  command: z.string(),
  create_url: z.string().describe("Where GitHub makes a personal access token."),
}).describe("Which GitHub account a pull request would be opened as — or why none.")

export const SetupMachine = z.object({
  state: z.enum(["ok", "missing", "error"]),
  needs: z.array(Need),
}).describe("git, Claude Code and its sign-in, the disk — what `doctor` checks under Tools.")

export const SetupModel = z.object({
  state: z.enum(["ok", "missing", "error"]),
  model: z.string(),
  auto: z.boolean(),
  said: z.string(),
})

export const SetupProjects = z.object({
  state: z.enum(["ok", "missing", "error"]),
  root: z.string(),
  repositories: z.int(),
  known: z.int().nullable().describe("How many projects are on the board, null when they could not be read."),
})

export const SetupProvider = z.object({
  state: z.enum(["ok", "missing", "error"]),
  provider: z.enum(["cli", "api_key", "openrouter"]).describe("The provider in use: the one the file names, else the one it behaved as."),
  stated: z.string().describe("The one the file names, empty for none."),
  account: z.string(),
  key: z.string().describe("The key, masked: its first and last letters."),
  route_sessions: z.boolean(),
  said: z.string(),
})

export const SetupState = z.object({
  claimed: z.boolean().describe("Somebody already said how this console is opened: the account step is done."),
  signed_in: z.boolean(),
  code: z.boolean().describe("The first connection comes from outside this machine and has to give the code."),
  code_drawn: z.boolean().describe("The console drew a code when it started — without one, outside is refused."),
  container: z.boolean(),
  version: z.string(),
}).describe("What the first connection's page needs before it draws a step.")

export const SetupSummary = z.object({
  machine: SetupMachine,
  provider: SetupProvider,
  model: SetupModel,
  board: SetupBoard,
  github: SetupGithub,
  projects: SetupProjects,
  context: SetupContext,
  channels: SetupChannels,
  environment: SetupEnvironment,
}).describe("What the installation amounts to: one entry per thing that has to work.")
