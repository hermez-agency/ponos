/**
 * The access a ticket asks for, checked before its session is paid for — `access.py`.
 *
 * A session that needs an npm login or a key of the vault learns it is missing after reading
 * the whole ticket, and ends on a question the runner could have asked for nothing.
 *
 * **Three answers, and only one stops a ticket**: present, absent or unsure, and only an
 * absence it is certain of blocks. A registry that does not answer, a locked keyring, a tool
 * this process does not find, a Claude in Chrome nothing here can ask: all let the ticket
 * start. Nothing is logged in, granted or approved here.
 */

import { randomUUID } from "node:crypto"
import { rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { Need, Phrase } from "@ponos/core"
import { type Config, PLAYWRIGHT_MCP } from "@ponos/core/agent"
import { type Masking, type ProjectSettings, type ProviderName, type Providers, whereIs } from "@ponos/db"

import { ownerOf, remoteUrl } from "./git/repository.ts"
import { split } from "./guards/shell-words.ts"
import { NOT_FOUND, type Result, run, TIMED_OUT, which } from "./shell.ts"

export type AccessState = "present" | "absent" | "unsure"

/** What a check saw; the sentence and the command are an absence's only. */
export interface Finding {
  need: Need
  state: AccessState
  said?: { phrase: Phrase; values?: Record<string, string> }
  /** What puts it right, typed on this machine. */
  command?: string
}

/** What the checks ask of the machine. */
export interface AccessDesk {
  readonly config: Pick<Config, "vault" | "browsers">
  readonly settings: Pick<ProjectSettings, "vault">
  /** What Ponos's own vault gives a project's sessions; throws when it does not open. */
  granted: (project: string) => Record<string, string>
  readonly providers: Providers
  /** Told each value read, to mask it from then on wherever the runner writes. */
  readonly masking: Pick<Masking, "remember">
  /** What a session on a repository of that owner is given of GitHub. */
  githubEnvironment: (owner: string) => Promise<Record<string, string>>
  /** Why Ponos's own browser cannot start here, "" when it can. */
  browserMissing: () => string
}

/** The project a session would run for, and the repository it would work in or read. */
export interface Place {
  project: string
  page: string
  repository: string | null
}

/** Seconds a command is given to answer. */
const PATIENCE = 15

/** What `npm whoami` says when nobody is signed in, or the token is refused. */
const NPM_SIGNED_OUT = /\b(?:ENEEDAUTH|E401)\b/
/** What `gh auth token` says when it has no account at all. */
const GH_SIGNED_OUT = /no oauth token|not logged in/i
/** The variables a granted npm token usually goes by. */
const NPM_VARIABLES = ["NPM_TOKEN", "NODE_AUTH_TOKEN"]

/** What the project's sessions would be given, and whether all of it could be asked. */
interface Secrets {
  /** Null when the vault would not open: it decides nothing. */
  granted: Record<string, string> | null
  values: Record<string, string>
  /** By variable, the provider that holds nothing under it. */
  empty: Map<string, string>
  unsure: Set<string>
}

const secretsOf = (granted: Secrets["granted"]): Secrets => ({ granted, values: {}, empty: new Map(), unsure: new Set() })

/** The project's secrets, read as a session would be given them. */
function readSecrets(desk: AccessDesk, { project, page }: Place): Secrets {
  let granted: Record<string, string>
  try {
    granted = { ...desk.granted(project), ...desk.settings.vault(page) }
  } catch {
    return secretsOf(null)
  }
  const read = secretsOf(granted)
  for (const [variable, entry] of Object.entries(granted)) {
    const { provider, item } = whereIs(entry, desk.config.vault.provider)
    let value: string
    try {
      value = desk.providers[provider as ProviderName].read(item)
    } catch {
      // Locked, not installed, timed out, or a provider nobody knows.
      read.unsure.add(variable)
      continue
    }
    if (!value) read.empty.set(variable, provider)
    else {
      desk.masking.remember(value)
      read.values[variable] = value
    }
  }
  return read
}

/** A command that never started, or never ended, answered nothing. */
const isSilent = ({ code }: Result): boolean => code === NOT_FOUND || code === TIMED_OUT

/** Every need looked at, for a session of that project. Never throws. */
export async function checkAccess(desk: AccessDesk, needs: readonly Need[], place: Place): Promise<Finding[]> {
  const asksSecrets = needs.some(({ kind }) => kind === "npm" || kind === "github" || kind === "vault")
  const secrets = asksSecrets ? readSecrets(desk, place) : secretsOf({})
  const findings: Finding[] = []
  for (const need of needs) {
    try {
      findings.push({ need, ...(await look(desk, need, secrets, place)) })
    } catch {
      // A check that fails is not an access that lacks.
      findings.push({ need, state: "unsure" })
    }
  }
  return findings
}

type Seen = Omit<Finding, "need">

function look(desk: AccessDesk, need: Need, secrets: Secrets, place: Place): Seen | Promise<Seen> {
  switch (need.kind) {
    case "npm":
      return npm(secrets, place)
    case "github":
      return github(desk, secrets, place)
    case "vault":
      return vaultKey(need.name, secrets, place)
    case "browser":
      return browser(desk, need.name)
    case "":
      return { state: "unsure" }
  }
}

/**
 * Is anybody signed in to npm, with what the session would have? Signed in is not allowed to
 * publish: a one-time code, or a trusted publisher nobody set, is not seen from here.
 */
async function npm(secrets: Secrets, { repository }: Place): Promise<Seen> {
  if (!which("npm")) return { state: "unsure" }
  const asked = { environment: secrets.values, cwd: repository ?? undefined, timeout: PATIENCE }
  let answer = await run(["npm", "whoami"], asked)
  const token = NPM_VARIABLES.find((name) => name in secrets.values)
  if (!answer.ok && !isSilent(answer) && token) {
    // A token alone signs nobody in: the session writes the line that reads it. The
    // variable's name is written, never its value.
    const file = join(tmpdir(), `ponos-${randomUUID()}.npmrc`)
    writeFileSync(file, `//registry.npmjs.org/:_authToken=\${${token}}\n`, { mode: 0o600, flag: "wx" })
    try {
      answer = await run(["npm", "whoami", "--userconfig", file], asked)
    } finally {
      rmSync(file, { force: true })
    }
  }
  if (answer.ok) return { state: "present" }
  // A key that could not be read may be the very token that signs in.
  const decides = !isSilent(answer) && NPM_SIGNED_OUT.test(answer.err)
  if (!decides || secrets.unsure.size > 0 || !secrets.granted) return { state: "unsure" }
  return { state: "absent", said: { phrase: "access-npm" }, command: "npm login" }
}

/** Does `gh` hold a token for this session? Asked of this machine alone, no network. */
async function github(desk: AccessDesk, secrets: Secrets, { repository }: Place): Promise<Seen> {
  if (!which("gh")) return { state: "unsure" }
  const owner = repository ? ownerOf(await remoteUrl(repository)) : ""
  const environment = { ...secrets.values, ...(owner ? await desk.githubEnvironment(owner) : {}) }
  const answer = await run(["gh", "auth", "token", "--hostname", "github.com"], { environment, timeout: PATIENCE })
  if (answer.ok) return { state: "present" }
  // Only the error output is ever read: the token is printed on the other one.
  if (isSilent(answer) || !GH_SIGNED_OUT.test(answer.err)) return { state: "unsure" }
  return { state: "absent", said: { phrase: "access-github" }, command: "gh auth login" }
}

/** Is that variable granted to the project, and does its provider hold it? */
function vaultKey(name: string, secrets: Secrets, { project }: Place): Seen {
  if (!secrets.granted || secrets.unsure.has(name)) return { state: "unsure" }
  const values = { name, project: project || "—" }
  if (!Object.hasOwn(secrets.granted, name)) return { state: "absent", said: { phrase: "access-vault-grant", values } }
  const provider = secrets.empty.get(name)
  if (provider === undefined) return { state: "present" }
  return { state: "absent", said: { phrase: "access-vault-empty", values: { ...values, provider } } }
}

/** Can that browser start here? Who is signed in inside it is not looked at. */
function browser({ config, browserMissing }: AccessDesk, name: string): Seen {
  if (name === "ponos") {
    const why = browserMissing()
    return why ? { state: "absent", said: { phrase: "access-ponos-browser", values: { why } } } : { state: "present" }
  }
  // Claude in Chrome: whether its extension answers is only known from inside a session.
  if (!Object.hasOwn(config.browsers.profiles, name)) return { state: "unsure" }
  const command = split(config.browsers.command)?.[0] ?? PLAYWRIGHT_MCP
  if (which(command)) return { state: "present" }
  return { state: "absent", said: { phrase: "access-profile", values: { name, command } } }
}
