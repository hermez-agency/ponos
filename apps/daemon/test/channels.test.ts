import { Voice } from "@ponos/core"
import { ChannelError, Http, telegramChats, type Wire } from "@ponos/core/agent"
import { createTicket, getTicket, Ledger, listTickets } from "@ponos/db"
import { expect, test } from "vitest"

import { answers, type AnswersDesk } from "../src/answers.ts"
import { projectIn, readCommand, titled } from "../src/channels/capture.ts"
import type { Reply } from "../src/channels/channel.ts"
import { isNews, remembered } from "../src/channels/memory.ts"
import { openChannels } from "../src/channels/open.ts"
import { Slack } from "../src/channels/slack.ts"
import { Telegram } from "../src/channels/telegram.ts"
import { python } from "./python.ts"
import { board, config, machine } from "./support.ts"

const TICKET = "0af4aaaabbbbccccddddeeeeffff0001"
const OTHER = "3ca451680af480beb02ac9d2cb79078c"

/** A service that answers by what its address holds, and keeps what it was asked. Never the network. */
function service(answered: Record<string, unknown>) {
  const asked: { url: string; body: Record<string, unknown> | null }[] = []
  const http = new Http({
    pause: () => Promise.resolve(),
    fetch: async (request) => {
      const body = await request.text()
      asked.push({ url: request.url, body: body ? JSON.parse(body) : null })
      const found = Object.entries(answered).find(([part]) => request.url.includes(part))?.[1]
      if (found instanceof Response) return found.clone()
      return found === undefined ? new Response("{}", { status: 404 }) : Response.json(found)
    },
  })
  const wire: Wire = { http, mask: (text) => text.replaceAll("s3cret", "••••") }
  return { asked, http, wire, answered }
}

/** Where a token is kept: never in the file. */
const KEYS = { PONOS_TELEGRAM_TOKEN: "1:a", PONOS_SLACK_TOKEN: "x" }
const SENT = { sendMessage: { ok: true, result: { message_id: 5 } } }
const update = (id: number, text: string, more = {}, from: object = { id: 7, first_name: "Sal" }) => ({
  update_id: id,
  message: { message_id: id * 10, chat: { id: 42 }, from, text, ...more },
})
const updates = (...result: object[]) => ({ getUpdates: { ok: true, result } })

function telegram(given: Record<string, unknown>, { allowed = [] as string[], where = "42", defaultProject = "" } = {}) {
  const on = service(given)
  return { ...on, channel: new Telegram(on.wire, { token: "T", where, allowed: new Set(allowed), defaultProject }) }
}
function slack(given: Record<string, unknown>, { allowed = [] as string[], where = "C1" } = {}) {
  const on = service(given)
  return { ...on, channel: new Slack(on.wire, { token: "xoxb", where, allowed: new Set(allowed), defaultProject: "" }) }
}

test("what was said before the runner listened is no answer, and what is read once is never read again", async () => {
  machine()
  const { answered, asked, channel } = telegram({ ...SENT, ...updates(update(7, "oui"), update(8, "et le footer ?")) })
  expect(await channel.send("Which? s3cret", { ask: true, ticket: TICKET, title: "Le header" })).toBe(true)
  expect(asked[0]?.body).toEqual({ chat_id: "42", text: "Which? ••••", disable_web_page_preview: true })
  expect(await channel.collect()).toEqual([])
  Object.assign(answered, updates(update(9, "oui")))
  expect(await channel.collect()).toMatchObject([{ text: "oui", ticket: TICKET, title: "Le header", who: "Sal" }])
  expect(asked.at(-1)?.body).toMatchObject({ offset: 9, allowed_updates: ["message"] })
  Object.assign(answered, updates())
  await channel.collect()
  expect(asked.at(-1)?.body).toMatchObject({ offset: 10 })
})

