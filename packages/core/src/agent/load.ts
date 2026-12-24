/**
 * Reading `config.toml` — `config.load`.
 *
 * What each key may hold is `schema.ts`'s. What is put together here is what the file
 * does not say: the secrets, the environment, the defaults that depend on where this
 * runs. Nothing is written: a save goes through the vault and the console's settings
 * (PON-871), and `ponos config` through `conversion.ts`.
 */

import { existsSync, readFileSync } from "node:fs"

import { VALIDATED } from "../board.ts"
import { trim } from "../text.ts"
import { configPath, expanded, inContainer, type Installation, installation, profilesRoot, variable } from "./paths.ts"
import { repr } from "./python.ts"
import { type File, FILE, PROFILE_NAME, readFile } from "./schema.ts"
import { exposed, secret, type SecretKey, type Stored, withoutSecrets } from "./secrets.ts"
import {
  BROWSER,
  type Browsers,
  type BrowserProfile,
  BUDGET,
  type Config,
  type GithubAccess,
  NOTIFY,
  OPENROUTER,
  PLAYWRIGHT_MCP,
  REVIEW,
  RUNNER,
  type Runner,
  VAULT_PROVIDERS,
  WEB,
} from "./settings.ts"
import { ConfigError, type Parsed, parsed, parsedFile, section } from "./toml.ts"

export interface Loading {
  /** The file; where the installation keeps it when not said. */
  path?: string
  machine?: Installation
  /**
   * What Ponos's own vault holds. Asked for rather than defaulted: a reading that
   * forgot it would find a console without its token, and say nothing. `{}` is for a
   * vault that cannot be opened — the environment then still answers.
   */
  secrets: Stored
  /** Told every secret read, to be masked wherever the runner writes. */
  remember?: (value: string) => void
}

/** Text with its line ends as Python read them: one, whatever wrote the file. */
function readText(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n?/g, "\n")
}

/**
 * The file as it is written, with nothing filled in; empty when it does not read. The
 * console needs it to tell "you chose the default" from "you said nothing".
 */
export function readRaw(path: string): Parsed {
  try {
    return parsed(readText(path))
  } catch {
    return {}
  }
}

export function load(given: Loading): Config {
  const { machine = installation(), secrets, remember = () => {} } = given
  const path = given.path ?? configPath(machine)
  if (!existsSync(path)) {
    throw new ConfigError(
      `configuration not found: ${path}\n  reinstall with install.sh, or copy config.example.toml`,
    )
  }
  const text = readText(path)
  const raw = parsedFile(text, path)
  const file = readFile(raw, text, path)
  const kept = (key: SecretKey) => secret(key, machine, secrets, remember)
  return {
    runner: runnerOf(file.runner, machine),
    path,
    web: {
      ...WEB,
      ...file.web,
      token: kept("web.token"),
      email: trim(machine.environment["PONOS_WEB_EMAIL"] || file.web.email),
      password: kept("web.password"),
      trusted_proxies: trustedProxies(machine),
    },
    notify: {
      ...NOTIFY,
      // `runner.notify` came first and said "one desktop notification per ticket": the
      // table only has to name what it changes.
      desktop: file.notify.desktop ?? RUNNER.notify,
      events: file.notify.events,
      digest: file.notify.digest,
      telegram: channel(raw, "telegram", file, kept("notify.telegram.token")),
      slack: channel(raw, "slack", file, kept("notify.slack.token")),
    },
    openrouter: {
      ...OPENROUTER,
      key: kept("openrouter.key"),
      route_sessions: file.claude.provider === "openrouter",
    },
    browser: BROWSER,
    browsers: browsersOf(file.browsers, machine),
    machine: {
      ...file.machine,
      desktop: file.machine.desktop || defaultDesktop(machine),
      second_factor: kept("machine.second_factor"),
    },
    computer: file.computer,
    claude: { ...file.claude, api_key: kept("claude.api_key") },
    budget: { ...BUDGET, ...file.budget },
    review: REVIEW,
    permissions: file.permissions,
    guards: file.guards,
    vault: vaultOf(file.vault.provider),
    install: file.install,
    github: owners(file.github),
    github_access: { ...file.github_access, token: kept("github_access.token") },
    exposed: exposed(raw),
  }
}

