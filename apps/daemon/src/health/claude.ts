/** The Claude Code group: the binary, its version, who answers the sessions, the models — `health/claude.py`. */

import { INSTEAD_OF_FABLE, LEVELS, modelOf } from "@ponos/core"
import { type Config, modelGrid, spareProvider } from "@ponos/core/agent"
import { localMoment } from "@ponos/db"

import { checkOpenrouterKey, describeProvider, PROVIDER_NAMES, providerOf, providerProblem } from "../provider.ts"
import { run, which } from "../shell.ts"
import { check, fix, type HealthCheck, type HealthDesk, installing, PROBE_TIMEOUT } from "./check.ts"

/**
 * A floor, not a measurement: a Claude Code older than this is reported before a ticket finds
 * out. Raise it the day a flag the runner passes needs a newer one.
 */
const MINIMUM = [2, 0, 0]
const INSTALL = "https://docs.claude.com/en/docs/claude-code/setup"
const CLI_DEFAULT = "the CLI's default model"

/**
 * Said and offered when the CLI is signed out and a key could answer in its place. Never done
 * unasked: it changes who is billed.
 */
const SPARE_SAID =
  "Claude Code is not signed in: no ticket starts. The {{name}} key saved here can answer instead."
export const SPARE_NAMES = { openrouter: "OpenRouter", api_key: "Anthropic" } as const
const SPARE_LABELS = { openrouter: "Use OpenRouter", api_key: "Use the Anthropic key" } as const
const SPARE_CONFIRM =
  "The sessions run on {{name}} from now on, billed there as they are used rather than on your Claude subscription. You can change it back in Settings › Models and costs."

const OPENROUTER_KEYS = "https://openrouter.ai/settings/keys"
/** How long before an OpenRouter key ends the health page starts to say it, in seconds. */
const KEY_ENDING = 7 * 24 * 3600

type Asked = Pick<HealthDesk, "config" | "login" | "usage">

export async function claudeChecks(desk: Asked): Promise<HealthCheck[]> {
  const binary = which("claude")
  const installed = binary
    ? await installedVersion(binary)
    : check("claude.installed", "error", "Claude Code", "Claude Code is not installed on this machine.", {
        cause: "`claude` is not on the PATH of the runner.",
        url: INSTALL,
        ...installing("claude", "Install Claude Code, then check that `claude --version` answers."),
      })
  return [installed, ...(await providerChecks(desk, binary !== ""))]
}

async function installedVersion(path: string): Promise<HealthCheck> {
  const title = "Claude Code version"
  const { out } = await run([path, "--version"], { timeout: PROBE_TIMEOUT })
  const [version] = /\d+(?:\.\d+){1,2}/.exec(out) ?? []
  if (!version) return check("claude.version", "warn", title, "The version of Claude Code could not be read.", { evidence: out })
  const numbers = version.split(".").map(Number)
  const behind = MINIMUM.map((least, at) => (numbers[at] ?? 0) - least).find((difference) => difference !== 0) ?? 0
  if (behind >= 0) {
    return check("claude.version", "ok", title, "Claude Code {{version}} is installed at {{path}}.", { params: { version, path } })
  }
  return check("claude.version", "error", title, "Claude Code {{version}} is older than {{needed}}.", {
    params: { version, needed: MINIMUM.join(".") },
    cause: "The runner passes flags that older versions do not know.",
    steps: ["Update Claude Code: run `claude update`."],
    url: INSTALL,
  })
}

/**
 * Which account the sessions run on, and whether it would answer. No key leaves this machine
 * here: a key is said to be there or not. OpenRouter is asked about its own in `openrouterChecks`;
 * whether Anthropic accepts one is the first connection's question, asked while somebody is there.
 */
export async function providerChecks({ config, login, usage }: Asked, installed: boolean): Promise<HealthCheck[]> {
  const answering = providerOf(config)
  const [name, detail] = describeProvider(config)
  const stated = config.claude.provider
  const origin = stated ? `claude.provider = "${stated}"` : "claude.provider not set"
  const chosen = check("claude.provider", "ok", "Claude provider", "{{name}}: {{detail}} ({{origin}}).", {
    params: { name, detail, origin },
  })
  const title = "Claude connection"
  const reason = providerProblem(config)
  if (reason) {
    const wrong = check("claude.login", "error", title, "Sessions have no way to answer: {{reason}}.", {
      params: { reason },
      cause: "The provider the settings name is missing its key.",
      steps: ["Choose a provider and give its key in Settings › Claude."],
    })
    return [chosen, wrong]
  }
  if (answering !== "cli") {
    const said =
      "Sessions are answered by {{name}}: no Claude in Chrome, nothing to wait for, billed as it is used."
    return [chosen, check("claude.login", "ok", title, said, { params: { name: PROVIDER_NAMES[answering] } })]
  }
  if (!installed) return [chosen]
  const { ok, said } = await login()
  if (!ok) {
    const spare = spareProvider(config)
    const out = check("claude.login", "error", title, spare ? SPARE_SAID : "Claude Code is not signed in.", {
      ...(spare && {
        params: { name: SPARE_NAMES[spare] },
        fix: fix("use_provider", SPARE_LABELS[spare], SPARE_CONFIRM, [], spare),
      }),
      cause: "No account was connected to the CLI on this machine.",
      steps: ["In a terminal on this machine, run `claude auth login` and follow the link."],
      evidence: said,
    })
    return [chosen, out]
  }
  const signedIn = check("claude.login", "ok", title, "Signed in: {{who}}.", { params: { who: said } })
  return [chosen, signedIn, ...(config.runner.wait_for_credits ? [await usageCheck(usage)] : [])]
}

