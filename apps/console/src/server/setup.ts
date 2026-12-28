/**
 * The first connection — `web/setup.py`: an email and a password, and with them what can be
 * typed at the same moment; then one write per step, who answers the sessions, GitHub, the
 * channels, a ticket to try them on, and what all of it amounts to.
 *
 * The account refuses only before anything is written; everything past the credentials is
 * reported. What a step has to ask of the machine, the daemon answers.
 */

import { spawn } from "node:child_process"
import { existsSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { bare, Invalid, LANGUAGES, length, lines, trim } from "@ponos/core"
import { ChannelError, inContainer, program, PROVIDERS, standingProvider, telegramChats } from "@ponos/core/agent"
import { AccountRefused, type ConfigChange, privateDir, SHORTEST_PASSWORD, StoreError, writePrivate } from "@ponos/db"

import { NotThere, text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { orWithout, projectRows } from "./projects.ts"
import { KEY_NAMES, saveSettings } from "./settings.ts"

export interface FirstConnection {
  email: string
  password: string
  confirm: string
  language: string
  rules: string
  telegramToken: string
  telegramChat: string
}

function check({ email, password, confirm }: FirstConnection): void {
  if (!email.includes("@")) throw new AccountRefused("an email address is what the console will ask you for")
  if (length(password) < SHORTEST_PASSWORD) {
    const why = "behind this port sits a runner that runs code on this machine"
    throw new AccountRefused(`a password of ${SHORTEST_PASSWORD} characters at the least — ${why}`)
  }
  if (password !== confirm) throw new AccountRefused("the two passwords are not the same")
}

/**
 * The chat's id, read back from the bot while its token is still in front of you: nobody can
 * look it up, and pasting the token in somebody else's bot hands them the channel. What went
 * wrong, "" when it is paired.
 */
async function pair({ configFile, http, vault }: PonosConsole, token: string, steps: string[][]): Promise<string> {
  let found: Awaited<ReturnType<typeof telegramChats>>
  try {
    found = await telegramChats({ http, mask: (said) => vault.masking.mask(said) }, token)
  } catch (error) {
    if (!(error instanceof ChannelError)) throw error
    return `Telegram refused: ${error.message}`
  }
  const [chat, ...others] = found
  if (!chat) return "nobody has written to that bot yet: say anything to it, then fill in the chat id"
  if (others.length > 0) return "several chats have written to that bot — pick one in the settings"
  configFile.edit([{ table: "notify.telegram", key: "chat", value: chat.id }])
  steps.push(["created", `Telegram is paired with “${chat.name}” (${chat.id})`])
  return ""
}

/** What was done, step by step, and the `problem` of what was not. */
export async function firstConnection(console: PonosConsole, given: FirstConnection) {
  check(given)
  const { email, password, language, telegramToken, telegramChat } = given
  const spoken = LANGUAGES.some((known) => known === language)
  const changes: ConfigChange[] = [
    { table: "web", key: "email", value: email },
    { table: "web", key: "password", value: password },
    ...(spoken ? ["language", "app_language"].map((key) => ({ table: "runner", key, value: language })) : []),
    ...(telegramToken ? [{ table: "notify.telegram", key: "token", value: telegramToken }] : []),
    ...(telegramChat ? [{ table: "notify.telegram", key: "chat", value: telegramChat }] : []),
  ]
  console.configFile.edit(changes)
  const steps = [["created", `this console opens as ${email} from now on`]]
  let problem = ""
  if (trim(given.rules)) {
    try {
      console.pages.setContext(given.rules)
      steps.push(["created", "the rules — read into every ticket, before the ticket"])
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      problem = `the rules: ${lines(error.message)[0] ?? ""}`
    }
  }
  // Rules that were refused are no reason to leave the bot unpaired.
  const paired = telegramToken && !telegramChat ? await pair(console, telegramToken, steps) : ""
  return { steps, problem: problem || paired, email }
}

type Fields = Readonly<Record<string, unknown>>
const field = (given: Fields, name: string): string => trim(text(given[name]))
/** « Sans projet » is there from the start, and is no first project. */
const own = (console: PonosConsole) => projectRows(console).filter(({ builtin }) => !builtin)

// -- the steps after the account ------------------------------------------------

/**
 * The provider step: a key is checked first, and written only once it answers — one that does
 * not work, saved, is a ticket that fails on it in the night. The CLI is written at once when
 * nothing else answers: what it needs is typed in a terminal, and the page asks again. While
 * nobody is signed in to it, a provider that works stays, named in `kept`. `save: false` is the Test button
 * of the settings: the same check, and nothing written.
 */
export async function saveProvider(console: PonosConsole, given: Fields) {
  const [provider, key] = [field(given, "provider"), field(given, "key")]
  if (!PROVIDERS.some((known) => known === provider)) throw new Invalid(`a provider is one of ${PROVIDERS.join(", ")}`)
  const found = await console.daemon.checkProvider(provider, key)
  const standing = provider === "cli" && !found.ok ? standingProvider(console.config) : ""
  if (given["save"] !== false && (found.ok || (provider === "cli" && !standing))) {
    const kept = provider === "api_key" ? "claude.api_key" : "openrouter.key"
    await saveSettings(console, { settings: { "claude.provider": provider, ...(key && provider !== "cli" && { [kept]: key }) } })
  }
  return provider === "cli" ? { ...found, kept: standing && KEY_NAMES[standing] } : found
}

/** The repositories this machine already has, to make a first project of one. */
export async function projectChoices(console: PonosConsole) {
  const found = await console.daemon.repositories()
  return { ...found, projects: found.said ? [] : own(console).map(({ id, name }) => ({ id, name })) }
}

/** The channels step: what was typed, the Telegram chat found, each one asked. */
export async function saveChannels(console: PonosConsole, given: Fields) {
  const [token, chat] = [field(given, "telegram_token"), field(given, "telegram_chat")]
  const typed = Object.entries({
    "notify.telegram.token": token,
    "notify.telegram.chat": chat,
    "notify.slack.token": field(given, "slack_token"),
    "notify.slack.channel": field(given, "slack_channel"),
  }).filter(([, value]) => value)
  if (typed.length > 0) await saveSettings(console, { settings: Object.fromEntries(typed) })
  const steps: string[][] = []
  const problem = token && !chat ? await pair(console, token, steps) : ""
  return { steps, problem, channels: await console.daemon.channels() }
}

// -- the demonstration ticket ---------------------------------------------------

/**
 * Something every installation can do, with no repository, no pull request and no account but
 * Claude's, short enough to come back within the minute. Its answer lands on the ticket.
 */
const DEMO = {
  en: [
    "Say hello — Ponos demonstration ticket",
    "This ticket was created by the console's first connection, to check that everything answers.\n\n" +
      "In a few lines, introduce yourself: what you can do for me from this board, and the three things " +
      "I should write in a ticket for it to go well.",
  ],
  fr: [
    "Dire bonjour — ticket de démonstration de Ponos",
    "Ce ticket a été créé par la première connexion de la console, pour vérifier que tout répond.\n\n" +
      "En quelques lignes, présente-toi : ce que tu peux faire pour moi depuis ce tableau, et les trois " +
      "choses à écrire dans un ticket pour qu'il se passe bien.",
  ],
} as const

/** What asking for the demonstration came to: its code, null while the daemon has not answered. */
export interface Played {
  code: number | null
  said: string
}

/** Write the demonstration ticket, and have it take a place now rather than at the next look. */
export function playDemo(console: PonosConsole, given: Fields) {
  const [title, body] = field(given, "language") === "fr" ? DEMO.fr : DEMO.en
  const made = console.tickets.create({ title, body, project: field(given, "project"), kind: "writing" })
  const ticket = bare(made.id)
  const played: Played = { code: null, said: "" }
  console.demos.set(ticket, played)
  const ended = (code: number, said: string) => Object.assign(played, { code, said })
  // Not waited for: the page asks where it stands.
  console.daemon.launch(ticket, false).then(
    ({ status, message }) => ended(status === "started" ? 0 : 1, status === "started" ? "" : message),
    (error: unknown) => ended(1, error instanceof Error ? error.message : String(error)),
  )
  return { id: ticket, title }
}

/** Where the demonstration ticket stands, and why, once its run ended badly. */
export async function demoState(console: PonosConsole, id: string) {
  const ticket = bare(id)
  const found = console.drawing.served(true).tickets.find((one) => one.id === ticket)
  if (!found) throw new NotThere("no such ticket on the board")
  const played = console.demos.get(ticket)
  const running = played?.code === null
  const failed = !running && (Boolean(played?.code) || found.column === "blocked")
  // Asked of the machine rather than read in what was said: “would not start” is the effect.
  const why = failed ? await orWithout({ cause: "", command: "" }, () => console.daemon.cause()) : { cause: "", command: "" }
  return {
    id: ticket,
    title: text(found["title"]),
    url: text(found["url"]),
    column: found.column,
    status: text(found["status"]),
    progress: found["progress"],
    running,
    code: played?.code ?? null,
    said: failed ? (played?.said ?? "") : "",
    ...why,
  }
}

// -- what it all amounts to -----------------------------------------------------

/** In ms. */
const DOCTOR_TIMEOUT = 180_000

/** `ponos doctor`, as the terminal prints it: to read, or to copy for support. */
export function doctor({ machine }: PonosConsole): Promise<{ code: number; text: string }> {
  return new Promise((done) => {
    const env = { ...machine.environment, NO_COLOR: "1" }
    const child = spawn(process.execPath, [program(), "doctor"], { cwd: homedir(), env, stdio: ["ignore", "pipe", "pipe"] })
    const [out, err]: [Buffer[], Buffer[]] = [[], []]
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk))
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk))
    const late = setTimeout(() => {
      child.kill("SIGKILL")
      done({ code: -1, text: "ponos doctor did not answer within three minutes" })
    }, DOCTOR_TIMEOUT)
    child.on("error", (error) => {
      clearTimeout(late)
      done({ code: -1, text: error.message })
    })
    child.on("close", (code) => {
      clearTimeout(late)
      done({ code: code ?? -1, text: Buffer.concat([...out, ...err]).toString() })
    })
  })
}

