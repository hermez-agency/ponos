/**
 * Every conversation the console holds, and the places their turns share — the `Chats` of
 * `web/console.py`: the registry, the list, the models, the dictation, and the limit on how
 * many turns run at once, since each is a session that spends the subscription.
 *
 * Which one a browser follows is that browser's own business: the server holds none “open”,
 * and every call names the conversation it is about.
 */

import { randomBytes } from "node:crypto"
import { rmSync } from "node:fs"
import { join } from "node:path"

import { ACCEPTED, trim, understood } from "@ponos/core"
import { Catalogue, type OpenRouterModel, transcribe, Unavailable, which } from "@ponos/core/agent"
import { deleteChat, isDatabaseFailure, latestChat, listChats, loadChat, privateDir, recentChatModels, writePrivate } from "@ponos/db"

import { NotThere } from "../answers.ts"
import type { PonosConsole } from "../console.ts"
import type { Origin } from "../origin.ts"
import type { Card } from "../touches.ts"
import { findFile, Folder, prune } from "./attachments.ts"
import { Chat } from "./chat.ts"

/** Past this many in memory, those nobody uses go back to the database they came from. */
const HELD = 30
const NAME = /^[0-9a-f]{12}$/
/** The families Claude Code names, whatever else is configured. */
const CLAUDE_MODELS = ["opus", "sonnet", "haiku", "fable"]
/** The name a turn's session knows this console's MCP server by: what the daemon tells it. */
const SERVER = "ponos-console"
/** How long a turn's key outlives the turn's own limit, in seconds. */
const KEY_MARGIN = 300

export interface LentKey {
  /** The file that hands it to the session, "" when none could be drawn. */
  servers: string
  takeBack: () => void
}

export class Chats {
  readonly attachments: string
  readonly #console: PonosConsole
  readonly #folder: string
  readonly #held = new Map<string, Chat>()
  readonly #catalogue: Catalogue

