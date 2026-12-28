/**
 * A conversation with the workspace — the cases of `test_web_console.py`: what a message
 * carries, the queue, the Stop, the places, the message said again, the title, the cards.
 * The session is the daemon's, here a function that says what it was asked.
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"

import { type Config, Http } from "@ponos/core/agent"
import { loadChat, recentChatModels } from "@ponos/db"
import { expect, onTestFinished, test, vi } from "vitest"

import type { Chat } from "../src/server/chat/chat.ts"
import type { Hearing, TurnAsked, TurnOutcome } from "../src/server/daemon.ts"
import type { Card } from "../src/server/touches.ts"
import { KEY, serving } from "./serving.ts"
import { ask } from "./support.ts"

const SAID: TurnOutcome = { ok: true, stopped: false, answer: "seen", error: "", cost: 0 }
const HALFWAY: TurnOutcome = { ok: false, stopped: true, answer: "halfway", error: "stopped", cost: 0 }

type Play = (asked: TurnAsked, hearing: Hearing) => Promise<TurnOutcome>

/** A gate somebody opens. */
function gate() {
  const { promise: opened, resolve: open } = Promise.withResolvers<void>()
  return { open, opened }
}

/** A turn that lasts until its own Stop, or until its gate is opened. */
function heldOpen(gates: Record<string, ReturnType<typeof gate>> = {}): Play {
  return ({ message }, { stop }) =>
    new Promise((over) => {
      if (stop.aborted) over(HALFWAY)
      stop.addEventListener("abort", () => over(HALFWAY))
      void gates[message.split("\n").at(-1) ?? ""]?.opened.then(() => over({ ...SAID, answer: "done" }))
    })
}

interface Options {
  web?: Partial<Config["web"]>
  key?: string
  play?: Play
  title?: (prompt: string) => Promise<string>
  http?: Http
  ready?: () => string
}

/** The console with a workspace that answers, and what it was asked and said. */
async function talking({ key = "", web = {}, play = async () => SAID, ready = () => "", title = async () => "", ...options }: Options = {}) {
  const turns: TurnAsked[] = []
  const titles: string[] = []
  const now = { play }
  /** Claude Code writes the first line of a session as it starts: unless a case says it did not. */
  const filing = { on: true }
  const site = await serving({
    ...options,
    said: {
      conversationReady: async () => ready(),
      converse: (asked, hearing) => {
        turns.push(asked)
        if (filing.on) filed(asked.session)
        return now.play(asked, hearing)
      },
      titleFor: (_chat, prompt) => {
        titles.push(prompt)
        return title(prompt)
      },
    },
  })
  /** What no file says, and the key OpenRouter is given. */
  const settings = { web, key }
  const read = site.console.config
  vi.spyOn(site.console, "config", "get").mockImplementation(() => ({
    ...read,
    web: { ...read.web, ...settings.web },
    openrouter: { ...read.openrouter, key: settings.key },
  }))
  const projects = join(site.at.environment["HOME"] ?? "", ".claude", "projects", "-work")
  mkdirSync(projects, { recursive: true })
  /** A session's transcript: each prompt, what a tool answered, an answer and the CLI's own bookkeeping. */
  const filed = (session: string, ...prompts: string[]) => {
    const lines = prompts.flatMap((content, n) => [
      { type: "user", uuid: `u${n}`, parentUuid: n ? `s${n - 1}` : null, message: { role: "user", content } },
      { type: "user", uuid: `r${n}`, parentUuid: `u${n}`, message: { content: [{ type: "tool_result", tool_use_id: "t", content: "ok" }] } },
      { type: "assistant", uuid: `a${n}`, parentUuid: `r${n}`, message: {} },
      { type: "system", uuid: `s${n}`, parentUuid: `a${n}` },
    ])
    writeFileSync(join(projects, `${session}.jsonl`), lines.map((line) => JSON.stringify(line)).join("\n"))
  }
  const said = vi.spyOn(site.console.hub, "publish")
  const events = (kind: string) => said.mock.calls.flatMap(([one, payload]) => (one === kind ? [payload ?? {}] : []))
  const { chats } = site.console
  const chat = chats.create()
  return { ...site, chat, chats, events, filed, filing, now, settings, titles, turns, stages: () => events("chat").map(({ stage }) => stage) }
}

const settled = (chat: Chat) => expect.poll(() => chat.busy, { timeout: 5000 }).toBe(false)
const words = (chat: Chat) => chat.messages.map(({ role, text }) => [role, text])

async function say(chat: Chat, text: string, attachments: string[] = []): Promise<void> {
  await chat.send({ text, attachments })
  await settled(chat)
}

const again = async (chat: Chat, text: string, replaces: string) => {
  await chat.run({ threadId: chat.id, runId: "", messages: [{ id: "m-new", role: "user", content: text }], forwardedProps: { replaces } })
  await settled(chat)
}

const lastId = (chat: Chat, at: number) => chat.messages.at(at)?.id ?? ""
const bytes = (text: string) => [Buffer.from(text)]

// -- what a message carries ------------------------------------------------------------

test("a message of words alone reaches the session as it was typed", async () => {
  const { chat, turns } = await talking()
  await say(chat, "what is on the board?")
  expect(turns).toMatchObject([{ chat: chat.id, message: "what is on the board?", resume: false, fork: null, project: "" }])
  expect(chat.messages[0]).toMatchObject({ role: "you", text: "what is on the board?" })
  expect(chat.messages[0], "no files, no empty list").not.toHaveProperty("attachments")
  await expect(chat.send({ text: "  " })).rejects.toThrow("nothing to send")
})