/** What `read` comes to; a failure is said in the journal, and the summary goes on without it. */
function orSaid<T>(console: PonosConsole, what: string, otherwise: (said: string) => T, read: () => T): T {
  try {
    return read()
  } catch (error) {
    if (!(error instanceof Error)) throw error
    console.journal(`setup: ${what} could not be read`, error)
    return otherwise(lines(error.message)[0] ?? "")
  }
}

const counted = (tickets: number | null, said = "") => ({ state: said ? "error" : "ok", tickets, said })

/**
 * The installation at a glance, one entry per thing that has to work, each with its `state`
 * and what the page says it with. Nothing secret leaves: a key goes out by its first and last
 * letters.
 */
export async function summary(console: PonosConsole) {
  const { drawing, machine, pages } = console
  const found = await console.daemon.setup()
  const known = orSaid<number | null>(console, "the projects", () => null, () => own(console).length)
  return {
    ...found,
    board: orSaid(console, "the board", (said) => counted(null, said), () => counted(drawing.served(true).tickets.length)),
    projects: { ...found.projects, known },
    // Nobody has to write it: never "missing".
    context: { written: orSaid(console, "the context", () => false, () => trim(pages.context()) !== "") },
    environment: { state: "ok", container: inContainer(machine), version: console.version.version },
  }
}

