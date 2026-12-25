/**
 * One conversation with the workspace — the `Chat` of `web/console.py`: its row, the turn in
 * flight, what waits behind it, and what ends it. Another conversation's turn is none of its
 * business, except for the places they share (`chats.ts`).
 *
 * **The session runs in the daemon**, which runs every one; this holds the conversation and
 * hears the session through it. So sending a message with no daemon is refused before
 * anything is written, rather than kept for nobody.
 *
 * The queue is kept in memory and not in the row: a turn does not survive a restart, and a
 * queue behind a turn that is gone would be sent by nobody.
 */

import { randomBytes, randomUUID } from "node:crypto"

import { type Attachment, describeEvent, flat, head, Invalid, type QueuedMessage, round, trim } from "@ponos/core"
import { cutBefore, isFiled, isSlug } from "@ponos/core/agent"
import { type Chat as Row, chatTitle, saveChat, stamp } from "@ponos/db"

import { NotThere, Refusal } from "../answers.ts"
import type { PonosConsole } from "../console.ts"
import type { TurnOutcome } from "../daemon.ts"
import { Channel } from "../hub.ts"
import type { Origin } from "../origin.ts"
import { type Card, merged } from "../touches.ts"
import { type AgUiEvent, isRecord, lastUser, snapshot, Turn, userText } from "./agui.ts"
import { filesBrief, Folder, type KeptFile, prune, shownFile } from "./attachments.ts"
import type { Chats } from "./chats.ts"
import { type Message, message, messagesOf, shownInChat } from "./message.ts"
import { isTitleDue, titleIn, titlePrompt } from "./titling.ts"

/** A family, a full Claude id or an OpenRouter slug: nothing a flag could be mistaken for. */
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]*(\[[0-9a-z]+\])?$/
/** The transcript is the page's scrollback, not the session's memory, which Claude Code keeps whole. */
const KEPT = 200
const LONGEST_NAME = 200

/** A message sent while the workspace was still answering. */
interface Queued {
  id: string
  text: string
  carried: readonly KeptFile[]
  at: string
  /** The names `useChat` gave the run and the message, for the turn to start under them. */
  run: string
  message: string
}

/** Where a session is cut before a message sent again: the session, and the last message kept of it. */
type Cut = readonly [session: string, message: string]

export interface Saying {
  text: string
  attachments?: readonly string[]
  run?: string
  message?: string
  /** Your last message, edited or tried again: it and its answer leave, and this one takes its place. */
  replaces?: string
}

const NOTHING_SAID: TurnOutcome = { ok: false, stopped: true, answer: "", error: "", cost: 0 }

function shownQueued({ at, carried, id, text }: Queued): QueuedMessage {
  return { id, text, at, ...(carried.length > 0 && { attachments: carried.map(shownFile) }) }
}

export class Chat {
  readonly id: string
  title = ""
  /** A person wrote the title: the summary leaves it alone. */
  renamed = false
  /** Empty: the settings', whatever it is when the turn runs. */
  model = ""
  project = ""
  messages: Message[] = []
  queue: Queued[] = []
  /** A turn that ended before its time leaves the queue to whoever chooses between sending it and not. */
  held = false
  /** An answer nobody has read yet: a hint for the list, in memory. */
  unread = false
  /** Where this conversation's files are: named when the first one arrives. */
  folderName = ""

  readonly #chats: Chats
  readonly #console: PonosConsole
  readonly #listeners = new Set<Channel<AgUiEvent>>()
  #created = stamp()
  #session = ""
  #turns = 0
  #cut: Cut | null = null
  #turn: Turn | null = null
  /** Drawn for each turn, so that a stop that comes late cannot reach the next one. */
  #ending: AbortController | null = null
  #touched: Card[] = []
  /** Deleted: nothing it says afterwards is written anywhere. */
  #discarded = false

  constructor(chats: Chats, console: PonosConsole, id: string, row: Row | null = null) {
    this.#chats = chats
    this.#console = console
    this.id = id
    if (!row) return
    const { claude, created, folder, model, project, renamed, title, turns } = row
    this.model = model
    this.project = project
    this.renamed = renamed
    this.title = title
    this.folderName = folder
    this.messages = messagesOf(row)
    this.#created = created || this.#created
    this.#session = claude
    this.#turns = turns
  }