test("a message nobody could answer is refused before anything is kept", async () => {
  const missing = { why: "claude not found in PATH" }
  const { chat, chats, post } = await talking({ ready: () => missing.why })
  expect(await post(`/api/chat/${chat.id}`, { text: "hello" })).toMatchObject({ status: 503, body: { error: missing.why } })
  expect([chat.messages, chats.sessions("")]).toEqual([[], []])
  missing.why = ""
  expect((await post(`/api/chat/${chat.id}`, { text: "hello" })).status).toBe(200)
})

test("with no daemon at all, a message is not taken either", async () => {
  const { console: held, post } = await serving({ alone: true })
  const chat = held.chats.create()
  expect((await post(`/api/chat/${chat.id}`, { text: "hello" })).status).toBe(503)
  expect(chat.messages).toEqual([])
})

test("an image travels as a path the session reads", async () => {
  const { chat, events, turns } = await talking()
  const kept = await chat.attach("capture d'écran.png", bytes("\x89PNG"), 5)
  expect(kept).toMatchObject({ kind: "image", type: "image/png", size: 5 })
  const { path } = chat.attachment(kept.id)
  await say(chat, "what is wrong on this screen?", [kept.id])
  expect(turns[0]?.message).toContain(path)
  expect(turns[0]?.message).toContain("Read tool")
  expect(chat.messages[0]?.attachments).toMatchObject([{ id: kept.id }])
  expect(events("chat").find(({ stage }) => stage === "sent"), "the other tab draws it too").toMatchObject({ attachments: [{ name: kept.name }] })
})

test("a document goes with or without words", async () => {
  const { chat, turns } = await talking()
  const spec = await chat.attach("spec.pdf", bytes("%PDF"), 4)
  const sheet = await chat.attach("../../etc/budget.xlsx", bytes("PK"), 2)
  expect(sheet.name, "only the last component of a name is kept").toBe("budget.xlsx")
  await say(chat, "", [spec.id, sheet.id])
  for (const told of ["spec.pdf", "A PDF", "budget.xlsx", "Office file"]) expect(turns[0]?.message).toContain(told)
  expect(chat.title, "named after its file, for want of words").toBe("spec.pdf")
})

test("a file past the limit, of the wrong kind or gone is refused with a reason", async () => {
  const { chat } = await talking({ web: { attachment_max_mb: 1 } })
  await expect(chat.attach("film.mov", [], 2 * 1024 * 1024)).rejects.toThrow(/2 MB.*web\.attachment_max_mb/)
  for (const name of ["page.html", "logo.svg", "script"]) await expect(chat.attach(name, bytes("<x>"), 3)).rejects.toThrow("not a kind of file")
  await expect(chat.send({ text: "look", attachments: ["0123456789ab"] })).rejects.toThrow("no such attachment")
  expect(chat.messages, "refused whole").toEqual([])
})

test("a new conversation leaves the old one its files until it is deleted", async () => {
  const { at, chat, chats } = await talking()
  await say(chat, "look at this")
  const first = await chat.attach("a.png", bytes("png"), 3)
  const folder = join(at.state, "web", "attachments", chat.folderName)
  const other = chats.create()
  expect(existsSync(folder)).toBe(true)
  expect(() => other.attachment(first.id), "it does not read the other one's files").toThrow("no such attachment")
  const second = await other.attach("b.png", bytes("png"), 3)
  expect(other.folderName).not.toBe(chat.folderName)
  expect(other.attachment(second.id).name).toBe("b.png")
  chats.delete(chat.id)
  expect(existsSync(folder)).toBe(false)
  expect(chats.sessions(""), "the new one has said nothing yet").toEqual([])
})

test("a file is sent as a raw body, and served back sandboxed", async () => {
  const { address, chat, post } = await talking({ web: { attachment_max_mb: 1 } })
  const send = (name: string, body: Uint8Array, headers = {}) =>
    ask(address, "POST", `/api/chat/${chat.id}/attachments?name=${name}`, { headers: { ...KEY, "Content-Type": "image/png", ...headers }, body })
  expect((await send("a.png", Buffer.from("png"), { "X-Ponos": "" })).status, "a page elsewhere cannot drop a file here").toBe(403)
  const { body, status } = await send("a.png", Buffer.from("\x89PNG", "latin1"))
  expect([status, body]).toMatchObject([200, { kind: "image" }])
  expect(await send("big.png", Buffer.alloc(1024 * 1024 + 1))).toMatchObject({ status: 413, body: { error: expect.stringContaining("attachment_max_mb") } })
  const { id } = body as { id: string }
  const served = await ask(address, "GET", `/api/chat/attachments/${id}`, { headers: KEY })
  expect(served.headers).toMatchObject({ "content-type": "image/png", "content-security-policy": expect.stringContaining("sandbox") })
  expect((await post(`/api/chat/${chat.id}/attachments/${id}/remove`)).status).toBe(200)
  expect((await ask(address, "GET", `/api/chat/attachments/${id}`, { headers: KEY })).status).toBe(404)
})

// -- the list, the model ---------------------------------------------------------------

