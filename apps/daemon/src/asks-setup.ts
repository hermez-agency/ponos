/**
 * What the first connection asks of the daemon: whether Claude and GitHub answer, the
 * repositories this machine already has, and what it lacks — the half of `web/setup.py` that
 * looks at the machine rather than at the board.
 *
 * Each step saves, then asks: the configuration is read again first, or the check would be of
 * what the step before had written.
 */

import { mkdirSync, statSync } from "node:fs"
import { basename } from "node:path"

import { Invalid, trim } from "@ponos/core"
import { ChannelError, type Config, type Http, modelGrid, PROVIDERS } from "@ponos/core/agent"

import { openChannels } from "./channels/open.ts"
import type { Ask } from "./control.ts"
import { remoteUrl } from "./git/repository.ts"
import { CREATE_URL, GitHubTokenError } from "./github/token.ts"
import { CLAUDE_INSTALL, prerequisites } from "./prerequisites.ts"
import { repositoriesUnder } from "./projects.ts"
import {
  checkAnthropicKey,
  checkLogin,
  checkOpenrouterKey,
  LOGIN,
  maskedKey,
  type Provider,
  providerOf,
  providerProblem,
} from "./provider.ts"
import type { Runner } from "./runner.ts"
import { NOT_FOUND, run, TIMED_OUT, which } from "./shell.ts"

/** How far under the workspace a first project's repository is looked for. */
const NEAR = 2
/** In seconds. */
const GH_TIMEOUT = 15
const GH_LOGIN = "gh auth login"
/** Claude's own names, which OpenRouter does not know. */
const CLAUDE_NAMES = new Set(["haiku", "sonnet", "opus", "fable"])

const said = (value: unknown) => String(value ?? "")
const isProvider = (one: string): one is Provider => PROVIDERS.some((known) => known === one)

/** Is `claude` there, and is somebody signed in? Not installed, the page gives both commands. */
async function claudeLogin() {
  const login = await checkLogin()
  return { ok: login.ok, said: login.said, command: LOGIN, installed: which("claude") !== "", install: CLAUDE_INSTALL }
}

/** A key asked of its service: the one just typed, else the one a session would be handed. */
async function checkKey({ claude, openrouter }: Config, http: Http, provider: Provider, key: string) {
  const { ok, said: told } =
    provider === "api_key"
      ? await checkAnthropicKey(http, key || claude.api_key)
      : await checkOpenrouterKey(http, key || openrouter.key, openrouter.base_url)
  return { ok, said: told }
}

