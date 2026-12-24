/* The first connection's decisions, without a DOM.
 *
 * Which steps there are, which one an address opens on, what the account step
 * refuses before it asks the server, and what the summary says line by line.
 * Imports only `numbers.ts`, which imports nothing, and the schema's shapes
 * (`types.ts`), which `node --test` strips: it reads it as it stands (see
 * setup.test.ts).
 *
 * The sentences here are English, and they are the keys: the page hands each
 * to `t()` with its parameters, and `french.ts` holds the other language.
 */

import { count, type Counted } from "./numbers.ts"
import { explain, explainNeed, type Explained } from "./said.ts"
import type { Demo, Provider, SetupHealth, SetupState, Summary } from "./types.ts"

/** The steps, in the order somebody would say them — and the first ticket
 * last, since it is the proof that every step before it holds. The context
 * comes before it, so that the first ticket is already told it. */
export const STEPS = [
  "language",
  "access",
  "provider",
  "github",
  "project",
  "context",
  "channels",
  "demo",
  "summary",
] as const
export type StepKey = (typeof STEPS)[number]

/** What each step says of itself: whether it can be left out, and what for.
 * A step not named here asks for nothing that could be missing. */
export const NEEDS: Partial<Record<StepKey, string>> = {
  access: "Required",
  provider: "Required for tickets to run",
  github: "Optional — needed for pull requests",
  project: "Optional — needed for code tickets",
  context: "Optional",
  channels: "Optional",
  demo: "Optional",
}

/** Is it a step nobody has to go through? */
export const optional = (step: StepKey): boolean => Boolean(NEEDS[step]?.startsWith("Optional"))

/** A line's state, or a step's: the server's three, and what is not there
 * without anything being wrong — a context nobody wrote. */
export type StepHealth = SetupHealth | "optional"

/** The columns a ticket's run can end in, and what the page makes of each. */
export function demoOutcome(demo: Pick<Demo, "column" | "running" | "code">): "waiting" | "done" | "stuck" | "failed" {
  if (["review", "validated", "done"].includes(demo.column)) return "done"
  if (demo.column === "blocked") return "stuck"
  if (demo.code !== null && demo.code !== 0) return "failed"
  return "waiting"
}

/** One line of the summary: an English sentence and its parameters, a state, and where it is changed. */
export interface Row {
  key: string
  label: string
  value: string
  params: Record<string, string>
  state: StepHealth
  /** What went wrong, as the server said it — untranslated. */
  said: string
  /** The same, recognised so that the page can say it in its own language. */
  notes: Explained[]
  /** The step of the first connection that changes it. */
  step: StepKey
  /** The section of the settings that changes it. */
  section: string
  /** The parameter drawn as a link, where it leads, and the ID it stands for. */
  link?: { param: string; url: string; title: string }
}

/** The steps this console still has: the account is gone once it is claimed. */
export function stepsFor(state: Pick<SetupState, "claimed">): StepKey[] {
  return STEPS.filter((step) => step !== "access" || !state.claimed)
}

/** The step an address asks for, if this console has it — else the first,
 * or the summary on an installation that has nothing left to do.
 *
 * The first is the language, the one step that needs nobody signed in: chosen
 * in this browser at once, and written with the account, or straight away
 * once there is one. */
export function stepFrom(
  state: Pick<SetupState, "claimed">,
  asked: string | null,
  summary: Summary | null = null
): StepKey {
  const steps = stepsFor(state)
  const found = steps.find((step) => step === asked)
  if (found) return found
  return summary && rows(summary).every((row) => row.state === "ok" || row.state === "optional") ? "summary" : steps[0]
}

/** The lines of the summary each step answers for: the first ticket needs all
 * but the channels and the environment, the summary is every line. */
const STEP_ROWS: Partial<Record<StepKey, string[]>> = {
  provider: ["provider"],
  github: ["github"],
  project: ["projects"],
  context: ["context"],
  channels: ["channels"],
  demo: ["machine", "provider", "model", "board", "github", "projects"],
}

const SEVERITY: StepHealth[] = ["optional", "ok", "missing", "error"]

/** Where each step stands, by the worst of its lines — the language is always
 * chosen, and the account is no step any more once there is a summary. A
 * project and a first ticket are more than their lines: a folder that exists
 * is not a project, and a machine that could play a ticket has not played it.
 * The summary is where it says Ponos is ready: what is optional does not mark it. */
export function stepStates(summary: Summary): Partial<Record<StepKey, StepHealth>> {
  const lines = rows(summary)
  const worst = (keys: string[]): StepHealth =>
    lines
      .filter((line) => keys.includes(line.key))
      .reduce<StepHealth>((held, line) => (SEVERITY.indexOf(line.state) > SEVERITY.indexOf(held) ? line.state : held), "optional")
  const states: Partial<Record<StepKey, StepHealth>> = { language: "ok", summary: ready(summary) ? "ok" : worst(lines.map((line) => line.key)) }
  for (const [step, keys] of Object.entries(STEP_ROWS)) states[step as StepKey] = worst(keys)
  if (states.project === "ok" && summary.projects.known === 0) states.project = "optional"
  if (states.demo === "ok" && !summary.board.tickets) states.demo = "optional"
  return states
}

/** Can a ticket run on this installation: the machine, who answers, the board. */
export function ready(summary: Summary): boolean {
  return rows(summary)
    .filter((row) => ["machine", "provider", "model", "board"].includes(row.key))
    .every((row) => row.state === "ok")
}

/** The step after this one, or this one when it is the last. */
export function nextStep(state: Pick<SetupState, "claimed">, step: StepKey): StepKey {
  const steps = stepsFor(state)
  return steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)]
}

