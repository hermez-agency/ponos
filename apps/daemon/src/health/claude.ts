/** The Claude Code group: the binary, its version, who answers the sessions, the models — `health/claude.py`. */

import { INSTEAD_OF_FABLE, LEVELS, modelOf } from "@ponos/core"
import { type Config, modelGrid } from "@ponos/core/agent"

import { describeProvider, PROVIDER_NAMES, providerOf, providerProblem } from "../provider.ts"
import { run, which } from "../shell.ts"
import { check, type HealthCheck, type HealthDesk, installing, PROBE_TIMEOUT } from "./check.ts"

/**
 * A floor, not a measurement: a Claude Code older than this is reported before a ticket finds
 * out. Raise it the day a flag the runner passes needs a newer one.
 */
const MINIMUM = [2, 0, 0]
const INSTALL = "https://docs.claude.com/en/docs/claude-code/setup"
const CLAUDE_MODELS = new Set(["haiku", "sonnet", "opus", "fable"])
const CLI_DEFAULT = "the CLI's default model"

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
 * here: a key is said to be there or not, and whether Anthropic or OpenRouter accept it is the
 * first connection's question, asked while somebody is there to fix it.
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
    const out = check("claude.login", "error", title, "Claude Code is not signed in.", {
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

/** Which model a ticket runs on when it names none, and who finds the ideas. */
export function modelChecks({ openrouter, runner }: Pick<Config, "openrouter" | "runner">): HealthCheck[] {
  const routed = Boolean(openrouter.key && openrouter.route_sessions)
  const found: HealthCheck[] = []
  if (runner.auto_model) {
    const grid = modelGrid(runner)
    const levels = LEVELS.map((level) => `${level} ${modelOf(grid, level) || "—"}`).join(", ")
    found.push(check("claude.model", "ok", "Models", "An empty Model is chosen by the rules: {{levels}}.", { params: { levels } }))
    if (!runner.auto_model_escalate) {
      const said = "runner.auto_model_escalate = false: a failed run comes back on the same model."
      found.push(check("claude.model", "info", "Models", said))
    }
    if (routed && LEVELS.some((level) => CLAUDE_MODELS.has(modelOf(grid, level)))) {
      const said = "Sessions go through OpenRouter: name its slugs in runner.auto_model_*."
      found.push(check("claude.model", "warn", "Models", said))
    }
  } else {
    const params = { model: runner.model || CLI_DEFAULT }
    found.push(check("claude.model", "info", "Models", "runner.auto_model = false: an empty Model runs on {{model}}.", { params }))
  }
  const params = { model: runner.ideas_model || CLI_DEFAULT }
  const ideas = "Ideas are found by {{model}}, ten at a batch (runner.ideas_model)."
  found.push(check("claude.ideas", "ok", "Ideas model", ideas, { params }))
  if (routed && CLAUDE_MODELS.has(runner.ideas_model)) {
    const said = "Sessions go through OpenRouter: name its slug in runner.ideas_model."
    found.push(check("claude.ideas", "warn", "Ideas model", said))
  }
  // Fable is a choice of a person on a ticket, never a setting.
  const fable =
    "Claude Fable only runs when a ticket's Model is set to it by hand; everything else, {{instead}} at most."
  found.push(check("claude.fable", "info", "Claude Fable", fable, { params: { instead: INSTEAD_OF_FABLE } }))
  return found
}