test("only the configured chat is read, only the people named, and never a bot", async () => {
  machine()
  const stranger = update(3, "rm -rf", { chat: { id: 99 } })
  const said = [update(1, "oui"), stranger, update(4, "echo", {}, { is_bot: true }), update(5, "et la base", {}, { id: 8, first_name: "Someone" })]
  for (const [allowed, heard] of [[[], ["oui", "et la base"]], [["7"], ["oui"]]] as const) {
    const { answered, channel } = telegram(updates(), { allowed: [...allowed] })
    await channel.collect()
    Object.assign(answered, updates(...said))
    expect((await channel.collect()).map(({ text }) => text)).toEqual(heard)
    expect(remembered("telegram").cursor).toBe("6")
  }
})

test("an answer finds its ticket by its thread, then by the name it says, then by the last question", async () => {
  machine()
  const { answered, channel } = telegram({ ...SENT, ...updates() })
  for (const [id, ticket] of [[10, OTHER], [11, TICKET]] as const) {
    Object.assign(answered, { sendMessage: { ok: true, result: { message_id: id } } })
    await channel.send("?", { ask: true, ticket, title: ticket })
  }
  await channel.collect()
  const named = `oui pour ${OTHER.slice(0, 8)}-${OTHER.slice(8)}`
  Object.assign(answered, updates(update(1, "oui", { reply_to_message: { message_id: 10 } }), update(2, named), update(3, "oui")))
  expect((await channel.collect()).map(({ ticket }) => ticket)).toEqual([OTHER, OTHER, TICKET])
})

test("a refusal is said in the service's own sentence, and costs a message, not a run", async () => {
  machine()
  const refusing = { sendMessage: Response.json({ ok: false, description: "Bad Request: chat not found" }, { status: 400 }) }
  const { channel } = telegram({ ...refusing, getMe: Response.json({ description: "Unauthorized" }, { status: 401 }) })
  expect(await channel.send("hello")).toBe(false)
  await expect(channel.check()).rejects.toThrow(new ChannelError("401 Unauthorized"))
})

test("the check says who speaks, and where; the pairing says who has written", async () => {
  machine()
  const person = { id: 42, first_name: "Sal", last_name: "C" }
  const { channel, wire } = telegram({ getMe: { ok: true, result: { username: "ponos_bot" } }, getChat: { ok: true, result: person }, ...updates({ message: { chat: person } }) })
  expect(await channel.check()).toBe("@ponos_bot → Sal")
  expect(await telegramChats(wire, "T")).toEqual([{ id: "42", name: "Sal C" }])
})

test("Slack reads the thread a question opened, never its own voice, and never guesses", async () => {
  machine()
  const { answered, asked, channel } = slack({ "chat.postMessage": { ok: true, ts: "100.0" }, "conversations.history": { ok: true, messages: [] } })
  await channel.send("?", { ask: true, ticket: TICKET, title: "Le header" })
  answered["conversations.replies"] = { ok: true, messages: [] }
  await channel.collect()
  answered["conversations.history"] = {
    ok: true,
    messages: [
      { ts: "100.2", user: "U1", text: "ok" },
      { ts: "100.1", bot_id: "B1", text: "posted by us" },
      { ts: "100.15", user: "U1", subtype: "channel_join" },
    ],
  }
  answered["conversations.replies"] = {
    ok: true,
    messages: [
      { ts: "100.0", bot_id: "B1", text: "?" },
      { ts: "100.3", user: "U1", thread_ts: "100.0", text: "oui" },
    ],
  }
  const [loose, answer] = await channel.collect()
  expect([loose?.ticket, answer?.ticket, answer?.thread]).toEqual(["", TICKET, "100.0"])
  expect(remembered("slack").cursor).toBe("100.3")
  await channel.acknowledge(answer as Reply, "noted")
  expect(asked.at(-1)?.body).toMatchObject({ channel: "C1", thread_ts: "100.0" })
})