  constructor(console: PonosConsole) {
    this.#console = console
    this.#folder = join(console.state, "web")
    this.attachments = join(this.#folder, "attachments")
    this.#catalogue = new Catalogue(console.http)
    prune(this.attachments, console.config.web.attachment_days)
  }

  // -- the registry ------------------------------------------------------------------

  /**
   * The conversation of that name. A name nothing answers to is one nobody has spoken in yet: a
   * browser may hold the name of one a restart forgot, and carrying on in it is no mistake.
   */
  get(id: string): Chat {
    return this.#found(id) ?? this.#kept(new Chat(this, this.#console, id))
  }

  /** The same, which has to exist. */
  known(id: string): Chat {
    const found = this.#found(id)
    if (!found) throw new NotThere("no such session")
    return found
  }

  #found(id: string): Chat | null {
    const held = this.#held.get(id)
    if (held) return held
    const row = NAME.test(id) ? loadChat(this.#console.board, id) : null
    return row && this.#kept(new Chat(this, this.#console, id, row))
  }

  /** A new one, on the model of the one the page leaves: starting over is not changing one's mind. */
  create(like = ""): Chat {
    const chat = new Chat(this, this.#console, randomBytes(6).toString("hex"))
    if (NAME.test(like)) chat.model = this.get(like).model
    return this.#kept(chat)
  }

  /** The one spoken in last, or a new one: where a browser that follows none starts. */
  latest(): Chat {
    const row = latestChat(this.#console.board)
    return row ? this.get(row.id) : this.create()
  }

  /** Keep one that is about to run where the places are counted. */
  hold(chat: Chat): void {
    this.#held.set(chat.id, chat)
  }

  /** Hold it, and forget those nobody uses: the blank ones, and the saved ones past `HELD`. */
  #kept(chat: Chat): Chat {
    this.hold(chat)
    for (const other of [...this.#held.values()].filter((one) => one !== chat && one.idle)) {
      if (other.messages.length === 0 || this.#held.size > HELD) this.#held.delete(other.id)
    }
    return chat
  }

  delete(id: string): { id: string } {
    const chat = this.known(id)
    chat.forget()
    this.#held.delete(id)
    deleteChat(this.#console.board, id)
    if (chat.folderName) new Folder(this.attachments, chat.folderName).clear()
    this.#console.hub.publish("chat", { stage: "deleted", id })
    this.advance()
    return { id }
  }

  // -- the places --------------------------------------------------------------------

  get limit(): number {
    return Math.max(1, this.#console.config.web.chat_max_turns)
  }

  get running(): number {
    return [...this.#held.values()].filter(({ busy }) => busy).length
  }

  hasRoom(): boolean {
    return this.running < this.limit
  }

  /** Start what waits for a place, the oldest message first, as places free up. */
  advance(): void {
    const waiting = [...this.#held.values()]
      .flatMap((chat) => (chat.queue[0] && !chat.busy ? [{ chat, since: chat.queue[0].at }] : []))
      .toSorted((one, other) => (one.since < other.since ? -1 : Number(one.since > other.since)))
    for (const { chat } of waiting) {
      if (!this.hasRoom()) return
      chat.advance()
    }
  }

  // -- what holds for all of them ----------------------------------------------------

  /** What a message may carry, the dictation, the places. */
  defaults() {
    const { config, machine } = this.#console
    const { openrouter, web } = config
    const ready = openrouter.key !== ""
    return {
      attachments: {
        max_mb: web.attachment_max_mb,
        accepted: Object.keys(ACCEPTED).toSorted(),
        ffmpeg: which("ffmpeg", machine.environment["PATH"]) !== "",
      },
      dictation: {
        ready,
        why: ready ? "" : "Dictation is transcribed by OpenRouter: add an OpenRouter key in the settings",
        send: web.send_after_transcription,
      },
      running: this.running,
      limit: this.limit,
    }
  }

  /** Every one, the latest first, those that answer or wait flagged. */
  sessions(query: string) {
    return listChats(this.#console.board, query).map((chat) => {
      const held = this.#held.get(chat.id)
      return { ...chat, busy: held?.busy ?? false, waiting: held?.limited ?? false, unread: held?.unread ?? false }
    })
  }

  /** What a turn runs on: the conversation's own model, else the settings'. */
  modelInUse(model = ""): string {
    const { runner, web } = this.#console.config
    return model || trim(web.chat_model) || runner.model
  }

  /** What the picker offers: Claude's, and OpenRouter's when it has a key. */
  async models(current: string) {
    const { board, config } = this.#console
    const configured = config.openrouter.key !== ""
    let [models, error]: [OpenRouterModel[], string] = [[], ""]
    try {
      if (configured) models = await this.#catalogue.models(config.openrouter)
    } catch (thrown) {
      if (!(thrown instanceof Unavailable)) throw thrown
      error = thrown.message
    }
    return {
      claude: CLAUDE_MODELS.map((id) => ({ id, name: `${id.charAt(0).toUpperCase()}${id.slice(1)}` })),
      openrouter: { configured, models, error },
      recent: recentChatModels(board),
      default: this.modelInUse(),
      in_use: this.modelInUse(current && this.known(current).model),
    }
  }

  /**
   * What was said, as text: in the language the runner speaks when it names one, else the
   * page's, which is what the person talking reads, else Whisper's guess.
   */
  async transcribe(audio: Uint8Array, type: string, page: string) {
    const { config, http } = this.#console
    const asked = trim(config.runner.language) || page
    const language = asked ? understood(asked) : ""
    return { text: await transcribe(http, config.openrouter, audio, type, language), language }
  }

  file(id: string) {
    return findFile(this.attachments, id)
  }

  touch(card: Card, origin: Origin): void {
    for (const chat of this.#held.values()) chat.touch(card, origin)
  }

  // -- the key of a turn -------------------------------------------------------------

  /** Where a turn's session finds this console; "" for one that listens nowhere. */
  get address(): string {
    return this.#console.bound.port ? this.#console.loopback : ""
  }

  /** A key to this console, for one turn. One that cannot be drawn costs the turn its tools, not its answer. */
  lendKey(chat: string): LentKey {
    const { board, config, oauth } = this.#console
    const servers = join(this.#folder, `chat-${chat}.mcp.json`)
    let client = ""
    const takeBack = () => {
      this.#spared("a turn's key was not taken back", () => {
        rmSync(servers, { force: true })
        if (client && board.client.isOpen) oauth.takeBack(client)
      })
    }
    const lent = this.address !== "" && this.#spared("the turn was given no key to the console", () => {
      const key = oauth.lend("Assistant Ponos", config.web.chat_timeout_minutes * 60 + KEY_MARGIN)
      client = key.client
      const server = { type: "http", url: `${this.address}/mcp`, headers: { Authorization: `Bearer ${key.token}` } }
      privateDir(this.#folder)
      writePrivate(servers, JSON.stringify({ mcpServers: { [SERVER]: server } }))
    })
    if (!lent) takeBack()
    return { servers: lent ? servers : "", takeBack }
  }

  /** Whether it was done; what the disk or the database refused is a line of the journal. */
  #spared(what: string, work: () => void): boolean {
    try {
      work()
      return true
    } catch (error) {
      if (!(error instanceof Error && (isDatabaseFailure(error) || "code" in error))) throw error
      this.#console.journal(`console: ${what}`, error)
      return false
    }
  }
}