test("conversations are listed, reopened, renamed and searched", async () => {
  const { chat, chats, turns } = await talking()
  await say(chat, "How do I rotate the console token?\nSecond line")
  expect(chat.title).toBe("How do I rotate the console token?")
  const second = chats.create()
  await say(second, "Draft the release notes")
  const listed = (query = "") => chats.sessions(query).map(({ id }) => id)
  expect(listed()).toEqual([second.id, chat.id])
  expect(chats.sessions("console")).toMatchObject([{ id: chat.id, matched: "title" }])
  expect(chats.sessions("seen")[0]?.matched, "the answers are searched too").toBe("content")
  expect(listed("100%"), "a wildcard is a character").toEqual([])
  chat.rename("  Token   rotation ")
  expect(chats.sessions("rotation")[0]?.title).toBe("Token rotation")
  chat.link(" Website ")
  expect(chats.sessions("website")[0]?.project, "found by its project too").toBe("Website")
  await say(chat, "and then?")
  expect(turns.at(-1), "the session is resumed").toMatchObject({ resume: true, message: "and then?", project: "Website" })
  expect(chat.state()).toMatchObject({ turns: 2, resume_command: `claude --resume ${turns[0]?.session}` })
  expect(() => chats.known("0123456789ab")).toThrow("no such session")
  chats.delete(chat.id)
  expect(listed()).toEqual([second.id])
  expect(() => chats.known(chat.id)).toThrow("no such session")
})

test("a name the server forgot is a blank conversation to carry on in", async () => {
  const { address, chats, post } = await talking()
  expect(chats.get("0123456789ab").messages).toEqual([])
  expect((await post("/api/chat/0123456789ab", { text: "hello" })).status).toBe(200)
  expect((await ask(address, "GET", "/api/chat/not-a-name", { headers: KEY })).status, "not any string is one").toBe(404)
})

test("a conversation keeps its model, and the settings name the default", async () => {
  const { chat, chats } = await talking({ web: { chat_model: "haiku" } })
  expect(chat.state().model_in_use).toBe("haiku")
  expect(chat.choose("opus")).toMatchObject({ model: "opus", model_in_use: "opus" })
  await say(chat, "hello")
  const other = chats.create(chat.id)
  expect(other.state().model_in_use, "a new session keeps the model that was chosen").toBe("opus")
  other.choose("sonnet")
  expect(chat.state().model_in_use).toBe("opus")
  expect(chat.choose("").model_in_use).toBe("haiku")
  for (const refused of ["openai/gpt-5", "--dangerous", "a b"]) expect(() => chat.choose(refused)).toThrow()
  const { claude, openrouter } = await chats.models("")
  expect(claude.map(({ id }) => id)).toEqual(["opus", "sonnet", "haiku", "fable"])
  expect(openrouter).toEqual({ configured: false, models: [], error: "" })
})

test("a model of OpenRouter is asked for as it is, and refused once its key is gone", async () => {
  const { chat, chats, console: held, settings, turns } = await talking({ key: "sk-or-test" })
  chat.choose("deepseek/deepseek-r1")
  await say(chat, "hello")
  expect(turns.at(-1)?.model).toBe("deepseek/deepseek-r1")
  expect(recentChatModels(held.board)).toEqual(["deepseek/deepseek-r1"])
  settings.key = ""
  await expect(chat.send({ text: "again" })).rejects.toThrow("runs on OpenRouter, which has no key")
  expect(chats.sessions("")).toHaveLength(1)
})

test("the catalogue is offered once there is a key, and a failure is said", async () => {
  const answers = [new Response("nope"), Response.json({ data: [{ id: "a/b", name: "A: B", pricing: { prompt: "0.000003" }, supported_parameters: ["tools"] }] })]
  const http = new Http({ fetch: async () => answers.shift() ?? new Response("", { status: 500 }) })
  const { chats } = await talking({ http, key: "k" })
  expect((await chats.models("")).openrouter).toMatchObject({ configured: true, models: [], error: expect.stringContaining("not JSON") })
  expect((await chats.models("")).openrouter).toMatchObject({ error: "", models: [{ id: "a/b", input: 3, tools: true }] })
})

// -- the dictation ---------------------------------------------------------------------

test("dictation without a key says what is missing", async () => {
  const { address, chat } = await talking()
  expect(chat.state().dictation).toMatchObject({ ready: false, why: expect.stringContaining("OpenRouter key") })
  const said = await ask(address, "POST", "/api/chat/transcribe?lang=fr", { headers: { ...KEY, "Content-Type": "audio/webm" }, body: Buffer.from("audio") })
  expect(said).toMatchObject({ status: 503, body: { error: expect.stringContaining("openrouter.key") } })
})

test("dictation is sent to OpenRouter in the language asked for", async () => {
  const received: { url: string; auth: string | null; body: unknown }[] = []
  const fetch = async (asked: Request) => {
    received.push({ url: asked.url, auth: asked.headers.get("Authorization"), body: await asked.json() })
    return Response.json({ text: " Bonjour la machine. " })
  }
  const { address, chat } = await talking({ http: new Http({ fetch }), key: "sk-or-test" })
  expect(chat.state().dictation).toMatchObject({ ready: true, why: "" })
  const recording = { headers: { ...KEY, "Content-Type": "audio/webm;codecs=opus" }, body: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]) }
  const said = await ask(address, "POST", "/api/chat/transcribe?lang=fr-FR", recording)
  expect(said).toMatchObject({ status: 200, body: { text: "Bonjour la machine.", language: "fr" } })
  expect(received).toMatchObject([
    {
      url: "https://openrouter.ai/api/v1/audio/transcriptions",
      auth: "Bearer sk-or-test",
      body: { model: "openai/whisper-1", language: "fr", input_audio: { format: "webm", data: "GkXfow==" } },
    },
  ])
})