test("a Slack room is found by its name once, and one that matches nothing is said plainly", async () => {
  machine()
  const rooms = { ok: true, channels: [{ id: "C0GENERAL", name: "general" }, { id: "C0INFRA", name: "infra" }] }
  const history = { ok: true, messages: [] }
  for (let time = 0; time < 2; time += 1) {
    const { asked, channel } = slack({ "conversations.list": rooms, "conversations.history": history }, { where: " #Infra " })
    await channel.collect()
    expect(asked.map(({ url }) => new URL(url).pathname)).toEqual(time ? ["/api/conversations.history"] : ["/api/conversations.list", "/api/conversations.history"])
    expect(asked.at(-1)?.url).toContain("channel=C0INFRA")
  }
  await expect(slack({ "conversations.list": rooms }, { where: "nope" }).channel.collect()).rejects.toThrow("no channel named #nope")
  const refused = slack({ "auth.test": { ok: false, error: "invalid_auth" } }).channel.check()
  await expect(refused).rejects.toThrow("invalid_auth — the bot token was refused")
})

test("a channel exists once both its values are there, and a failure is news once", () => {
  const on = machine()
  const { wire } = service({})
  const opened = (text: string) => openChannels(wire, config(on, text, KEYS).notify).map(({ allowed, name }) => [name, [...allowed]])
  expect(opened('[notify.telegram]\n')).toEqual([])
  const both = '[notify.telegram]\nchat = "-42"\nallowed_users = [1001, 1002]\n[notify.slack]\nchannel = "C1"\nallowed_users = "U1, U2"\n'
  expect(opened(both)).toEqual([["telegram", ["1001", "1002"]], ["slack", ["U1", "U2"]]])
  expect(["down", "down", "", ""].map((error) => isNews("slack", error))).toEqual([true, false, true, false])
})

test("a command, its project and its title are read as the Python reads them", () => {
  const names = ["Ponos", "Leadz", "Portfolio"]
  const asked = {
    commands: ["/ticket ponos fix it", "/ticket! x", "/ticket@my_bot ponos", "Ticket: a\nb", "ticket!: a", "oui", "/tickets x", "the ticket: is open", "/ticket", "ticket :x", "ticket : x"],
    projects: ["ponos fix the stop button", "LEA add export", "po fix it", "fix it", "p x", "leadz", ""].map((text) => [text, names]),
    titles: ["short", "a title\nand more", `${"word ".repeat(40)}`, "x".repeat(150), "one\r\ntwo", " spaced \n"],
  }
  expect({
    commands: asked.commands.map(readCommand),
    projects: asked.projects.map(([text, known]) => Object.values(projectIn(String(text), known as string[]))),
    titles: asked.titles.map((text) => Object.values(titled(text))),
  }).toEqual(python("captured", asked))
})

/** A board, and a phone on which was just written what the case says. */
function phone(given: Record<string, unknown>, { allowed = ["7"], defaultProject = "", text = "" } = {}) {
  const on = machine()
  const held = board(on)
  const { channel, ...rest } = telegram({ ...SENT, ...given, ...updates() }, { allowed, defaultProject })
  const said: string[] = []
  const ledger = new Ledger(held, { mask: (one) => one, language: "en", console: "http://c" })
  const read = config(on, `[runner]\nlanguage = "en"\n[notify.telegram]\nchat = "42"\n${text}`, KEYS)
  const desk: AnswersDesk = {
    board: held,
    config: read,
    ledger,
    voice: new Voice("en"),
    dryRun: false,
    say: (message) => void said.push(message),
    outward: { channels: () => [channel] },
    http: rest.http,
  }
  const hear = async (...result: object[]) => {
    await answers(desk)
    Object.assign(rest.answered, updates(...result))
    return answers(desk)
  }
  const told = () => rest.asked.filter(({ url }) => url.includes("sendMessage")).map(({ body }) => String(body?.["text"]))
  return { ...rest, channel, desk, held, hear, ledger, said, told }
}

test("an answer from a phone becomes the comment that wakes the ticket, spelled out", async () => {
  const { channel, hear, held, ledger, said, told } = phone({})
  const ticket = createTicket(held, "Le header", { status: "blocked" })
  await channel.send("?", { ask: true, ticket: ticket.id, title: "Le header" })
  expect(await hear(update(1, "oui"))).toBe(1)
  const [comment] = ledger.comments(ticket.id)
  expect(comment?.text).toBe("Answered from Telegram by Sal.\nYes — go ahead with what you proposed.")
  expect(said).toEqual(["  ↩ Le header — answered from telegram, back in the queue"])
  expect(told().at(-1)).toContain("Le header")
})

