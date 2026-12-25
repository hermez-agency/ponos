/**
 * One turn of a conversation, for the console — the half of `web/console.py` that takes a session.
 *
 * The console keeps the conversations, their queue and their files; it hands over a message,
 * and hears the session as it goes. One process runs every session, so that none is started
 * behind the runner's back, but this one is nobody's ticket: it takes no place on the board
 * and, as before the rewrite, is not in the day's spending, which bounds what runs unattended.
 */

import { rmSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { basename, join } from "node:path"

import { allowedModel, firstLine, type StreamEvent, trim } from "@ponos/core"
import { type Config, isSlug } from "@ponos/core/agent"
import { type Database, type Ledger, logFile, type Masking, type Memories, privateDir, projectKey, type Skills } from "@ponos/db"

import { describe } from "./computer.ts"
import { desktopActions, givesDesktop, heldDesktop, writeDesktopServer } from "./desktop.ts"
import { blocks, RULES, writeRules } from "./guards.ts"
import { log } from "./log.ts"
import { leaseDesktop } from "./orca.ts"
import { declaredPath, declaredRepository } from "./projects.ts"
import { aboutProject, conversationBrief, conversationFrame } from "./prompts/conversation.ts"
import { providerEnvironment } from "./provider.ts"
import type { Fork } from "./session/arguments.ts"
import type { Outcome } from "./session/outcome.ts"
import { runSession } from "./session/run.ts"
import { installSkills } from "./skills.ts"

export interface ConversationDesk {
  readonly board: Database
  readonly state: string
  readonly config: Config
  readonly ledger: Ledger
  readonly masking: Masking
  readonly memories: Pick<Memories, "forPrompt">
  readonly skills: Skills
  /** The turns being answered, by their session: what ends each. A restart waits for them. */
  readonly conversing: Map<string, AbortController>
}

export interface TurnAsked {
  chat: string
  session: string
  /** The session exists: it is told the message and nothing else. */
  resume: boolean
  /** The session this one is cut from, before a message somebody sent again. */
  fork: Fork | null
  /** As the console resolved it: the conversation's, or the settings'. */
  model: string
  /** The project it is about, by name; "" for none. */
  project: string
  message: string
  /** Where the console answers on this machine, "" where it does not. */
  address: string
  /** The file that gives the turn its key to the console, "" for none. */
  servers: string
}

export type TurnOutcome = Pick<Outcome, "answer" | "cost" | "error" | "ok" | "stopped">

/** What was drawn from the board; nothing of it is worth a turn. */
function workspaceOf({ config, ledger, memories }: ConversationDesk) {
  const pages = quiet([], "the projects could not be read", () => ledger.query("projects"))
  return {
    root: config.runner.workspace_root,
    projects: pages.map((page) => {
      const code = declaredRepository(page) || declaredPath(page)
      return { name: page.title || "(untitled project)", kind: code ? ("code" as const) : ("document" as const) }
    }),
    context: quiet("", "the standing context could not be read", () => ledger.workspace().context),
    memories: memories.forPrompt(),
  }
}

function quiet<T>(otherwise: T, what: string, work: () => T): T {
  try {
    return work()
  } catch (error) {
    log.warning(`conversation: ${what}: ${firstLine(error)}`)
    return otherwise
  }
}

/** A workspace that is not there would fail the session before it said a word: home is a fair fallback. */
function workdir({ config }: ConversationDesk): string {
  const root = config.runner.workspace_root
  return statSync(root, { throwIfNoEntry: false })?.isDirectory() ? root : homedir()
}

/**
 * The skills Ponos gives, put where the turn starts: each turn, so that one edited in the
 * console is the next turn's. Never in the home folder, whose `.claude/skills` is the person's own.
 */
function placeSkills({ ledger, skills }: ConversationDesk, cwd: string, project: string): void {
  if (cwd === homedir()) return
  const wanted = trim(project).toLowerCase()
  quiet(undefined, `the skills were not placed in ${cwd}`, () => {
    const page = wanted ? ledger.query("projects").find(({ title }) => trim(title).toLowerCase() === wanted) : undefined
    installSkills(skills, cwd, page ? projectKey(page.id) : "")
  })
}

/**
 * The rules that give the turn the desktop, and the file of its servers with the desktop
 * added. A conversation is somebody's: it is always given it when it is on, whatever `tickets` says.
 */
function desktopFor({ config }: ConversationDesk, written: string, servers: string) {
  const { computer } = config
  if (!givesDesktop(computer, { ticket: false })) return { guard: "", mcpConfig: servers, told: "" }
  const beside = written.replace(/\.jsonl$/, "")
  const { background, foreground } = computer
  const told = heldDesktop(computer)
  return quiet({ guard: "", mcpConfig: servers, told }, "the desktop could not be given", () => {
    const guard = `${beside}.guards.json`
    // It pushes nothing of its own: the git rules of a ticket are not its to answer.
    writeRules(guard, { ...RULES, computer: true, background, foreground, push_default: false, force_push: false, delete_branch: false })
    return { guard, mcpConfig: writeDesktopServer(servers || `${beside}.mcp.json`, computer, servers), told }
  })
}

function journalDesktop(guard: string): void {
  if (!guard) return
  for (const action of desktopActions(guard)) log.info(`computer: ${describe(action)}`)
  for (const { detail, reason } of blocks(guard)) log.info(`computer: refused ${detail} — ${reason}`)
}

const webFile = (state: string, name: string): string => join(privateDir(join(state, "web")), `chat-${basename(logFile(state, name))}`)
/** A slug is OpenRouter's to name; Fable is Opus where nobody chose it by hand for a ticket. */
const modelFor = (model: string): string => (isSlug(model) ? model : allowedModel(model))

/** Answer one message, each event of its session said as it comes. */
export async function takeTurn(desk: ConversationDesk, asked: TurnAsked, onEvent: (event: StreamEvent) => void): Promise<TurnOutcome> {
  const { config, conversing, masking, state } = desk
  const { chat, fork, model, project, resume, session } = asked
  const ending = new AbortController()
  conversing.set(session, ending)
  try {
    const cwd = workdir(desk)
    placeSkills(desk, cwd, project)
    const written = webFile(state, chat)
    const { guard, mcpConfig, told } = desktopFor(desk, written, asked.servers)
    const message = aboutProject(asked.message, project)
    const frame = () => conversationFrame(conversationBrief(workspaceOf(desk)), { address: asked.address, chat, desktop: told })
    const lease = await leaseDesktop(guard)
    try {
      const outcome = await runSession(
        {
          prompt: resume || fork ? message : `${frame()}\n\n${message}`,
          cwd,
          log: written,
          masking,
          session,
          resume,
          fork,
          model: modelFor(model),
          permissionMode: config.runner.permission_mode,
          timeoutMinutes: config.web.chat_timeout_minutes,
          environment: providerEnvironment(config, model),
          mcpConfig,
          signed: config.claude.attribution,
          guard,
        },
        { onEvent, stop: ending.signal, track: ({ pid }) => void lease.follow(pid) },
      )
      const { answer, cost, error, ok, stopped } = outcome
      return { answer, cost, error, ok, stopped }
    } finally {
      await lease.release()
      journalDesktop(guard)
    }
  } finally {
    conversing.delete(session)
  }
}

/** What a light model answers when asked for a title; "" when it could not say. */
export async function askTitle(desk: ConversationDesk, chat: string, prompt: string): Promise<string> {
  const { config, masking, state } = desk
  const { classify_model: light, reply_permission_mode: permissionMode } = config.runner
  const cwd = privateDir(join(state, "scratch", `title-${chat}`))
  try {
    const { answer, ok } = await runSession({
      prompt,
      cwd,
      log: webFile(state, `title-${chat}`),
      masking,
      model: modelFor(light),
      permissionMode,
      timeoutMinutes: 2,
      environment: providerEnvironment(config, light),
      chrome: false,
    })
    return ok ? answer : ""
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