// -- Stop, and the queue ---------------------------------------------------------------

test("a stopped turn is kept, and the conversation carries on", async () => {
  const { chat, chats, console: held, stages, turns } = await talking({ play: heldOpen() })
  expect(chat.stop().busy, "nothing to stop is not an error").toBe(false)
  await chat.send({ text: "rewrite everything" })
  await expect.poll(() => turns.length).toBe(1)
  expect(chat.stop()).toMatchObject({ busy: true, stopping: true })
  chat.stop()
  await settled(chat)
  expect(stages().filter((stage) => stage === "stopping"), "the double click").toHaveLength(1)
  expect(stages().at(-1)).toBe("stopped")
  expect(words(chat).at(-1)).toEqual(["stopped", "halfway"])
  const { session } = turns.at(-1) ?? {}
  await chat.send({ text: "only the README, then" })
  await expect.poll(() => turns.length).toBe(2)
  expect(turns.at(-1)).toMatchObject({ resume: true, session })
  chat.stop()
  await settled(chat)
  const kept = loadChat(held.board, chat.id)
  expect(JSON.parse(kept?.messages ?? "[]").at(-1)).toMatchObject({ role: "stopped", text: "halfway" })
  expect(chats.sessions("")[0]).toMatchObject({ busy: false, unread: true })
})

test("a first turn stopped before it was filed starts afresh", async () => {
  const { chat, filing, turns } = await talking({ play: heldOpen() })
  filing.on = false
  for (const text of ["hello", "hello again"]) {
    const before = turns.length
    await chat.send({ text })
    await expect.poll(() => turns.length).toBe(before + 1)
    chat.stop()
    await settled(chat)
    expect(chat.state().session_id, "nothing to resume").toBe("")
  }
  expect(turns.map(({ resume }) => resume), "a fresh session, not a stranger resumed").toEqual([false, false])
})

test("messages sent during a turn wait, and are sent in order after it", async () => {
  const first = gate()
  const { chat, stages, turns } = await talking({ play: async ({ message }) => (message === "the first part" ? first.opened.then(() => SAID) : SAID) })
  await chat.send({ text: "the first part" })
  await chat.send({ text: "one more thing" })
  const { queue } = await chat.send({ text: "and another" })
  expect(queue.map(({ text }) => text)).toEqual(["one more thing", "and another"])
  expect(words(chat)).toEqual([["you", "the first part"]])
  chat.amend(queue[0]?.id ?? "", "one more thing, reworded")
  expect(() => chat.amend(queue[0]?.id ?? "", " ")).toThrow("nothing to send")
  chat.unqueue(queue[1]?.id ?? "")
  await chat.send({ text: "and the last" })
  first.open()
  await expect.poll(() => chat.messages.length).toBe(6)
  expect(turns.map(({ message }) => message)).toEqual(["the first part", "one more thing, reworded", "and the last"])
  expect(chat.messages.map(({ role }) => role)).toEqual(["you", "workspace", "you", "workspace", "you", "workspace"])
  expect(stages()).toContain("queue")
})

test("a Stop holds the queue until it is sent or thrown away", async () => {
  const { chat, turns } = await talking({ play: heldOpen() })
  await chat.send({ text: "rewrite everything" })
  await chat.send({ text: "and the tests" })
  await expect.poll(() => turns.length).toBe(1)
  chat.stop()
  await settled(chat)
  expect(chat.state()).toMatchObject({ held: true, limited: false, queue: [{ text: "and the tests" }] })
  expect(turns, "nothing is sent on its own").toHaveLength(1)
  expect(chat.release()).toMatchObject({ held: false, queue: [], busy: true })
  await expect.poll(() => turns.at(-1)?.message).toBe("and the tests")
  await chat.send({ text: "one for the bin" })
  chat.stop()
  await settled(chat)
  expect(chat.discard()).toMatchObject({ queue: [], held: false })
  expect(turns).toHaveLength(2)
  expect(() => chat.unqueue("0123456789ab")).toThrow("no such waiting message")
})

test("a turn that could not be taken says why, and holds what waited behind it", async () => {
  const first = gate()
  const { chat, stages } = await talking({ play: () => first.opened.then(() => Promise.reject(new Error("the disk is full"))) })
  await chat.send({ text: "one" })
  await chat.send({ text: "two" })
  first.open()
  await settled(chat)
  expect(words(chat)).toEqual([["you", "one"], ["error", "the disk is full"]])
  expect(chat.state()).toMatchObject({ held: true, queue: [{ text: "two" }] })
  expect(stages()).toContain("failed")
})

// -- several conversations at once -----------------------------------------------------

test("two conversations answer at once, and a Stop reaches only its own", async () => {
  const bravo = gate()
  const { chat, chats, events, turns } = await talking({ play: heldOpen({ bravo }) })
  const second = chats.create()
  await chat.send({ text: "alpha" })
  await second.send({ text: "bravo" })
  await expect.poll(() => turns.length).toBe(2)
  expect(chats.running).toBe(2)
  expect(chats.sessions("").map(({ busy }) => busy)).toEqual([true, true])
  second.rename("Bravo")
  expect(chats.get(second.id)).toBe(second)
  chat.stop()
  await settled(chat)
  expect(second.busy, "Stop on one does not stop the other").toBe(true)
  bravo.open()
  await settled(second)
  expect(words(second).at(-1)).toEqual(["workspace", "done"])
  expect([chat.unread, second.unread]).toEqual([true, true])
  expect(second.read().unread).toBe(false)
  expect(new Set(events("chat").map(({ id }) => id)), "each event says whose").toEqual(new Set([chat.id, second.id]))
})