const two = (value: number) => String(value).padStart(2, "0")

/** A reading's date and hour, as a clock reads it: `19/11 15:44`. */
function clockOf(seconds: number): string {
  const at = new Date(seconds * 1000)
  return `${two(at.getDate())}/${two(at.getMonth() + 1)} ${two(at.getHours())}:${two(at.getMinutes())}`
}

/** Whether the subscription's usage can be read, which the reserve depends on. */
async function usageCheck(usage: Asked["usage"]): Promise<HealthCheck> {
  const reading = await usage.read()
  if (reading) {
    const spent = reading.windows
      .map(({ name, percent }) => `${name === "five_hour" ? "session" : "week"} ${percent.toFixed(0)}%`)
      .join(", ")
    const params = { spent, when: clockOf(reading.readAt) }
    return check("claude.usage", "ok", "Subscription usage", "{{spent}} — read {{when}}.", { params })
  }
  const seen = usage.lastRead()
  return check(
    "claude.usage",
    "warn",
    "Subscription usage",
    "Usage unknown — last read {{when}}: the reserve cannot hold.",
    {
      params: { when: seen ? clockOf(seen) : "never" },
      cause: "The usage endpoint did not answer, or the CLI's sign-in is missing or expired.",
      steps: ["Run a session of Claude Code once so that it refreshes its sign-in."],
    },
  )
}

/**
 * When the OpenRouter key ends and what is left on it, asked of OpenRouter. An error only when
 * the sessions run there: a key that is merely available to them stops no ticket.
 */
export async function openrouterChecks({ config, http }: Pick<HealthDesk, "config" | "http">): Promise<HealthCheck[]> {
  const { base_url, key } = config.openrouter
  if (!key) return []
  const bad = providerOf(config) === "openrouter" ? "error" : "warn"
  const title = "OpenRouter key"
  const renew = "Create a key on OpenRouter, then put it in Settings › Models and costs › OpenRouter key."
  const { endsAt, left, ok, said } = await checkOpenrouterKey(http, key, base_url)
  if (said === "OpenRouter refused this key") {
    const details = { cause: "The key has ended, or was deleted.", steps: [renew], url: OPENROUTER_KEYS }
    return [check("claude.openrouter", bad, title, "OpenRouter refuses this key.", details)]
  }
  if (!ok) return [check("claude.openrouter", "warn", title, "OpenRouter could not say how this key stands.", { evidence: said })]
  const remains = endsAt - Date.now() / 1000
  const ending = endsAt > 0 && remains < KEY_ENDING
  const spent = left !== null && left <= 0
  const steps = [...(spent ? ["Raise the limit of this key on OpenRouter."] : []), ...(ending ? [renew] : [])]
  const params = {
    ...(endsAt && { end: localMoment(new Date(endsAt * 1000)).slice(0, 10) }),
    ...(left !== null && { left: `$${Math.max(left, 0).toFixed(2)}` }),
  }
  const state = spent || (ending && remains <= 0) ? bad : ending ? "warn" : "ok"
  return [check("claude.openrouter", state, title, standing(endsAt > 0, left !== null), { params, steps, url: steps.length > 0 ? OPENROUTER_KEYS : "" })]
}

function standing(ends: boolean, limited: boolean): string {
  if (ends) return limited ? "Ends on {{end}}, {{left}} left to spend." : "Ends on {{end}}, with no spending limit."
  return limited ? "No end date, {{left}} left to spend." : "No end date and no spending limit."
}

/** Which model a ticket runs on when it names none, and who finds the ideas. */
export function modelChecks({ runner }: Pick<Config, "runner">): HealthCheck[] {
  const found: HealthCheck[] = []
  if (runner.auto_model) {
    const grid = modelGrid(runner)
    const levels = LEVELS.map((level) => `${level} ${modelOf(grid, level) || "—"}`).join(", ")
    found.push(check("claude.model", "ok", "Models", "An empty Model is chosen by the rules: {{levels}}.", { params: { levels } }))
    if (!runner.auto_model_escalate) {
      const said = "runner.auto_model_escalate = false: a failed run comes back on the same model."
      found.push(check("claude.model", "info", "Models", said))
    }
  } else {
    const params = { model: runner.model || CLI_DEFAULT }
    found.push(check("claude.model", "info", "Models", "runner.auto_model = false: an empty Model runs on {{model}}.", { params }))
  }
  const params = { model: runner.ideas_model || CLI_DEFAULT }
  const ideas = "Ideas are found by {{model}}, ten at a batch (runner.ideas_model)."
  found.push(check("claude.ideas", "ok", "Ideas model", ideas, { params }))
  // Fable is a choice of a person on a ticket, never a setting.
  const fable =
    "Claude Fable only runs when a ticket's Model is set to it by hand; everything else, {{instead}} at most."
  found.push(check("claude.fable", "info", "Claude Fable", fable, { params: { instead: INSTEAD_OF_FABLE } }))
  return found
}