test("a yes that answers nothing is told so, and ordinary talk is left alone", async () => {
  const { hear, told } = phone({})
  expect(await hear(update(1, "bonjour"), update(2, "oui"))).toBe(0)
  expect(told()).toEqual([expect.stringContaining("Nothing here is waiting on an answer")])
})

test("a ticket gone meanwhile is said where the answer was typed", async () => {
  const { channel, hear, said, told } = phone({})
  await channel.send("?", { ask: true, ticket: TICKET, title: "Gone" })
  expect(await hear(update(1, "oui"))).toBe(0)
  expect(told().at(-1)).toContain("The board refused that answer")
  expect(said).toEqual([expect.stringContaining("could not be written to the board")])
})

test("a ticket is written from a phone: a draft, or ready with a bang, on its project", async () => {
  const { hear, held, ledger, told } = phone({}, { defaultProject: "leadz" })
  const [ponos, leadz] = ["Ponos", "Leadz"].map((name) => ledger.create("projects", name))
  await hear(update(1, "/ticket ponos fix the stop button\nit hides on mobile"), update(2, "/ticket! fix the footer"), update(3, "/ticket"))
  const made = listTickets(held).toSorted((one, other) => one.title.localeCompare(other.title))
  expect(made.map(({ project, status, title }) => [title, status, project])).toEqual([
    ["fix the footer", "ready", leadz],
    ["fix the stop button", "draft", ponos],
  ])
  expect(getTicket(held, made[1]?.id ?? "")?.mission).toContain("fix the stop button\nit hides on mobile")
  expect(told()[0]).toMatch(/^✓ Draft created: “fix the stop button.*” on Ponos — http:\/\/c\//)
  expect(told()[2]).toContain("Say what to do")
})

test("no ticket from where nobody is named, and one whose project is unsaid asks which", async () => {
  const unnamed = phone({}, { allowed: [] })
  await unnamed.hear(update(1, "/ticket ponos x"))
  expect(unnamed.told()).toEqual([expect.stringContaining("allowed_users")])
  const { hear, held, ledger, told } = phone({})
  for (const name of ["Ponos", "Leadz"]) ledger.create("projects", name)
  await hear(update(1, "/ticket fix the footer"))
  expect([listTickets(held).length, told()]).toEqual([0, [expect.stringContaining("Leadz, Ponos")]])
})

test("a voice message captioned with a command is transcribed; without a key it is said", async () => {
  const voice = { text: undefined, caption: "/ticket ponos", voice: { file_id: "abc" } }
  const heard = {
    getFile: { ok: true, result: { file_path: "voice/a.oga" } },
    "/file/bot": new Response(Buffer.from("sound")),
    "/audio/transcriptions": { text: "fix the footer" },
  }
  const keyless = phone(heard)
  await keyless.hear(update(1, "", voice))
  expect(keyless.told()).toEqual([expect.stringContaining("no OpenRouter key")])
  const { asked, desk, hear, held, ledger } = phone(heard)
  ledger.create("projects", "Ponos")
  Object.assign(desk, { config: { ...desk.config, openrouter: { ...desk.config.openrouter, key: "K" } } })
  await hear(update(1, "", voice))
  expect(listTickets(held).map(({ title }) => title)).toEqual(["fix the footer"])
  const sent = asked.find(({ url }) => url.includes("transcriptions"))?.body
  expect(sent).toMatchObject({ input_audio: { data: Buffer.from("sound").toString("base64"), format: "ogg" }, language: "en" })
})

test("a channel that cannot be read is said once, and says when it is back", async () => {
  const { answered, desk, said } = phone({})
  const down = Response.json({ description: "Unauthorized" }, { status: 401 })
  for (const state of [down, down, updates().getUpdates]) {
    answered["getUpdates"] = state
    await answers(desk)
  }
  expect(said).toEqual(["  ! telegram not readable: 401 Unauthorized", "  ✓ telegram readable again"])
  Object.assign(desk, { dryRun: true })
  expect(await answers(desk)).toBe(0)
})