test("a turn past the limit waits in its conversation for a place", async () => {
  const [one, two, three] = [gate(), gate(), gate()]
  const { chat, chats, turns } = await talking({ web: { chat_max_turns: 2 }, play: heldOpen({ one, two, three }) })
  const [second, third] = [chats.create(), chats.create()]
  await chat.send({ text: "one" })
  await second.send({ text: "two" })
  // Held through the turns of the others, though it has said nothing yet.
  expect(await third.send({ text: "three" })).toMatchObject({ busy: false, limited: true, running: 2, limit: 2, queue: [{ text: "three" }] })
  await expect.poll(() => turns.length).toBe(2)
  one.open()
  await expect.poll(() => third.busy).toBe(true)
  expect(third.state()).toMatchObject({ limited: false, queue: [] })
  two.open()
  three.open()
  await settled(second)
  await settled(third)
  expect(third.messages.map(({ role }) => role)).toEqual(["you", "workspace"])
})

test("a conversation deleted while it answers is stopped and never written back", async () => {
  const { chat, chats, console: held, turns } = await talking({ play: heldOpen() })
  const other = chats.create()
  await chat.send({ text: "doomed" })
  await other.send({ text: "kept" })
  await expect.poll(() => turns.length).toBe(2)
  chats.delete(chat.id)
  await settled(chat)
  expect(other.busy).toBe(true)
  expect(chats.sessions("").map(({ id }) => id)).toEqual([other.id])
  expect(loadChat(held.board, chat.id)).toBeNull()
  other.stop()
  await settled(other)
})

test("a daemon that dies while it answers costs the turn, not the console", async () => {
  const { at, console: held, post } = await serving({ alone: true })
  const dying = createServer((asking, answering) => {
    asking.resume()
    if (asking.url !== "/chat/turn") return void answering.end('{"missing": ""}')
    answering.writeHead(200)
    const said = { type: "assistant", message: { content: [{ type: "text", text: "Looking." }] } }
    // Killed: its last line cut, and the connection with it.
    answering.write(`${JSON.stringify({ event: said })}\n{"eve`, () => setTimeout(() => asking.socket.destroy(), 20))
  })
  await new Promise<void>((ready) => dying.listen(join(at.state, "daemon.sock"), ready))
  onTestFinished(() => void dying.close())
  const chat = held.chats.create()
  expect((await post(`/api/chat/${chat.id}`, { text: "look" })).status).toBe(200)
  await settled(chat)
  expect(chat.messages.at(-1)).toMatchObject({ role: "error", text: expect.stringContaining("the daemon stopped"), parts: [{ content: "Looking." }] })
  expect([held.oauth.clients(), existsSync(join(at.state, "web", `chat-${chat.id}.mcp.json`))], "its key is taken back all the same").toEqual([[], false])
})

// -- in AG-UI --------------------------------------------------------------------------

/** It says a sentence, calls a tool, and answers. */
const speaking: Play = async (_asked, { heard }) => {
  const tool = { type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "ls" } }
  heard({ type: "assistant", message: { content: [{ type: "text", text: "I read the board." }, tool] } })
  heard({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "board.md" }] } })
  heard({ type: "assistant", message: { content: [{ type: "text", text: "13." }] } })
  return { ...SAID, answer: "13.", cost: 0.0123 }
}

test("a turn is streamed in AG-UI, and kept with what it streamed", async () => {
  const { chat, chats, events } = await talking({ play: speaking })
  const parts = [{ type: "text", content: "count" }]
  await chat.run({ threadId: chat.id, runId: "run-1", messages: [{ id: "msg-1", role: "user", parts }] })
  await settled(chat)
  const streamed = events("agui").map(({ event }) => event as { type: string; messages?: unknown[] })
  const kinds = streamed.map(({ type }) => type)
  expect(kinds.slice(0, 2)).toEqual(["MESSAGES_SNAPSHOT", "RUN_STARTED"])
  expect(kinds.slice(-2)).toEqual(["RUN_FINISHED", "MESSAGES_SNAPSHOT"])
  expect(streamed[0]?.messages).toMatchObject([{ id: "msg-1", role: "user" }])
  expect(streamed[1]).toMatchObject({ runId: "run-1", threadId: chat.id })
  const last = streamed.at(-1)?.messages
  expect(last?.at(-1)).toMatchObject({
    role: "assistant",
    parts: [{ type: "text" }, { type: "tool-call" }, { type: "tool-result" }, { type: "text" }],
    metadata: { ponos: { role: "workspace", cost: 0.0123 } },
  })
  expect(chat.thread()).toEqual({ messages: last, activeRun: null, interrupts: null })
  expect(chats.create().thread().messages, "another one has its own").toEqual([])
})

test("a conversation read back from its row is drawn as it was", async () => {
  const { chat, console: held } = await talking({ play: speaking })
  await say(chat, "count")
  const Same = chat.constructor as typeof Chat
  const reread = new Same(held.chats, held, chat.id, loadChat(held.board, chat.id))
  expect(reread.thread()).toEqual(chat.thread())
  expect(reread.state()).toMatchObject({ turns: 1, session_id: chat.state().session_id, title: "count" })
})