/** The runner the file describes: its keys, every other setting the constant it was. */
function runnerOf({ force_validated: forced, ...read }: File["runner"], machine: Installation): Runner {
  const validated = Object.fromEntries(
    VALIDATED.map((kind) => [`force_validated_${kind}`, forced.includes(kind)]),
  ) as Pick<Runner, `force_validated_${(typeof VALIDATED)[number]}`>
  return {
    ...RUNNER,
    ...read,
    ...validated,
    workspace_root: expanded(read.workspace_root, machine.home),
    // The file first: a language picked in Settings is a decision taken later than the
    // deployment that set the environment.
    language: read.language || variable(machine, "PONOS_LANGUAGE"),
  }
}

/** `[github]`, lowercased on the way in: GitHub does not care how an owner is spelled. */
function owners(table: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(table)
      .filter(([, account]) => trim(account))
      .map(([owner, account]) => [trim(owner).toLowerCase(), trim(account)]),
  )
}

/** One [notify.<channel>] table: the keys the file writes, and only those — and its token. */
function channel(
  raw: Parsed,
  name: "telegram" | "slack",
  file: File,
  token: string,
): Record<string, string> {
  const written = section(withoutSecrets(raw), `notify.${name}`)
  const said = Object.entries(file.notify[name]).filter(([key]) => Object.hasOwn(written, key))
  return Object.fromEntries(token ? [...said, ["token", token]] : said)
}

/**
 * The profiles a container was made with, their folder spelled as its entrypoint made
 * it. Read at each load rather than written into the file: an installation from before
 * gets them with its next image, and a name taken off the variable is gone.
 */
function imageProfiles(machine: Installation): BrowserProfile[] {
  if (!inContainer(machine)) return []
  return variable(machine, "PONOS_BROWSER_PROFILES")
    .split(/\s+/)
    .filter((name) => PROFILE_NAME.test(name))
    .map((name) => ({
      name: name.toLowerCase(),
      folder: `${profilesRoot(machine)}/${name}`,
      identity: "",
    }))
}

/** The profiles the file declares, then in a container those of the image it does not name. */
function browsersOf(tables: File["browsers"], machine: Installation): Browsers {
  const declared = Object.entries(tables).map(([name, { folder, identity }]) => ({
    name,
    folder: folder ? expanded(folder, machine.home) : `${profilesRoot(machine)}/${name}`,
    identity,
  }))
  const made = imageProfiles(machine).filter(({ name }) => !Object.hasOwn(tables, name))
  return {
    command: variable(machine, "PONOS_PLAYWRIGHT_MCP") || PLAYWRIGHT_MCP,
    profiles: Object.fromEntries([...declared, ...made].map((profile) => [profile.name, profile])),
  }
}

/** The container's own screen, as Xvnc serves it: 5900 plus `DISPLAY`'s number. */
function defaultDesktop(machine: Installation): string {
  if (!inContainer(machine)) return ""
  const number = /(?:^|:)(\d+)(?:\.[^:]*)?$/.exec(machine.environment["DISPLAY"] ?? "")?.[1]
  return number === undefined ? "" : `127.0.0.1:${5900 + Number(number)}`
}

/** No key of the file any more: only the deployment knows its proxy's address. */
function trustedProxies(machine: Installation): readonly string[] {
  const written = variable(machine, "PONOS_WEB_TRUSTED_PROXIES").split(",")
  const found = written.map((entry) => trim(entry)).filter(Boolean)
  return found.length > 0 ? found : WEB.trusted_proxies
}

function vaultOf(provider: string): Config["vault"] {
  const known = VAULT_PROVIDERS.some((name) => name === provider)
  return {
    provider,
    problems: known
      ? []
      : [`vault.provider = ${repr(provider)} is none of ${VAULT_PROVIDERS.join(", ")}`],
  }
}

/**
 * `[github_access]` and its token, read again — the console writes them as it runs.
 * Leniently: a table that does not validate says nothing.
 */
export function readGithubAccess(raw: Parsed, given: Omit<Loading, "path">): GithubAccess {
  const { machine = installation(), secrets, remember = () => {} } = given
  const access = FILE.parts.github_access
  const refused: unknown[] = []
  const read = access.read(section(withoutSecrets(raw), "github_access"), [], refused as never[])
  return {
    ...(refused.length > 0 ? access.initial : read),
    token: secret("github_access.token", machine, secrets, remember),
  }
}