// -- where somebody is in it ----------------------------------------------------

const seen = ({ state }: PonosConsole): string => join(state, "first-connection")
const departed = ({ state }: PonosConsole): string => join(state, "first-connection-github")

function mark({ state, version }: PonosConsole, path: string): void {
  privateDir(state)
  writePrivate(path, `${version.version}\n`)
}

/** Remember that the steps were gone through: they are not offered again. */
export function finish(console: PonosConsole) {
  mark(console, seen(console))
  return { ok: true }
}

/** Remember whether the trip to GitHub under way left from the first connection. */
export function leavingForGithub(console: PonosConsole, fromTheSteps: boolean): void {
  if (fromTheSteps) mark(console, departed(console))
  else rmSync(departed(console), { force: true })
}

/**
 * Is somebody still in the middle of the first connection? For a return from GitHub that does
 * not say where it started: outside a container, a machine is told by the trip it last started.
 */
export function unfinished(console: PonosConsole): boolean {
  return stepsPending(console) || (!existsSync(seen(console)) && existsSync(departed(console)))
}

/**
 * A fresh container whose steps nobody has gone through yet, which a file of its state says
 * — `pending` of `web/setup.py`. A container only: a machine that installed itself was never
 * sent to the steps.
 */
export function stepsPending(console: PonosConsole): boolean {
  return inContainer(console.machine) && !existsSync(seen(console))
}