test("a run for another conversation, or without words, is refused", async () => {
  const { chat, events, post, turns } = await talking()
  const message = { id: "m", role: "user", content: "hello" }
  const run = (body: object) => post(`/api/chat/${chat.id}/agui`, body)
  expect((await run({ threadId: "someone-else", messages: [message] })).status).toBe(409)
  expect((await run({ threadId: chat.id, messages: [{ role: "assistant", content: "hi" }] })).status).toBe(400)
  expect([turns, events("agui")]).toEqual([[], []])
})

test("a conversation from before parts is drawn from its words", async () => {
  const { chat } = await talking()
  const said = [["you", "how many?"], ["workspace", "13."], ["error", "claude not found in PATH"], ["stopped", ""]] as const
  chat.messages = said.map(([role, text]) => ({ role, text, at: "" }))
  expect(chat.thread().messages).toMatchObject([
    { id: `${chat.id}-0`, parts: [{ type: "text", content: "how many?" }] },
    { id: `${chat.id}-1`, parts: [{ type: "text", content: "13." }] },
    { id: `${chat.id}-2`, parts: [], metadata: { ponos: { error: "claude not found in PATH" } } },
    { id: `${chat.id}-3`, parts: [], metadata: { ponos: { role: "stopped" } } },
  ])
})

test("another AG-UI client is answered the run itself, as server-sent events", async () => {
  const { address, chat } = await talking({ play: speaking })
  const body = { threadId: chat.id, messages: [{ role: "user", content: "count" }] }
  const answer = await ask(address, "POST", `/api/chat/${chat.id}/agui`, { headers: { ...KEY, Accept: "text/event-stream" }, body })
  expect([answer.status, answer.headers["content-type"]]).toEqual([200, "text/event-stream; charset=utf-8"])
  const kinds = String(answer.body).split("\n").flatMap((line) => (line.startsWith("data: ") ? [JSON.parse(line.slice(6)).type as string] : []))
  expect([kinds[0], kinds.at(-1)]).toEqual(["RUN_STARTED", "RUN_FINISHED"])
  expect(kinds).toContain("TOOL_CALL_START")
  expect(kinds).not.toContain("MESSAGES_SNAPSHOT")
})

test.each([
  [200, 1024 * 1024 + 1],
  [413, 33 * 1024 * 1024],
])("%i for a thread of %i bytes: another client posts all of it", async (status, size) => {
  const { chat, post } = await talking()
  const messages = [{ role: "assistant", content: "x".repeat(size) }, { role: "user", content: "go" }]
  const answer = await post(`/api/chat/${chat.id}/agui`, { threadId: chat.id, messages })
  expect(answer.status).toBe(status)
  if (status === 413) expect(answer.body).toMatchObject({ error: expect.stringContaining("attachments") })
})

// -- the title -------------------------------------------------------------------------

test("a conversation is titled by a summary after two exchanges", async () => {
  const { chat, console: held, stages, titles } = await talking({ title: async () => "Titre : « Panneaux côte à côte. »" })
  await say(chat, "https://hermez.dev/react-resource-view/playground/?view=admin&x=1")
  expect(chat.title, "the first message names it at first").toMatch(/^https:\/\/hermez\.dev/)
  expect(titles).toEqual([])
  await say(chat, "et les panneaux ?")
  await expect.poll(() => chat.title).toBe("Panneaux côte à côte")
  expect(titles[0]).toContain("react-resource-view/playground")
  expect(stages()).toContain("renamed")
  expect(loadChat(held.board, chat.id)?.title).toBe(chat.title)
})

test("a title written by hand is never summarised over, even while the model thinks", async () => {
  const thinking = gate()
  const { chat, chats, console: held, titles } = await talking({ title: () => thinking.opened.then(() => "A title from the model") })
  await say(chat, "first")
  chat.rename("Mine")
  await say(chat, "second")
  expect([chat.title, titles]).toEqual(["Mine", []])
  expect(loadChat(held.board, chat.id)?.renamed).toBe(true)
  const other = chats.create()
  await say(other, "first")
  await say(other, "second")
  await expect.poll(() => titles.length).toBe(1)
  other.rename("Mine too")
  thinking.open()
  await new Promise(setImmediate)
  expect(other.title).toBe("Mine too")
  expect(() => chat.rename("  ")).toThrow("a session needs a title")
})

test("a summary that fails keeps the title and says nothing", async () => {
  const { chat, stages, titles } = await talking({ title: () => Promise.reject(new Error("unreachable")) })
  await say(chat, "What is a worktree?")
  await say(chat, "and a branch?")
  await expect.poll(() => titles.length).toBe(1)
  await new Promise(setImmediate)
  expect(chat.title).toBe("What is a worktree?")
  expect(stages()).not.toContain("failed")
})

// -- what a turn touched ---------------------------------------------------------------

const card = (action: Card["action"]): Card => {
  const said = { ref: "PON-1", title: "A ticket", project: "", icon: { kind: "" }, status: "draft" }
  return { kind: "ticket", id: "a".repeat(32), action, ...said }
}