  get busy(): boolean {
    return this.#ending !== null
  }

  /** Something waits and nothing runs, held by no stop: every place is another conversation's. */
  get limited(): boolean {
    return this.queue.length > 0 && !this.busy && !this.held
  }

  /**
   * Nothing runs in it and nothing waits: it can be forgotten and read again. Not a blank one
   * with a model chosen or files dropped in it, which nothing would bring back.
   */
  get idle(): boolean {
    const unsaved = this.messages.length === 0 && (this.model !== "" || this.folderName !== "")
    return !this.busy && this.queue.length === 0 && this.#listeners.size === 0 && !unsaved
  }

  // -- what it says ------------------------------------------------------------------

  state() {
    return {
      ...this.#chats.defaults(),
      id: this.id,
      title: this.title,
      model: this.model,
      model_in_use: this.#chats.modelInUse(this.model),
      project: this.project,
      session_id: this.#session,
      turns: this.#turns,
      busy: this.busy,
      stopping: this.#ending?.signal.aborted ?? false,
      queue: this.queue.map(shownQueued),
      held: this.held,
      limited: this.limited,
      unread: this.unread,
      resume_command: this.#session ? `claude --resume ${this.#session}` : "",
    }
  }

  /** What `useChat` hydrates it from. Never a run to rejoin: its events come on the page's own stream. */
  thread() {
    return { messages: this.#shown(), activeRun: null, interrupts: null }
  }

  #shown() {
    const said = this.messages.map((one, at) => shownInChat(one, this.#nameOf(one, at)))
    if (!this.#turn) return said
    const { message: id, parts } = this.#turn
    const ponos = { role: "workspace", ...(this.#touched.length > 0 && { touches: [...this.#touched] }) }
    return [...said, { id, role: "assistant", parts: [...parts], metadata: { ponos } }]
  }

  #nameOf({ id }: Message, at: number): string {
    return id || `${this.id}-${at}`
  }

  #publish(stage: string, given: Readonly<Record<string, unknown>> = {}): void {
    this.#console.hub.publish("chat", { stage, ...given, id: this.id })
  }

  /** To every page, on the stream each already has open, and to whoever follows this conversation alone. */
  #emit(events: readonly AgUiEvent[]): void {
    for (const event of events) {
      this.#console.hub.publish("agui", { event, thread: this.id })
      for (const channel of this.#listeners) channel.put(event)
    }
  }

  listen(): Channel<AgUiEvent> {
    const channel = new Channel<AgUiEvent>()
    this.#listeners.add(channel)
    return channel
  }

  unlisten(channel: Channel<AgUiEvent>): void {
    channel.close()
    this.#listeners.delete(channel)
  }

  // -- what is kept ------------------------------------------------------------------

  /** Nothing said, nothing to keep: a conversation opened and left again is not one more row. */
  #save(): void {
    if (this.messages.length === 0 || this.#discarded) return
    const { folderName: folder, id, model, project, renamed, title } = this
    const row = { id, title, renamed, model, project, claude: this.#session, turns: this.#turns, folder, created: this.#created }
    saveChat(this.#console.board, row, this.messages.slice(-KEPT))
  }

  rename(given: string) {
    const title = flat(given)
    if (!title) throw new Invalid("a session needs a title")
    this.title = head(title, LONGEST_NAME)
    this.renamed = true
    this.#save()
    this.#publish("renamed")
    return this.state()
  }

  /** Say which project it is about, or none. */
  link(project: string) {
    this.project = head(flat(project), LONGEST_NAME)
    this.#save()
    this.#publish("renamed")
    return this.state()
  }

  /** The model it runs on from the next turn on; "" for the settings'. */
  choose(given: string) {
    const model = trim(given)
    if (model && !MODEL_NAME.test(model)) throw new Invalid(`“${model}” is not a model name`)
    if (isSlug(model) && !this.#console.config.openrouter.key) {
      throw new Invalid("an OpenRouter model needs the OpenRouter key: add it in the settings")
    }
    this.model = model
    this.#save()
    this.#publish("model", { model: this.#chats.modelInUse(model) })
    return this.state()
  }

  /** The answer has been seen, by somebody following this conversation. */
  read() {
    if (this.unread) {
      this.unread = false
      this.#publish("read")
    }
    return this.state()
  }

  // -- what a message carries --------------------------------------------------------

  get #folder(): Folder {
    return new Folder(this.#chats.attachments, this.folderName || "none")
  }

  async attach(name: string, source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, length: number) {
    const { attachment_days, attachment_max_mb } = this.#console.config.web
    prune(this.#chats.attachments, attachment_days)
    if (!this.folderName) {
      this.folderName = randomBytes(8).toString("hex")
      this.#save()
    }
    return shownFile(await this.#folder.save(name, source, length, attachment_max_mb * 1024 * 1024))
  }

  attachment(id: string): KeptFile {
    return this.#folder.find(id)
  }

  detach(id: string) {
    this.#folder.remove(id)
    return { removed: id }
  }

  // -- saying something --------------------------------------------------------------

  /**
   * Say something to the workspace: now, or behind the turn in flight, or once a place is free.
   * All that could refuse it is asked before anything moves: a message whose file is gone is
   * refused whole, rather than sent without what it was about.
   */
  async send({ attachments = [], message: named = "", replaces = "", run = "", text }: Saying) {
    const said = trim(text)
    const carried = attachments.map((id) => this.attachment(id))
    if (!said && carried.length === 0) throw new Invalid("nothing to send")
    const missing = await this.#console.daemon.conversationReady()
    if (missing) throw new Refusal(503, missing)
    if (this.#discarded) throw new NotThere("no such session")
    const model = this.#chats.modelInUse(this.model)
    if (isSlug(model) && !this.#console.config.openrouter.key) {
      throw new Invalid(`${model} runs on OpenRouter, which has no key: pick a Claude model, or add the key in the settings`)
    }
    this.#chats.hold(this)
    if (replaces) this.#rewind(replaces)
    const waiting = { id: randomBytes(6).toString("hex"), text: said, carried, at: stamp(), run, message: named }
    if (this.busy || this.queue.length > 0 || !this.#chats.hasRoom()) {
      this.queue.push(waiting)
      this.#announceQueue()
    } else this.#begin(waiting)
    return this.state()
  }

  /**
   * A run asked for in AG-UI. The conversation is the server's: of the messages the run
   * carries, only the last one the user wrote is new.
   */
  run({ forwardedProps, messages, runId, threadId }: RunAsked) {
    // Refused rather than said in the wrong place.
    if (threadId && threadId !== this.id) throw new Refusal(409, "this run is for another conversation — reload the page")
    const asked = lastUser(messages)
    const { attachments, replaces } = isRecord(forwardedProps) ? forwardedProps : {}
    return this.send({
      text: userText(asked),
      attachments: Array.isArray(attachments) ? attachments.map(String) : [],
      run: runId,
      message: typeof asked["id"] === "string" ? asked["id"] : "",
      replaces: typeof replaces === "string" ? replaces : "",
    })
  }

  /**
   * Take your last message back, and what answered it. Only the last one, and only between
   * turns: an earlier one has answers built on it. The session is not rewritten: Claude Code
   * cuts a copy of it before the message, so that the turn that takes its place does not
   * remember it. One that never reached the session needs no cut; the first, a session of its own.
   */
  #rewind(replaces: string): void {
    if (this.busy || this.queue.length > 0) throw new Invalid("wait for the turn in flight to end before sending a message again")
    const at = this.messages.findLastIndex(({ role }) => role === "you")
    const taken = this.messages[at]
    if (!taken || this.#nameOf(taken, at) !== replaces) throw new Invalid("only your last message can be sent again")
    if (this.messages.length > at + 1) this.#turns = Math.max(0, this.#turns - 1)
    this.messages = this.messages.slice(0, at)
    if (at === 0) {
      this.#session = ""
      this.#cut = null
      if (!this.renamed) this.title = ""
      return
    }
    const base = this.#cut?.[0] ?? this.#session
    const found = base ? cutBefore(base, taken.text, this.#console.machine) : null
    if (found) this.#cut = [base, found]
    else if (found === "") {
      this.#session = ""
      this.#cut = null
    }
  }

  // -- the queue ---------------------------------------------------------------------

  #announceQueue(): void {
    this.#publish("queue", { queue: this.queue.map(shownQueued), held: this.held, limited: this.limited })
  }

  /** Start the next waiting message, once nothing runs here and a place is free. */
  advance(): void {
    if (this.busy || this.held || this.#discarded || !this.#chats.hasRoom()) return
    const next = this.queue.shift()
    if (!next) return
    // Off the list before it is said in the transcript: the page must not show it twice.
    this.#announceQueue()
    this.#begin(next)
  }

  #waiting(id: string): Queued {
    const found = this.queue.find((one) => one.id === id)
    // Sent already, or taken back from another tab.
    if (!found) throw new NotThere("no such waiting message")
    return found
  }

  unqueue(id: string) {
    const gone = this.#waiting(id)
    this.queue = this.queue.filter((one) => one !== gone)
    if (this.queue.length === 0) this.held = false
    this.#announceQueue()
    return this.state()
  }

  amend(id: string, given: string) {
    const [waiting, text] = [this.#waiting(id), trim(given)]
    if (!text && waiting.carried.length === 0) throw new Invalid("nothing to send")
    waiting.text = text
    this.#announceQueue()
    return this.state()
  }

  /** Send what waits, after a turn that ended before its time. */
  release() {
    this.held = false
    this.#chats.advance()
    this.#announceQueue()
    return this.state()
  }

  discard() {
    this.queue = []
    this.held = false
    this.#announceQueue()
    return this.state()
  }

  /** It is being deleted: its turn ended, its queue dropped, and nothing more written. */
  forget(): void {
    this.#discarded = true
    this.queue = []
    this.held = false
    this.#ending?.abort()
  }

  /** Interrupt the turn in flight. Asking twice, or too late, is no error: the turn does not wait for the click. */
  stop() {
    if (this.#ending && !this.#ending.signal.aborted) {
      this.#ending.abort()
      this.#publish("stopping")
    }
    return this.state()
  }

  // -- one turn ----------------------------------------------------------------------

  #begin({ carried, message: named, run, text }: Queued): void {
    const ending = new AbortController()
    this.#ending = ending
    this.unread = false
    const cut = this.#cut
    this.#cut = null
    const first = !this.#session && !cut
    if (first || cut) this.#session = randomUUID()
    const attachments: Attachment[] = carried.map(shownFile)
    this.messages.push(message("you", text, { attachments, id: named || `you-${randomBytes(8).toString("hex")}` }))
    this.title ||= chatTitle(text) || (attachments[0]?.name ?? "")
    this.#save()
    this.#publish("sent", { text, attachments, session_id: this.#session })
    // The conversation first: every page has the message before the first word of its answer.
    this.#emit([snapshot(this.#shown())])
    const turn = new Turn(this.id, run)
    this.#turn = turn
    this.#touched = []
    this.#emit(turn.started())
    void this.#answer({ text, carried, first, cut, turn, stop: ending.signal })
  }

  async #answer({ carried, cut, first, stop, text, turn }: Answering): Promise<void> {
    const started = performance.now()
    const took = () => round((performance.now() - started) / 100) / 10
    try {
      const outcome = await this.#asked({ carried, cut, first, stop, text, turn })
      if (outcome.stopped) this.#stopped(outcome, { cut, first, turn, seconds: took() })
      else this.#concluded(outcome, { cut, turn, seconds: took() })
    } catch (error) {
      this.#failed(error instanceof Error ? error : new Error(String(error)), { cut, turn })
    }
    // Its own queue first, then whatever waits for a place in the other conversations.
    this.#chats.advance()
  }

  /** The session, run by the daemon with a key of its own to this console for as long as it lasts. */
  async #asked({ carried, cut, first, stop, text, turn }: Answering): Promise<TurnOutcome> {
    const { daemon, machine } = this.#console
    // Taking frames from a video is seconds of ffmpeg: the page has been told by now.
    const files = await filesBrief(carried, machine.environment["PATH"])
    if (stop.aborted) return NOTHING_SAID
    const key = this.#chats.lendKey(this.id)
    try {
      const asked = {
        chat: this.id,
        session: this.#session,
        resume: !first && !cut,
        fork: cut,
        model: this.#chats.modelInUse(this.model),
        project: this.project,
        message: [text, files].filter(Boolean).join("\n\n"),
        address: this.#chats.address,
        servers: key.servers,
      }
      return await daemon.converse(asked, { stop, heard: (event) => this.#heard(turn, event) })
    } finally {
      key.takeBack()
    }
  }

  #heard(turn: Turn, event: Readonly<Record<string, unknown>>): void {
    this.#emit(turn.read(event))
    for (const { detail, label, said } of describeEvent(event)) this.#publish("step", { label, detail, said })
  }

  /** The turn is over. Written before it is said: whoever waits for the end finds the transcript saved. */
  #settle(last: Message, events: readonly AgUiEvent[]): void {
    this.messages.push(last)
    this.#save()
    this.#turn = null
    this.#ending = null
    this.unread = true
    this.#emit(events)
    this.#emit([snapshot(this.#shown())])
  }

  #left({ message: id, parts }: Turn) {
    return { id, parts, touches: this.#touched }
  }

  #concluded({ answer, cost, error, ok }: TurnOutcome, { cut, seconds, turn }: Ended & { seconds: number }): void {
    const last = ok ? turn.concluded(answer) : []
    if (!ok) this.#unforked(cut)
    this.#turns += 1
    const [text, dollars] = [answer || error || "(no answer)", round(cost * 10_000) / 10_000]
    this.#settle(message(ok ? "workspace" : "error", text, { ...this.#left(turn), seconds, cost: dollars }), [...last, ...turn.finished()])
    this.#publish("answer", { text, ok, cost_usd: dollars, seconds, session_id: this.#session })
    if (!this.renamed && isTitleDue(this.#turns)) void this.#retitle()
  }

  #failed(error: Error, { cut, turn }: Ended): void {
    if (!(error instanceof Refusal)) this.#console.journal("console: the turn failed", error)
    this.#unforked(cut)
    this.held = this.queue.length > 0
    this.#settle(message("error", error.message, this.#left(turn)), turn.failed(error.message))
    this.#publish("failed", { text: error.message })
    if (this.held) this.#announceQueue()
  }

  /**
   * A turn you ended: what it had said is kept, and so is the session. Unless Claude Code never
   * wrote its first line: its identifier answers to nothing, and the next message starts afresh.
   */
  #stopped({ answer }: TurnOutcome, { cut, first, seconds, turn }: Ended & { first: boolean; seconds: number }): void {
    if (first && !isFiled(this.#session, this.#console.machine)) this.#session = ""
    else {
      this.#unforked(cut)
      this.#turns += 1
    }
    this.held = this.queue.length > 0
    this.#settle(message("stopped", answer, { ...this.#left(turn), seconds }), turn.finished({ stopped: true }))
    this.#publish("stopped", { text: answer, seconds, session_id: this.#session })
    if (this.held) this.#announceQueue()
  }

  /** A cut copy Claude Code never wrote: back to the session it was cut from, cut at the next turn. */
  #unforked(cut: Cut | null): void {
    if (!cut || isFiled(this.#session, this.#console.machine)) return
    this.#session = cut[0]
    this.#cut = cut
  }

  /** Have the title summarised. The answer is out already: a failure is a line of the journal. */
  async #retitle(): Promise<void> {
    try {
      const title = titleIn(await this.#console.daemon.titleFor(this.id, titlePrompt(this.messages)))
      // Renamed by hand while the model thought: the person wins.
      if (!title || this.renamed || this.#discarded || title === this.title) return
      this.title = title
      this.#save()
      this.#publish("renamed")
    } catch (error) {
      this.#console.journal("console: the title could not be summarised", error instanceof Error ? error : undefined)
    }
  }

  // -- what it touched ---------------------------------------------------------------

  /** A write the board took, when it is this conversation's: it says so, or its turn called the tool that made it. */
  touch(card: Card, { chat, tool }: Origin): void {
    if (!this.#turn) return
    if (chat ? chat === this.id : tool && this.#turn.called(tool)) merged(this.#touched, card)
  }
}

interface Ended {
  cut: Cut | null
  turn: Turn
}
interface Answering extends Ended {
  text: string
  carried: readonly KeptFile[]
  first: boolean
  stop: AbortSignal
}

export interface RunAsked {
  threadId: string
  runId: string
  messages: readonly unknown[]
  forwardedProps?: unknown
}