/** The step before this one, or none when it is the first. */
export function previousStep(state: Pick<SetupState, "claimed">, step: StepKey): StepKey | null {
  const steps = stepsFor(state)
  return steps[steps.indexOf(step) - 1] ?? null
}

export const SHORTEST_PASSWORD = 8

/** What the account step refuses before asking — the server refuses the same. */
export function accessProblem(
  typed: { code: string; email: string; password: string; confirm: string },
  needsCode: boolean
): string {
  if (needsCode && typed.code.replace(/[^0-9a-z]/gi, "").length !== 8)
    return "The installation code is eight letters, printed in the console's logs."
  if (!typed.email.includes("@")) return "An email address is what the console will ask you for."
  if (typed.password.length < SHORTEST_PASSWORD) return "A password of 8 characters at the least."
  if (typed.password !== typed.confirm) return "The two passwords are not the same."
  return ""
}

const PROVIDER_NAMES: Record<Provider, string> = {
  cli: "Claude Code CLI (subscription)",
  api_key: "Anthropic API key",
  openrouter: "OpenRouter",
}

/** A row's sentence about a count, with the other things it names. */
function withCount(said: Counted, params: Record<string, string>): Pick<Row, "value" | "params"> {
  return { value: said.key, params: { ...params, ...said.params } }
}

/** What a line says of itself, if anything. */
function noted(said: string): Explained[] {
  return said ? [explain(said)] : []
}

/** The summary, one line per thing that has to work. */
export function rows(summary: Summary): Row[] {
  const { provider, model, board, github, projects, context, channels, environment, machine } = summary
  const name = PROVIDER_NAMES[provider.provider] ?? provider.provider
  const providerValue: Pick<Row, "value" | "params"> =
    provider.provider === "cli"
      ? provider.account
        ? { value: "{{name}} — signed in as {{account}}", params: { name, account: provider.account } }
        : { value: "{{name}} — not signed in", params: { name } }
      : provider.provider === "openrouter"
        ? {
            value: provider.route_sessions
              ? "{{name}} — {{key}}, sessions on OpenRouter"
              : "{{name}} — {{key}}, sessions still on the CLI",
            params: { name, key: provider.key || "—" },
          }
        : { value: "{{name}} — {{key}}", params: { name, key: provider.key || "—" } }

  const boardValue: Pick<Row, "value" | "params"> =
    board.tickets === null
      ? { value: "Board kept by Ponos", params: {} }
      : withCount(count(board.tickets, "Board kept by Ponos — {{count}} ticket", "Board kept by Ponos — {{count}} tickets"), {})

  const lacking = machine.needs.filter((need) => !need.ok)
  return [
    {
      key: "machine",
      label: "This machine",
      value: lacking.length ? "Missing: {{names}}" : "git, Claude Code and room on the disk",
      params: { names: lacking.map((need) => need.name).join(", ") },
      state: machine.state,
      said: lacking.map((need) => (need.fix ? `${need.said} — ${need.fix}` : need.said)).join(" · "),
      notes: lacking.flatMap(explainNeed),
      step: "summary",
      section: "update",
    },
    {
      key: "provider",
      label: "Claude provider",
      ...providerValue,
      state: provider.state,
      said: provider.said,
      notes: noted(provider.said),
      step: "provider",
      section: "claude",
    },
    {
      key: "model",
      label: "Default model",
      value: model.auto
        ? model.model
          ? "{{model}} by default, chosen per ticket by the rules"
          : "Chosen per ticket by the rules"
        : model.model
          ? "{{model}} for every ticket"
          : "The CLI's default model for every ticket",
      params: { model: model.model },
      state: model.state,
      said: model.said,
      notes: noted(model.said),
      step: "summary",
      section: "models",
    },
    {
      key: "board",
      label: "Board",
      ...boardValue,
      state: board.state,
      said: board.said,
      notes: noted(board.said),
      step: "demo",
      section: "update",
    },
    {
      key: "github",
      label: "GitHub account",
      value: github.account
        ? github.via === "GH_TOKEN"
          ? "{{account}} (GH_TOKEN)"
          : github.via === "token"
          ? "{{account}} (token)"
          : "{{account}}"
        : "Not signed in",
      params: { account: github.account },
      state: github.state,
      said: github.said,
      notes: noted(github.said),
      step: "github",
      section: "github",
    },
    {
      key: "projects",
      label: "Projects",
      ...withCount(
        count(
          projects.repositories,
          "{{root}} — {{count}} repository found",
          "{{root}} — {{count}} repositories found"
        ),
        { root: projects.root }
      ),
      state: projects.state,
      said: "",
      notes: [],
      step: "summary",
      section: "projects",
    },
    {
      key: "context",
      label: "Your context",
      value: context.written ? "Written — read before every ticket" : "Empty — it can be written at any time",
      params: {},
      state: context.written ? "ok" : "optional",
      said: "",
      notes: [],
      step: "context",
      section: "context",
    },
    {
      key: "channels",
      label: "Channels",
      value: channels.active.length ? "{{names}}" : "None — nothing reaches your phone",
      params: { names: channels.active.map((one) => one[0].toUpperCase() + one.slice(1)).join(", ") },
      state: channels.state,
      said: "",
      notes: [],
      step: "channels",
      section: "notify",
    },
    {
      key: "environment",
      label: "Environment",
      value: environment.container ? "Container — Ponos {{version}}" : "Machine — Ponos {{version}}",
      params: { version: environment.version },
      state: environment.state,
      said: "",
      notes: [],
      step: "summary",
      section: "update",
    },
  ]
}