test.each<[string, (id: string) => { chat?: string; tool?: string }, string, string[]]>([
  ["the tool its turn called", () => ({ tool: "create_task" }), "mcp__ponos__create_task", ["created"]],
  ["a tool its turn did not call", () => ({ tool: "create_task" }), "Read", []],
  ["its own name", (id) => ({ chat: id }), "", ["created"]],
  ["another's name", () => ({ chat: "0".repeat(12) }), "", []],
])("what was written under %s is a card, or is not", async (_, origin, called, wanted) => {
  const { chat, chats, now } = await talking()
  now.play = async (_asked, { heard }) => {
    if (called) heard({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: called, input: {} }] } })
    // One card per item, and a ticket made then edited is still made.
    for (const action of ["created", "modified"] as const) chats.touch(card(action), { chat: "", tool: "", ...origin(chat.id) })
    return SAID
  }
  await say(chat, "make a ticket")
  expect((chat.messages.at(-1)?.touches ?? []).map(({ action }) => action)).toEqual(wanted)
})

test("a write of the API that names the conversation is its card, kept with the exchange", async () => {
  const { address, chat, console: held, now } = await talking()
  const made: string[] = []
  const write = (path: string, body: object) => ask(address, "POST", path, { headers: { ...KEY, "X-Ponos-Chat": chat.id }, body })
  now.play = async () => {
    const { body } = await write("/api/tickets", { title: "From the conversation" })
    const { id } = body as { id: string }
    made.push(id)
    await write(`/api/tickets/${id}/priority`, { priority: 12 })
    await write("/api/projects", { name: "Vitrine", kind: "document" })
    return SAID
  }
  await say(chat, "make them")
  const touches = chat.messages.at(-1)?.touches
  expect(touches).toMatchObject([
    { kind: "ticket", id: made[0], action: "created" },
    { kind: "project", action: "created", title: "Vitrine" },
  ])
  expect(chat.thread().messages.at(-1)?.metadata.ponos).toMatchObject({ touches })
  expect(JSON.parse(loadChat(held.board, chat.id)?.messages ?? "[]").at(-1).touches).toEqual(touches)
})

test("the goals and the schedules it writes are its cards too, a deleted one under the name it had", async () => {
  const { address, chat, now } = await talking()
  const write = async (path: string, body: object = {}) => {
    const { body: said, status } = await ask(address, "POST", path, { headers: { ...KEY, "X-Ponos-Chat": chat.id }, body })
    expect(status, path).toBe(200)
    return (said as { id: string }).id
  }
  now.play = async () => {
    const goal = await write("/api/goals", { name: "Dix clients" })
    await write(`/api/goals/${goal}`, { name: "Vingt clients" })
    const schedule = await write("/api/schedules", { name: "Le lundi" })
    await write(`/api/schedules/${schedule}/delete`)
    return SAID
  }
  await say(chat, "write them")
  expect(chat.messages.at(-1)?.touches).toMatchObject([
    { kind: "goal", action: "created", title: "Vingt clients" },
    { kind: "schedule", action: "deleted", title: "Le lundi" },
  ])
  const [{ id = "" } = {}] = chat.messages.at(-1)?.touches ?? []
  now.play = async () => {
    await write(`/api/goals/${id}`, { description: "Pourquoi" })
    return SAID
  }
  await say(chat, "say why")
  expect(chat.messages.at(-1)?.touches).toMatchObject([{ kind: "goal", id, action: "modified" }])
  now.play = async () => {
    await write(`/api/goals/${id}/delete`)
    return SAID
  }
  await say(chat, "drop it")
  expect(chat.messages.at(-1)?.touches).toMatchObject([{ kind: "goal", id, action: "deleted", title: "Vingt clients" }])
})

test("the MCP tools a turn calls, with the key it was lent, leave their cards, and the console's token nowhere", async () => {
  const { address, chat, now, page } = await talking()
  now.play = async ({ servers }, { heard }) => {
    const { mcpServers } = JSON.parse(readFileSync(servers, "utf8"))
    const { headers } = mcpServers["ponos-console"]
    expect(headers.Authorization).not.toBe(KEY.Authorization)
    const call = async (name: string, given: object) => {
      heard({ type: "assistant", message: { content: [{ type: "tool_use", id: name, name: `mcp__ponos-console__${name}`, input: given }] } })
      const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: given } }
      const { body: said } = await ask(address, "POST", "/mcp", { headers, body })
      expect(said, name).toMatchObject({ result: { isError: false } })
    }
    await call("create_project", { name: "Depuis la conversation" })
    await call("move_task", { task: page, status: "draft" })
    await call("delete_task", { task: page, confirm: true })
    return SAID
  }
  await say(chat, "Crée un projet")
  expect(chat.messages.at(-1)?.role, chat.messages.at(-1)?.text).toBe("workspace")
  expect(chat.messages.at(-1)?.touches).toMatchObject([
    { kind: "project", action: "created", title: "Depuis la conversation" },
    { kind: "ticket", action: "deleted", title: "Un" },
  ])
})

test("a workflow the assistant wrote is a card, whichever way it wrote it", async () => {
  const { address, chat, now } = await talking()
  now.play = async ({ servers }, { heard }) => {
    const { headers } = JSON.parse(readFileSync(servers, "utf8")).mcpServers["ponos-console"]
    const call = async (name: string, given: object) => {
      heard({ type: "assistant", message: { content: [{ type: "tool_use", id: name, name: `mcp__ponos-console__${name}`, input: given }] } })
      const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: given } }
      const { body: said } = await ask(address, "POST", "/mcp", { headers, body })
      expect(said, name).toMatchObject({ result: { isError: false } })
      return (said as { result: { structuredContent: { id: string } } }).result.structuredContent.id
    }
    const workflow = await call("create_workflow", { name: "Billet" })
    await call("update_workflow", { workflow, name: "Billet du lundi" })
    // Reading it, or looking at what a launch would do, is no change.
    await call("get_workflow", { workflow })
    const its = { ...KEY, "X-Ponos-Chat": chat.id }
    await ask(address, "POST", `/api/workflows/${workflow}/duplicate`, { headers: its, body: { name: "Sa copie" } })
    return SAID
  }
  await say(chat, "Crée un workflow")
  expect(chat.messages.at(-1)?.touches).toMatchObject([
    { kind: "workflow", action: "created", title: "Billet du lundi" },
    { kind: "workflow", action: "created", title: "Sa copie" },
  ])
})