/** The workspace folder, made when it is missing: a fresh machine has none. Why it cannot be, or "". */
function makeWorkspace(root: string): string {
  try {
    mkdirSync(root, { recursive: true })
    return ""
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

async function repositories(root: string) {
  const problem = makeWorkspace(root)
  if (problem) return { root, said: problem, repositories: [] }
  const found = (await repositoriesUnder(root, NEAR)).map((path) => ({ path, name: basename(path) }))
  const sorted = found.toSorted((one, other) => (one.name.toLowerCase() < other.name.toLowerCase() ? -1 : 1))
  return {
    root,
    said: "",
    repositories: await Promise.all(sorted.map(async ({ name, path }) => ({ name, path, remote: await remoteUrl(path) }))),
  }
}

const answer = (state: string, via: string, told: { account?: string; said?: string; command?: string }) => {
  return { state, account: "", via, said: "", command: "", ...told }
}

/**
 * Which GitHub account a pull request would be opened as, or why none: the App first, as for
 * the tickets, unless `[github_access] mode` says the token; then the token, then `gh`, which
 * reads `GH_TOKEN` without being signed in.
 */
async function githubAccount({ access, apps, machine }: Runner) {
  const byToken = async (token: string) => {
    try {
      return answer("ok", "token", { account: (await access.check(token)).login })
    } catch (error) {
      if (!(error instanceof GitHubTokenError)) throw error
      return answer("error", "token", { said: error.message })
    }
  }
  const held = access.token()
  if (held && access.mode() === "token") return byToken(held)
  for (const { installations, slug } of await apps.describe({ repositories: false })) {
    const accounts = installations.map(({ account }) => account)
    if (accounts.length > 0) return answer("ok", "app", { account: `${slug}[bot] (${accounts.join(", ")})` })
  }
  if (held) return byToken(held)
  const { environment } = machine
  const via = environment["GH_TOKEN"] || environment["GITHUB_TOKEN"] ? "GH_TOKEN" : "gh"
  if (!which("gh")) return answer("missing", via, { said: "gh is not installed", command: GH_LOGIN })
  const { code, err, ok, out } = await run(["gh", "api", "user", "--jq", ".login"], { timeout: GH_TIMEOUT })
  if (code === TIMED_OUT || code === NOT_FOUND) return answer("error", via, { said: trim(err), command: GH_LOGIN })
  const account = trim(out)
  if (ok && account) return answer("ok", via, { account })
  const [why = ""] = trim(err).split("\n")
  return answer("missing", via, { said: why || "not signed in", command: GH_LOGIN })
}

/** What this machine lacks — `gh` aside: optional, and said on GitHub's line. */
async function machineNeeds({ config, state }: Runner) {
  const needs = (await prerequisites(state, config.runner.min_free_disk_mb)).filter(({ name }) => name !== "gh")
  const lacking = needs.filter(({ ok }) => !ok)
  const worst = lacking.some(({ required }) => required) ? "error" : "missing"
  return { state: lacking.length > 0 ? worst : "ok", needs }
}

/** Who answers the sessions: an account, or a key by its first and last letters. */
async function shownProvider(config: Config) {
  const { claude, openrouter } = config
  const provider = providerOf(config)
  const problem = providerProblem(config)
  const shown = {
    state: problem ? "missing" : "ok",
    provider,
    stated: claude.provider,
    account: "",
    key: "",
    route_sessions: openrouter.route_sessions,
    said: problem,
  }
  if (problem) return shown
  if (provider !== "cli") return { ...shown, key: maskedKey(provider === "api_key" ? claude.api_key : openrouter.key) }
  const login = await checkLogin()
  if (login.ok) return { ...shown, account: login.said }
  return { ...shown, state: "missing", said: login.said.replace(/^not signed in — /, "") }
}

function shownModel({ openrouter, runner, ...config }: Config) {
  const { auto_model: auto, model } = runner
  const shown = { state: "ok", model, auto, said: "" }
  if (providerOf({ ...config, openrouter }) !== "openrouter" || !openrouter.route_sessions) return shown
  const chosen = auto ? Object.values(modelGrid(runner).models) : []
  if (![model, ...chosen].some((name) => CLAUDE_NAMES.has(said(name)))) return shown
  return { ...shown, state: "error", said: "the sessions run on OpenRouter: name its slugs" }
}

async function workspaceShown(root: string) {
  makeWorkspace(root)
  const there = statSync(root, { throwIfNoEntry: false })?.isDirectory() ?? false
  return { state: there ? "ok" : "missing", root, repositories: there ? (await repositoriesUnder(root, NEAR)).length : 0 }
}

const channelsOf = ({ config, http, masking }: Runner) => openChannels({ http, mask: masking.mask }, config.notify)
const github = async (found: Runner) => ({ ...(await githubAccount(found)), create_url: CREATE_URL })

export function setupAsks(runner: () => Runner): Record<string, Ask> {
  const fresh = (): Runner => {
    const found = runner()
    found.reconfigure()
    return found
  }
  return {
    "setup/claude": claudeLogin,
    "setup/provider": ({ key, provider }) => {
      const asked = said(provider)
      if (!isProvider(asked)) throw new Invalid(`a provider is one of ${PROVIDERS.join(", ")}`)
      if (asked === "cli") return claudeLogin()
      const { config, http } = fresh()
      return checkKey(config, http, asked, said(key))
    },
    "setup/github": () => github(fresh()),
    "setup/repositories": () => repositories(fresh().config.runner.workspace_root),
    /** Each channel, asked whether it answers. */
    "setup/channels": async () => {
      const channels = channelsOf(fresh()).map(async (channel) => {
        try {
          return { name: channel.name, ok: true, said: await channel.check() }
        } catch (error) {
          if (!(error instanceof ChannelError)) throw error
          return { name: channel.name, ok: false, said: error.message }
        }
      })
      return { channels: await Promise.all(channels) }
    },
    /** Why a session cannot start on this machine, when that is knowable, and the command that mends it. */
    "setup/cause": async () => {
      const { config } = fresh()
      if (providerOf(config) !== "cli") return { cause: providerProblem(config), command: "" }
      if (!which("claude")) return { cause: "Claude Code is not installed on this machine", command: CLAUDE_INSTALL }
      if ((await checkLogin()).ok) return { cause: "", command: "" }
      return { cause: "Claude Code is not signed in", command: LOGIN }
    },
    "setup/summary": async () => {
      const found = fresh()
      const { config } = found
      const [machine, provider, account, projects] = await Promise.all([
        machineNeeds(found),
        shownProvider(config),
        github(found),
        workspaceShown(config.runner.workspace_root),
      ])
      const active = channelsOf(found).map(({ name }) => name)
      const channels = { state: active.length > 0 ? "ok" : "missing", active }
      return { machine, provider, model: shownModel(config), github: account, projects, channels }
    },
  }
}