// -- the key of a turn -----------------------------------------------------------------

test("a turn is lent a key to this console, taken back when it ends", async () => {
  const { address, chat, console: held, now } = await talking()
  const lent: { url: string; headers: { Authorization: string } }[] = []
  let file = ""
  now.play = async ({ address: told, servers }) => {
    file = servers
    expect(statSync(servers).mode & 0o777).toBe(0o600)
    const { mcpServers } = JSON.parse(readFileSync(servers, "utf8"))
    expect(told).toBe(new URL(address).origin)
    lent.push(mcpServers["ponos-console"])
    const key = mcpServers["ponos-console"].headers.Authorization.replace("Bearer ", "")
    expect(held.oauth.check(key)).toMatchObject({ name: "Assistant Ponos", scopes: ["read", "write"] })
    return SAID
  }
  await say(chat, "make a ticket")
  expect(chat.messages.at(-1)?.role, chat.messages.at(-1)?.text).toBe("workspace")
  expect(lent[0]?.url).toBe(`${new URL(address).origin}/mcp`)
  expect(held.oauth.check(lent[0]?.headers.Authorization.replace("Bearer ", "") ?? "")).toBeNull()
  expect([existsSync(file), held.oauth.clients()]).toEqual([false, []])
})

// -- your last message, said again -----------------------------------------------------

test("your last message said again replaces its exchange, and cuts the session", async () => {
  const { chat, filed, turns } = await talking()
  await say(chat, "count the tickets")
  await say(chat, "and the drafts?")
  const first = chat.state().session_id
  filed(first, "frame\n\ncount the tickets", "and the drafts?")
  await again(chat, "and the ideas?", lastId(chat, -2))
  expect(words(chat)).toEqual([["you", "count the tickets"], ["workspace", "seen"], ["you", "and the ideas?"], ["workspace", "seen"]])
  expect(lastId(chat, -2)).toBe("m-new")
  const { session_id: session, turns: count } = chat.state()
  expect(turns.at(-1), "at the last message of the turn before, past the CLI's own bookkeeping").toMatchObject({ fork: [first, "a0"], session, resume: false })
  expect([session === first, count]).toEqual([false, 2])
  await say(chat, "thanks")
  expect(turns.at(-1)).toMatchObject({ fork: null, resume: true, session })
})

test("only your last message, between two turns, can be said again", async () => {
  const { chat, now } = await talking()
  await say(chat, "one")
  await say(chat, "two")
  const before = structuredClone(chat.messages)
  for (const replaced of [lastId(chat, 0), "someone-else", lastId(chat, -1)]) {
    await expect(again(chat, "three", replaced)).rejects.toThrow("only your last message")
  }
  expect(chat.messages).toEqual(before)
  now.play = heldOpen()
  await chat.send({ text: "slowly" })
  await expect(chat.send({ text: "now", replaces: lastId(chat, -1) })).rejects.toThrow("wait for the turn in flight")
  chat.stop()
  await settled(chat)
})

test("a first message said again starts a session of its own", async () => {
  const { chat, turns } = await talking({ play: async () => ({ ...SAID, ok: false, answer: "", error: "overloaded" }) })
  await say(chat, "hello")
  expect(words(chat).at(-1)).toEqual(["error", "overloaded"])
  await again(chat, "hello", lastId(chat, 0))
  expect(chat.messages.map(({ role }) => role)).toEqual(["you", "error"])
  expect(turns.at(-1)).toMatchObject({ fork: null, resume: false })
  expect(turns[1]?.session).not.toBe(turns[0]?.session)
})

test("a message that never reached the session is said again without a cut", async () => {
  const { chat, filed, filing, now, turns } = await talking()
  await say(chat, "one")
  filed(chat.state().session_id, "frame\n\none")
  filing.on = false
  now.play = async () => ({ ...SAID, ok: false, error: "overloaded" })
  await say(chat, "two")
  now.play = async () => SAID
  await again(chat, "two", lastId(chat, -2))
  expect(turns.at(-1)).toMatchObject({ fork: null, resume: true })
  expect(chat.messages.map(({ text }) => text)).toEqual(["one", "seen", "two", "seen"])
})

test("a cut copy never written leaves the cut for the next turn", async () => {
  const { chat, filed, filing, now, turns } = await talking()
  await say(chat, "one")
  await say(chat, "two")
  const first = chat.state().session_id
  filed(first, "frame\n\none", "two")
  filing.on = false
  now.play = async () => ({ ...SAID, ok: false, error: "overloaded" })
  await again(chat, "deux", lastId(chat, -2))
  expect(turns.at(-1)?.fork).toEqual([first, "a0"])
  expect(chat.state().session_id, "not a session nothing answers to").toBe(first)
  now.play = async () => SAID
  await again(chat, "deux", lastId(chat, -2))
  expect(turns.at(-1)?.fork, "still cut before « two »").toEqual([first, "a0"])
})
