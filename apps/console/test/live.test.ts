/**
 * `test_web_live.py`, and what the contract cannot show of the stream: the board, which this
 * console does not draw yet, and the daemon, which it only asks — each played by a double.
 */

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"
import { json } from "node:stream/consumers"

import { PROPERTIES, shownIdea, STATUS } from "@ponos/core"
import { check, type HealthCheck, Http, installation } from "@ponos/core/agent"
import {
  beginPause,
  currentPause,
  endWorkflowRun,
  getIdea,
  hold,
  launchWorkflow,
  Ledger,
  recentNotifications,
  Run,
  saveWorkflow,
  schema,
  scheduling,
  updateTicket,
  writeIdea,
} from "@ponos/db"
import { afterEach, expect, onTestFinished, test, vi } from "vitest"

import { folder, home } from "../../../packages/db/test/support.ts"
import type { Call } from "../src/server/answers.ts"
import { eventStream } from "../src/server/events.ts"
import type { FixAsked } from "../src/server/health.ts"
import { type Channel, encoded, Hub, type HubEvent } from "../src/server/hub.ts"
import { ideaCalendar } from "../src/server/idea-plan.ts"
import { Outbox } from "../src/server/outbox.ts"
import { Tail } from "../src/server/tail.ts"
import { type BoardChanges, type BoardShown, type BoardSource, type BoardTicket, difference, spelled, Watch } from "../src/server/watch.ts"
import { listen } from "./listening.ts"
import { built, KEY, opened, serve, serving } from "./serving.ts"
import { ask } from "./support.ts"

afterEach(() => {
  vi.useRealTimers()
})

/** Everything a browser has to be sent, taken from its channel. */
async function sent(channel: Channel): Promise<HubEvent[]> {
  const events: HubEvent[] = []
  for (let event = await channel.next(0); event; event = await channel.next(0)) events.push(event)
  return events
}
const kindsOf = (events: HubEvent[]) => events.map(({ kind }) => kind)

test("a browser that reconnects is given only what it missed", async () => {
  const hub = new Hub()
  hub.publish("chat", { text: "one" })
  hub.publish("chat", { text: "two" })
  hub.publish("board", { tickets: [] })
  expect(kindsOf(await sent(hub.subscribe())), "a first connection: the board, and no transcript").toEqual(["board"])
  const back = await sent(hub.subscribe(1))
  expect(kindsOf(back)).toEqual(["chat", "board"])
  expect(back[0]?.payload["text"]).toBe("two")
})

test("an event carries its id, so the browser can ask again", async () => {
  const hub = new Hub()
  hub.publish("step", { label: "Read", detail: "src/x.py" })
  const channel = hub.subscribe()
  hub.publish("step", { label: "Bash", detail: "npm test" })
  const [event] = await sent(channel)
  expect(event && encoded(event)).toMatch(/^id: 2\nevent: step\ndata: \{.*"label":"Bash".*\}\n\n$/)
})

test("a session log is tailed forward, and never twice", async () => {
  const [hub, logs] = [new Hub(), folder()]
  const channel = hub.subscribe()
  const log = join(logs, "20260830-120000-1a2b3c4d.jsonl")
  const line = `${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "je relis é" }] } })}\n`
  const tail = new Tail(hub, logs, () => true)
  const steps = async () => {
    tail.pass()
    return (await sent(channel)).filter(({ kind }) => kind === "step")
  }
  appendFileSync(log, line)
  expect(await steps()).toMatchObject([{ payload: { source: "1a2b3c4d", label: "je relis é" } }])
  expect(await steps(), "a pass that adds nothing publishes nothing").toEqual([])
  // A half-written line, cut inside a letter, is left for the next pass rather than dropped.
  const bytes = Buffer.from(line)
  const cut = bytes.indexOf(0xc3) + 1
  appendFileSync(log, bytes.subarray(0, cut))
  expect(await steps()).toEqual([])
  appendFileSync(log, bytes.subarray(cut))
  expect(await steps()).toMatchObject([{ payload: { label: "je relis é" } }])
})

const ORDER = ["ready", "running", "review"]

/** A board as the page draws it: by column, then by title. */
function drawn(...cards: [id: string, column: string, title: string][]): BoardShown {
  const tickets = cards
    .map(([id, column, title]) => ({ id, column, title, steps: 0 }))
    .toSorted((a, b) => ORDER.indexOf(a.column) - ORDER.indexOf(b.column) || (a.title < b.title ? -1 : 1))
  return { tickets, validate: false, columns: ORDER.map((key) => ({ key, name: key })) }
}

/** The changes from one board to the next, as the watch finds them. */
const between = (before: BoardShown | null, after: BoardShown) =>
  difference(before && spelled(before), spelled(after), after.tickets)

/** What `applyChanges` in `board-store.ts` does with them, line for line. */
function applied(board: BoardShown, { changed, removed }: BoardChanges): BoardTicket[] {
  const gone = new Set([...removed, ...changed.map(({ ticket }) => ticket.id)])
  const tickets = board.tickets.filter(({ id }) => !gone.has(id))
  for (const { after, ticket } of changed) {
    tickets.splice(after ? tickets.findIndex(({ id }) => id === after) + 1 : 0, 0, ticket)
  }
  return tickets
}

test("a board that moved is sent as what moved, and gives back the same board", () => {
  const before = drawn(["a", "ready", "Alpha"], ["b", "ready", "Beta"], ["c", "running", "Gamma"], ["d", "review", "Delta"])
  const after = drawn(["a", "running", "Alpha"], ["b", "ready", "Beta"], ["c", "running", "Gamma"], ["e", "ready", "Epsilon"])
  const changes = between(before, after)
  expect(changes?.changed.map(({ ticket }) => ticket.id)).toEqual(["e", "a"])
  expect(changes?.removed).toEqual(["d"])
  expect(changes && applied(before, changes)).toEqual(after.tickets)
  // The same board again says nothing has changed; new columns need the whole board.
  expect(between(after, after)).toEqual({ changed: [], removed: [] })
  expect(between(after, { ...after, columns: [{ key: "ready", name: "Prêt" }] })).toBeNull()
  expect(between(null, after)).toBeNull()
  // Nothing in a card changed, and yet two of them traded places.
  const [first, ...others] = after.tickets
  expect(between(after, { ...after, tickets: [...others, ...(first ? [first] : [])] })).toBeNull()
})

/** A console's watch over these boards, one a reading, the last one for good. */
function watching(...boards: (BoardShown | Error)[]) {
  const [hub, on, journal] = [new Hub(), opened(), [] as string[]]
  const source: BoardSource = {
    read: () => {
      const board = boards.length > 1 ? boards.shift() : boards[0]
      if (!board || board instanceof Error) throw board ?? new Error("no board")
      return board
    },
    status: () => ({ synced: "now" }),
  }
  const state = folder()
  const tail = new Tail(hub, state, () => false)
  const watch = new Watch({ hub, tail, board: on, state, source, interval: 5, journal: (line) => journal.push(line) })
  onTestFinished(() => watch.stop())
  const channel = hub.subscribe()
  const news = async () => (await sent(channel)).filter(({ kind }) => kind !== "sync")
  return { hub, on, watch, journal, channel, news }
}

test("the board is published only when it has moved, and then as what moved", async () => {
  const { watch, news } = watching(drawn(["a", "ready", "one"]), drawn(["a", "ready", "one"]), drawn(["a", "ready", "two"]))
  for (let read = 0; read < 3; read += 1) watch.refresh()
  const published = await news()
  expect(kindsOf(published)).toEqual(["board", "changes"])
  const ticket = { id: "a", column: "ready", title: "two", steps: 0 }
  expect(published[1]?.payload).toEqual({ changed: [{ after: "", ticket }], removed: [], base: 1, version: 2 })
})

test("a ticket that changed is published alone, and each is spelled once a reading to know it", async () => {
  let spellings = 0
  const board = (moved: string): BoardShown => ({
    tickets: ["a", "b", "c", "d"].map((id) => {
      const card = { id, column: "ready", title: id === "c" ? moved : id }
      return Object.defineProperty(card, "toJSON", { value: () => ((spellings += 1), { ...card }) })
    }),
  })
  const { watch, news } = watching(board("c"), board("c"), board("moved"))
  watch.refresh()
  expect(kindsOf(await news())).toEqual(["board"])
  watch.refresh()
  expect(await news(), "read again, the same").toEqual([])
  watch.refresh()
  expect(await news()).toMatchObject([
    { kind: "changes", payload: { changed: [{ after: "b", ticket: { id: "c", title: "moved" } }], removed: [] } },
  ])
  expect(spellings).toBe(3 * 4)
})

test("an execution of a workflow that moved is said, by its id, and one that stands still is not", async () => {
  const { on, watch, news } = watching(drawn())
  const workflow = saveWorkflow(on, "", { name: "Letter", nodes: [{ id: "a", type: "prompt", text: "Write it." }], edges: [] })
  const { id: held } = launchWorkflow(on, workflow)
  const said = async () => (await news()).map(({ kind, payload }) => [kind, payload["runs"]])
  watch.advanced()
  watch.advanced()
  expect(await said(), "what was there before anybody looked is no news").toEqual([])
  const { id } = launchWorkflow(on, workflow)
  watch.advanced()
  expect(await said()).toEqual([["workflows", [id]]])
  endWorkflowRun(on, held, "stopped")
  watch.advanced()
  watch.advanced()
  expect(await said()).toEqual([["workflows", [held]]])
})

test("a ticket in flight costs the stream its own card, not the board", async () => {
  const cards = Array.from({ length: 475 }, (_, n) => ({ id: `t${n}`, column: "backlog", title: `Ticket ${n}`, brief: "x".repeat(600) }))
  const moved = cards.map((card, n) => (n === 200 ? { ...card, steps: 42 } : card))
  const { watch, news } = watching({ tickets: cards }, { tickets: moved })
  watch.refresh()
  watch.refresh()
  const [whole, step] = (await news()).map((event) => encoded(event).length)
  expect(whole).toBeGreaterThan(300_000)
  expect(step).toBeLessThan(10_000)
})

test("a browser is given the whole board again only when it missed a version", async () => {
  const { hub, watch } = watching(drawn(["a", "ready", "Alpha"]), drawn(["a", "running", "Alpha"]))
  watch.refresh() // events 1 and 2: the reading, then the whole board
  hub.publish("step", { label: "Read" }) // event 3
  watch.refresh() // events 4 and 5: the reading, then what changed
  const board = async (after?: number, lost?: boolean) =>
    (await sent(hub.subscribe(after, lost))).filter(({ kind }) => kind === "board" || kind === "changes")
  const [fresh] = await board()
  expect(fresh, "a new tab gets it whole, as it is now").toMatchObject({ kind: "board", payload: { version: 2 } })
  expect(fresh?.payload["tickets"]).toMatchObject([{ column: "running" }])
  expect(await board(5), "a tab that saw the last changes is not sent the board again").toEqual([])
  expect(kindsOf(await board(3)), "missed changes are replaced by the whole board").toEqual(["board"])
  expect(kindsOf(await board(5, true))).toEqual(["board"])
})

test("a write from the console that changed nothing sends the board whole", async () => {
  const { watch, news } = watching(drawn(["a", "ready", "Alpha"]))
  watch.refresh()
  watch.refresh(true)
  watch.refresh()
  expect(kindsOf(await news()), "the page drew the card ahead: it is put back").toEqual(["board", "board"])
})

test("a board read lets the bell go of a ticket that moved on", async () => {
  const { on, watch, news } = watching(drawn(["a", "ready", "Alpha"], ["b", "review", "Beta"]))
  const at = new Date(Date.now() - 600_000).toISOString()
  on.write((orm) =>
    orm.insert(schema.notifications).values(["a", "b"].map((ticket) => ({ kind: "review", ticket, title: ticket, at }))).run(),
  )
  watch.refresh()
  watch.ring()
  watch.ring()
  const bells = (await news()).filter(({ kind }) => kind === "notifications")
  expect(bells).toMatchObject([{ payload: { unread: 1 } }])
  expect(recentNotifications(on).items.filter(({ read }) => !read)).toMatchObject([{ ticket: "b" }])
})

test("a board that will not answer reaches the console as a notice", async () => {
  // Named `notice`: EventSource already fires an `error` of its own.
  const { watch, news, journal } = watching(new Error("object not found\nsecond line nobody needs"))
  watch.refresh()
  expect(await news()).toMatchObject([{ kind: "notice", payload: { where: "board", message: "object not found" } }])
  expect(journal).toHaveLength(1)
})

test("nothing is looked at once the last browser is gone", async () => {
  vi.useFakeTimers()
  const { hub, watch, channel } = watching(drawn(["a", "ready", "Alpha"]))
  watch.ensureRunning()
  await vi.advanceTimersByTimeAsync(10)
  expect(vi.getTimerCount()).toBe(1)
  hub.unsubscribe(channel)
  await vi.advanceTimersByTimeAsync(1000)
  expect(vi.getTimerCount()).toBe(0)
})

test("a member whose account is deleted is told nothing more, and a silence is broken for the others", async () => {
  vi.useFakeTimers()
  const { hub } = watching(drawn())
  const known = new Set([1, 2])
  const console = {
    hub,
    watch: { ensureRunning: () => {} },
    accounts: { find: (id: number) => (known.has(id) ? { id } : null) },
    vault: { masking: { mask: (text: string) => text } },
  }
  const reading = (id: number) => {
    const asking = { header: () => "", account: { id } }
    const body = eventStream({ console, asking, query: () => "" } as unknown as Call).body
    if (!body) throw new Error("a stream has a body")
    const reader = body.pipeThrough(new TextDecoderStream()).getReader()
    onTestFinished(() => reader.cancel())
    return reader
  }
  const [hers, his] = [reading(1), reading(2)]
  for (const one of [hers, his]) expect((await one.read()).value).toBe("retry: 3000\n\n")
  known.delete(1)
  const next = [hers.read(), his.read()]
  await vi.advanceTimersByTimeAsync(15_000)
  expect(await Promise.all(next)).toEqual([
    { done: true, value: undefined },
    { done: false, value: ": still here\n\n" },
  ])
  expect(hub.watchers, "the case's own channel, and the one still there").toBe(2)
})

// -- the moves ---------------------------------------------------------------

function moving() {
  const [on, path] = [opened(), join(folder(), "web", "outbox.json")]
  const ledger = new Ledger(on, { mask: (text) => text })
  const page = ledger.create("tickets", "Un", { [PROPERTIES.status]: STATUS.draft })
  let now = 1000
  const failing = { on: false }
  const make = () => {
    const outbox = new Outbox({
      path,
      board: on,
      ledger: () => {
        if (failing.on) throw Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR", errcode: 5 })
        return ledger
      },
      changed: () => {},
      wrote: () => {},
      now: () => now,
    })
    onTestFinished(() => outbox.stop())
    return outbox
  }
  const says = () => ledger.page(page).properties[PROPERTIES.status]
  const move = { page, column: "ready", status: STATUS.ready, seen: STATUS.draft, title: "Un" }
  const pass = (seconds: number) => {
    now += seconds
  }
  return { ledger, page, path, make, says, move, pass, failing }
}

test("a move is tried again, later and later, then said to have failed, and tried again when asked", () => {
  const { make, says, move, pass, failing, page } = moving()
  const outbox = make()
  const mark = () => outbox.marks().get(page)
  failing.on = true
  outbox.put(move)
  for (const wait of [2, 5, 15, 30, 60, 120, 300]) {
    outbox.flush()
    expect(mark()).toMatchObject({ state: "pending", error: "database is locked" })
    const { attempts } = mark() ?? {}
    pass(wait - 1)
    outbox.flush()
    expect(mark()?.attempts, "not before its time").toBe(attempts)
    pass(1)
  }
  outbox.flush()
  expect(mark()).toMatchObject({ state: "failed", attempts: 8 })
  failing.on = false
  outbox.flush()
  expect(says(), "a failed move waits to be asked for").toBe(STATUS.draft)
  outbox.retry()
  outbox.flush()
  expect(says()).toBe(STATUS.ready)
  expect(outbox.marks().size).toBe(0)
})

test("a ticket moved elsewhere since is not overwritten", () => {
  const { make, says, move, ledger, page } = moving()
  const outbox = make()
  ledger.update(page, { [PROPERTIES.status]: STATUS.review })
  outbox.put(move)
  outbox.flush()
  expect(outbox.marks().get(page)?.state).toBe("conflict")
  expect(says()).toBe(STATUS.review)
  outbox.retry()
  expect(outbox.marks().size, "seen, and let go of").toBe(0)
})

test("a move to where the ticket already is writes nothing", () => {
  const { make, says, move, ledger, page } = moving()
  const outbox = make()
  ledger.update(page, { [PROPERTIES.status]: STATUS.ready })
  const update = vi.spyOn(ledger, "update")
  outbox.put(move)
  outbox.flush()
  expect(update).not.toHaveBeenCalled()
  expect([says(), outbox.marks().size]).toEqual([STATUS.ready, 0])
})

test("a write is confirmed by reading the page back", () => {
  const { make, says, move, ledger, page } = moving()
  const outbox = make()
  const update = vi.spyOn(ledger, "update").mockImplementationOnce(() => {})
  outbox.put(move)
  outbox.flush()
  expect(outbox.marks().get(page)).toMatchObject({ state: "pending", error: `written, but the page still says ${STATUS.draft}` })
  expect(says()).toBe(STATUS.draft)
  expect(update).toHaveBeenCalledOnce()
})

test("a move outlives the console that took it", () => {
  const { make, says, move, path } = moving()
  const first = make()
  first.put(move)
  first.stop()
  expect(existsSync(path)).toBe(true)
  const next = make()
  expect(next.marks().size).toBe(1)
  next.flush()
  expect(says()).toBe(STATUS.ready)
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual([])
})

// -- the console, with a daemon that answers -----------------------------------

test("pausing at once stops the sessions in flight, and resuming puts their tickets back", async () => {
  const { at, asked, page, post, says } = await serving()
  expect((await post("/api/runner/pause", { mode: "now" })).status).toBe(200)
  expect(asked, "told before anything is stopped").toEqual(["wake", "pause"])
  expect(says()).toBe(STATUS.paused)
  expect(currentPause(at.state)?.stopped).toEqual([page])
  expect((await post("/api/runner/resume")).status).toBe(200)
  await expect.poll(says).toBe(STATUS.ready)
  expect(currentPause(at.state)).toBeNull()
})

test.each([
  ["paused", "pause"],
  ["cancelled", "abandon"],
])("a ticket in progress put in %s has its session ended", async (column, action) => {
  const { asked, page, post } = await serving()
  expect((await post(`/api/tickets/${page}/status`, { column })).status).toBe(200)
  expect(asked).toContain(action)
})

test.each([
  ["started", "", ["launched", "forced"]],
  ["full", "2 of 2", []],
])("a ticket run now is what the daemon says: %s", async (status, message, audited) => {
  const given: [string, boolean][] = []
  const { address, page, post } = await serving({
    said: {
      launch: async (ticket, force) => {
        given.push([ticket, force])
        return { status, message }
      },
    },
  })
  expect((await post(`/api/tickets/${page}/launch`, { force: true })).body).toEqual({ status, message })
  expect(given).toEqual([[page, true]])
  const { entries } = (await ask(address, "GET", `/api/tickets/${page}/audit`, { headers: KEY })).body as { entries: { action: string; detail: string }[] }
  expect(entries.flatMap(({ action, detail }) => [action, detail])).toEqual(audited)
})

test("nothing is run now while Ponos is paused, nor without a daemon", async () => {
  const { page, post } = await serving({ alone: true })
  const launched = async () => (await post(`/api/tickets/${page}/launch`)).body
  expect(await launched()).toMatchObject({ status: "refused", message: expect.stringContaining("the daemon does not answer") })
  await post("/api/runner/pause", { mode: "drain" })
  expect(await launched()).toEqual({ status: "refused", message: "Ponos is paused — resume it first" })
})

test("a word to a running session reaches it, and is no comment", async () => {
  const heard: unknown[] = []
  const { address, page, post } = await serving({
    said: {
      message: async (_ticket, said) => {
        heard.push(said)
        return true
      },
    },
  })
  expect((await post(`/api/tickets/${page}/talk`, { text: "Plutôt en bleu.", mode: "follow" })).status).toBe(200)
  expect(heard).toEqual([{ text: "Plutôt en bleu.", comment: expect.stringMatching(/\nPlutôt en bleu\.$/), mode: "follow" }])
  const { messages } = (await ask(address, "GET", `/api/tickets/${page}/talk`, { headers: KEY })).body as { messages: unknown[] }
  expect(messages).toEqual([])
})

test("a ticket starts again from a step once the daemon wrote it down, and not when it refuses", async () => {
  const { at, page, post, says, console: open } = await serving({ alone: true })
  const heard: unknown[] = []
  let answer: [number, string] = [409, "a new session cannot start from this step"]
  const daemon = createServer(async (asked, answering) => {
    if (asked.url === "/fork") heard.push(await json(asked))
    answering.writeHead(answer[0]).end(answer[1])
  })
  await new Promise<void>((ready) => daemon.listen(join(at.state, "daemon.sock"), ready))
  onTestFinished(() => void daemon.close())
  const run = Run.start(opened(at.state), { ticket: page }, { describe: () => [] })
  run.end("failed")
  open.tickets.ledger.update(page, { [PROPERTIES.status]: STATUS.blocked })
  const path = `/api/runs/${run.id}/fork`
  expect(await post(path, { position: 3 })).toMatchObject({ status: 409, body: { error: answer[1] } })
  expect(says()).toBe(STATUS.blocked)
  answer = [200, "{}"]
  expect((await post(path, { position: 3, text: "Autrement." })).body).toEqual({ ticket: page, run: run.id, position: 3, status: STATUS.ready })
  expect(heard.at(-1)).toEqual({ run: run.id, position: 3, message: "Autrement." })
  await expect.poll(says).toBe(STATUS.ready)
})

test("a session is ended by the daemon on its socket, which is waited for", async () => {
  const { at, page, post, says } = await serving({ alone: true })
  const heard: string[] = []
  let answer: [number, string] = [500, "the worktree could not be removed"]
  const daemon = createServer((asked, answering) => {
    if (asked.url !== "/wake") heard.push(`${asked.method} ${asked.url}`)
    answering.writeHead(answer[0]).end(answer[1])
  })
  await new Promise<void>((ready) => daemon.listen(join(at.state, "daemon.sock"), ready))
  onTestFinished(() => void daemon.close())
  const refused = await post(`/api/tickets/${page}/status`, { column: "cancelled" })
  expect([refused.status, JSON.stringify(refused.body)]).toEqual([500, expect.stringContaining(answer[1])])
  expect(says(), "left as it is").toBe(STATUS.running)
  answer = [204, ""]
  expect((await post(`/api/tickets/${page}/status`, { column: "paused" })).status).toBe(200)
  await expect.poll(says).toBe(STATUS.paused)
  expect(heard).toEqual([`POST /stop/${page}/abandon`, `POST /stop/${page}/pause`])
})

test("with no daemon to end it, a session is left to go on, and it is said", async () => {
  const { page, post, says } = await serving({ alone: true })
  const refused = await post(`/api/tickets/${page}/status`, { column: "paused" })
  expect(refused.status).toBe(503)
  expect(JSON.stringify(refused.body)).toContain("the daemon does not answer")
  expect(says()).toBe(STATUS.running)
})

test("a ticket in review shows each job and each file of its pull request, and one without asks nothing", async () => {
  const url = "https://github.com/a/b/pull/7"
  const checks = [{ name: "core", bucket: "pass", link: `${url}/checks?1` }, { name: "frontend", bucket: "pending", link: "" }]
  const files = [{ path: "src/a.py", additions: 12, deletions: 3 }]
  const pulls: string[] = []
  const pullRequest = async (named: string) => {
    pulls.push(named)
    return { checks, files }
  }
  const { address, at, page } = await serving({ said: { pullRequest } })
  const on = opened(at.state)
  const panel = async (id: string) => (await ask(address, "GET", `/api/tickets/${id}/decision`, { headers: KEY })).body
  updateTicket(on, page, { status: STATUS.review, pull_request: url })
  expect(await panel(page)).toMatchObject({ pull_request: url, checks: { state: "pending", link: `${url}/checks`, listed: checks }, files })
  updateTicket(on, page, { pull_request: "" })
  expect(await panel(page)).toMatchObject({ checks: { state: "none", link: "" }, files: [] })
  expect(pulls).toEqual([url])
})

test("ideas are scored twenty to a call and a scope at a time, one that fails saying why", async () => {
  const sizes: number[] = []
  const scoreIdeas = async (ids: readonly number[]) => {
    sizes.push(ids.length)
    return ids.length === 5 ? "The credits are spent" : ""
  }
  const { at, console: served, post } = await serving({ said: { scoreIdeas } })
  const on = opened(at.state)
  for (let number = 0; number < 25; number += 1) writeIdea(on, { project: "a".repeat(32), title: `Idée ${number}` })
  writeIdea(on, { project: "", title: "De l’espace" })
  const channel = served.hub.subscribe()
  expect((await post("/api/ideas/score")).body).toEqual({ count: 26, calls: 3, ceiling_usd: 1.5, model: "haiku", running: true })
  await expect.poll(() => sizes).toEqual([20, 5, 1])
  const told = (await sent(channel)).filter(({ kind }) => kind === "ideas").map(({ payload }) => payload)
  expect(told).toEqual([
    { project: "", scoring: 26 },
    { project: "a".repeat(32), scored: 20 },
    { project: "a".repeat(32), scored: 5 },
    { project: "", scored: 1 },
    { project: "", failed: "The credits are spent" },
  ])
  expect(served.ideas.unscored(null).running, "and another pass may start").toBe(false)
})

test("with no daemon, an idea is kept and says why it has no score, and none is looked for", async () => {
  const { at, post } = await serving({ alone: true })
  const { id } = (await post("/api/ideas", { title: "Un mode sombre" })).body as { id: number }
  const on = opened(at.state)
  await expect.poll(() => shownIdea(getIdea(on, id))).toMatchObject({ scoring: false, score: null, score_error: expect.stringContaining("the daemon does not answer") })
  expect((await post("/api/ideas/generate")).status).toBe(503)
})

test("a batch found by hand is told to the pages", async () => {
  const found = { batch: 3, ideas: [], dropped: ["Déjà là"], cost_usd: 0.02, model: "haiku", error: "" }
  const { console: served, post } = await serving({ said: { findIdeas: async () => found } })
  const channel = served.hub.subscribe()
  expect((await post("/api/ideas/generate")).body).toEqual(found)
  expect((await sent(channel)).map(({ kind, payload }) => [kind, payload])).toContainEqual(["ideas", { project: "", batch: 3 }])
})

test("the calendar is given the passes to come, and none once it is off", async () => {
  const { at, console: served } = await serving()
  const file = join(at.config, "config.toml")
  writeFileSync(file, '[runner]\nideas_schedule = "every_4h"\n')
  const calendar = ideaCalendar(served)
  expect(calendar).toMatchObject({ active: true, last: "", next: calendar.upcoming[0] })
  expect(calendar.upcoming.length).toBeGreaterThan(100)
  writeFileSync(file, '[runner]\nideas_schedule = "off"\n')
  expect(ideaCalendar(served)).toEqual({ active: false, next: "", last: "", upcoming: [] })
})

// -- the health ------------------------------------------------------------------

const wrong = (said: string) => check("claude.installed", "error", "Claude Code", said)
const reported = (...checks: HealthCheck[]) => ({ checks, problems: checks.length, checked_at: "2026-12-25T10:00:00.000Z" })

test("the health held is given at once, checked again behind it once it is old, and told to the pages", async () => {
  const said = ["first", "second", "third", "fourth"].map((one) => reported(wrong(one)))
  let asked = 0
  const health = async () => said[asked++] ?? reported()
  const { address, at, console: served } = await serving({ said: { health } })
  const get = async (query = "") => (await ask(address, "GET", `/api/health${query}`, { headers: KEY })).body
  expect(await get()).toEqual(said[0])
  expect(await get()).toEqual(said[0])
  expect(await get("?fresh=true")).toEqual(said[1])
  const channel = served.hub.subscribe()
  const now = Date.now()
  vi.spyOn(Date, "now").mockReturnValue(now + 301_000)
  expect(await get(), "past its time, still the one given").toEqual(said[1])
  await expect.poll(() => asked).toBe(3)
  vi.restoreAllMocks()
  expect((await sent(channel)).filter(({ kind }) => kind === "health").map(({ payload }) => payload)).toEqual([said[2]])
  // A setting saved since: what is held is about another configuration.
  writeFileSync(join(at.config, "config.toml"), "[runner]\nmax_concurrent = 3\n")
  expect(await get()).toEqual(said[3])
  expect((await ask(address, "GET", "/api/health?fresh=perhaps", { headers: KEY })).status).toBe(400)
})

test("a fix is made once confirmed, signed, and what it changed is checked again", async () => {
  const fixed: FixAsked[] = []
  const fixHealth = async (one: FixAsked) => {
    fixed.push(one)
    return "3 entries tightened"
  }
  const { post } = await serving({ said: { fixHealth } })
  const asked = { action: "state_private", target: "" }
  expect((await post("/api/health/fix", asked)).status).toBe(400)
  expect((await post("/api/health/fix", { ...asked, confirmed: "yes" })).status).toBe(400)
  expect((await post("/api/health/fix", { ...asked, confirmed: true })).body).toMatchObject({ done: "3 entries tightened", problems: 0 })
  // A write to the vault: this browser has not unlocked it.
  const everywhere = { action: "vault_every_project", target: "NPM_TOKEN", confirmed: true }
  expect(await post("/api/health/fix", everywhere)).toMatchObject({ status: 403, body: { locked: true } })
  expect(fixed).toEqual([{ ...asked, by: "token" }])
})

test("with no daemon, the one check is the daemon itself, and it is not held", async () => {
  // No `systemctl` in reach: this machine's own is never asked.
  const bin = folder()
  vi.stubEnv("PATH", bin)
  onTestFinished(() => void vi.unstubAllEnvs())
  const { at, address, post } = await serving({ alone: true })
  const get = async () => (await ask(address, "GET", "/api/health", { headers: KEY })).body
  expect(await get()).toMatchObject({ problems: 0, checks: [{ code: "machine.runner", state: "warn" }] })
  writeFileSync(join(bin, "systemctl"), '#!/bin/sh\ncase "$*" in *is-enabled*) echo enabled;; *) echo ActiveState=failed;; esac\n', { mode: 0o755 })
  expect(await get()).toMatchObject({ problems: 1, checks: [{ code: "machine.runner", state: "error", params: { state: "failed" } }] })
  expect((await post("/api/health/fix", { action: "state_private", confirmed: true })).status).toBe(503)

  const heard: unknown[] = []
  const daemon = createServer((asking, answering) => {
    void (asking.url === "/wake" ? Promise.resolve() : json(asking)).then((body) => {
      if (asking.url !== "/wake") heard.push([asking.url, body])
      answering.end(JSON.stringify(asking.url === "/health/fix" ? { done: "done" } : reported()))
    })
  })
  await new Promise<void>((ready) => daemon.listen(join(at.state, "daemon.sock"), ready))
  onTestFinished(() => void daemon.close())
  expect(await get()).toEqual(reported())
  await post("/api/health/fix", { action: "state_private", confirmed: true })
  expect(heard).toEqual([
    ["/health", {}],
    ["/health/fix", { action: "state_private", target: "", by: "token", confirmed: true }],
    ["/health", {}],
  ])
})

// -- the first connection ------------------------------------------------------------

test.each<[string, object, string, object]>([
  ["one chat", { ok: true, result: [{ message: { chat: { id: 42, first_name: "Sal" } } }] }, "", { chat: "42" }],
  ["nobody", { ok: true, result: [] }, "nobody has written to that bot yet", {}],
  [
    "two chats",
    { ok: true, result: [{ message: { chat: { id: 42 } } }, { message: { chat: { id: -7, title: "Team" } } }] },
    "several chats have written to that bot",
    {},
  ],
  ["a token refused", { ok: false, description: "Unauthorized" }, "Telegram refused: Unauthorized", {}],
])("the Telegram chat is read back from the bot at the first connection: %s", async (_, said, problem, saved) => {
  const at = home()
  writeFileSync(join(at.config, "config.toml"), "")
  const asked: string[] = []
  const http = new Http({
    pause: () => Promise.resolve(),
    fetch: ({ url }) => {
      asked.push(url)
      return Promise.resolve(Response.json(said))
    },
  })
  const open = await serve({ assets: new URL("client", built).pathname, machine: installation(at.environment), port: 0, say: () => {}, http })
  if (typeof open === "number") throw new Error("the console did not open")
  onTestFinished(open.close)
  const body = { email: "me@example.com", password: "one I remember", telegram_token: "1:abc" }
  const answer = await ask(open.address, "POST", "/api/setup", { body })
  expect(answer).toMatchObject({ status: 200, body: { email: "me@example.com", problem: expect.stringContaining(problem) } })
  expect((answer.body as { steps: string[][] }).steps.slice(1)).toEqual(problem ? [] : [["created", "Telegram is paired with “Sal” (42)"]])
  if (!problem) expect((answer.body as { problem: string }).problem).toBe("")
  const { telegram } = open.console.config.notify
  expect({ ...telegram, token: "" }).toMatchObject(saved)
  expect(telegram["chat"] ?? "").toBe((saved as { chat?: string }).chat ?? "")
  expect(asked, "asked once, and only of Telegram").toEqual([expect.stringMatching(/^https:\/\/api\.telegram\.org\/bot1:abc\/getUpdates/)])
})

test("a console that has a board to draw tells it to its browsers", async () => {
  const source = { read: () => drawn(["a", "ready", "Alpha"]), status: () => ({ synced: "now" }) }
  const { address, console: served } = await serving({ source })
  const stream = await listen(address, "/api/events", KEY)
  onTestFinished(stream.cut)
  await expect.poll(() => stream.heard().map(({ event }) => event), { timeout: 5000 }).toContain("board")
  // Closing the console ends its streams: a browser is not left waiting on nobody.
  served.close()
  await stream.ended
})

test("a ready card says why it is still there, from the first reason that holds", async () => {
  const { at, page, console: served } = await serving()
  const on = opened(at.state)
  const ledger = new Ledger(on, { mask: (text) => text })
  const held = () => served.drawing.read().tickets.find(({ id }) => id === page)?.["held"]
  ledger.update(page, { [PROPERTIES.status]: STATUS.ready })
  expect(held(), "no daemon takes it").toEqual({ reason: "daemon", detail: "" })
  hold(on, new Map([[page, { reason: "places", detail: "2" }]]))
  expect(held(), "a note is nobody's once the daemon is gone").toMatchObject({ reason: "daemon" })
  const daemon = scheduling(at.state)
  onTestFinished(() => daemon.release())
  expect(held()).toEqual({ reason: "places", detail: "2" })
  on.write((orm) => orm.insert(schema.waits).values({ what: "spent", until: Date.now() / 1000 + 3600 }).run())
  expect(held()).toMatchObject({ reason: "credits", detail: expect.stringMatching(/^\d\d:\d\d$/) })
  beginPause(at.state, { mode: "drain" })
  expect(held()).toEqual({ reason: "paused", detail: "" })
  const first = ledger.create("tickets", "Avant", { [PROPERTIES.status]: STATUS.running })
  updateTicket(on, page, { after: [first] })
  expect(held()).toMatchObject({ reason: "after" })
  ledger.update(first, { [PROPERTIES.status]: STATUS.validated })
  expect(held(), "validated is finished: only its merge is left").toMatchObject({ reason: "paused" })
})

test("a card moved from the console is drawn where it goes until the board has it", async () => {
  const { page, post, console: served } = await serving()
  const card = () => served.drawing.served(true).tickets.find(({ id }) => id === page)
  expect(card()).toMatchObject({ column: "running" })
  served.outbox.put({ page, column: "review", status: STATUS.review, seen: STATUS.running, title: "Un" })
  served.watch.nudge()
  expect(card()).toMatchObject({ column: "review", status: STATUS.review, sync: "pending" })
  expect(served.drawing.status()).toMatchObject({ pending: 1 })
  await expect.poll(() => card()?.["sync"]).toBeUndefined()
  expect(card()).toMatchObject({ column: "review" })
  expect((await post("/api/refresh")).status).toBe(200)
})

// -- the first connection, and the machine --------------------------------------

test("the demonstration ticket says where it stands, and why a run of it could not start", async () => {
  const answers: ((said: { status: string; message: string }) => void)[] = []
  const asked: [string, boolean][] = []
  const { address, console: served, post } = await serving({
    said: {
      launch: (ticket, force) => {
        asked.push([ticket, force])
        return new Promise((done) => answers.push(done))
      },
      cause: async () => ({ cause: "Claude Code is not signed in", command: "claude auth login" }),
    },
  })
  const { id } = (await post("/api/setup/demo", { language: "fr" })).body as { id: string }
  const stands = async () => (await ask(address, "GET", `/api/setup/demo?id=${id}`, { headers: KEY })).body
  expect(asked, "a place taken now, within the limits").toEqual([[id, false]])
  expect(await stands()).toMatchObject({ id, column: "ready", running: true, code: null, said: "", cause: "" })
  answers[0]?.({ status: "refused", message: "Ponos is paused" })
  await expect.poll(stands).toMatchObject({ running: false, code: 1, said: "Ponos is paused", cause: "Claude Code is not signed in", command: "claude auth login" })
  // One that started is its ticket's to tell, from there on.
  const { id: next } = (await post("/api/setup/demo")).body as { id: string }
  answers[1]?.({ status: "started", message: "" })
  const other = async () => (await ask(address, "GET", `/api/setup/demo?id=${next}`, { headers: KEY })).body
  await expect.poll(other).toMatchObject({ title: "Say hello — Ponos demonstration ticket", running: false, code: 0, said: "", cause: "" })
  served.tickets.ledger.update(next, { [PROPERTIES.status]: STATUS.blocked })
  served.watch.nudge()
  await expect.poll(other).toMatchObject({ column: "blocked", cause: "Claude Code is not signed in" })
})

test("a schedule pressed twice makes one ticket", async () => {
  let launched = 0
  const releases: (() => void)[] = []
  const { post } = await serving({
    said: {
      launchSchedule: () => {
        launched += 1
        return new Promise((done) => releases.push(() => done({ ticket: "a".repeat(32), title: "Le lundi" })))
      },
    },
  })
  const path = `/api/schedules/${"b".repeat(32)}/launch`
  const first = post(path)
  await expect.poll(() => launched).toBe(1)
  expect(await post(path)).toMatchObject({ status: 409, body: { error: "this schedule is already being launched" } })
  releases[0]?.()
  expect((await first).body).toEqual({ ticket: "a".repeat(32), title: "Le lundi" })
  expect(launched).toBe(1)
})

test("with no daemon, what only it can look at says so, and the rest is there", async () => {
  const { address, post } = await serving({ alone: true })
  const read = (path: string) => ask(address, "GET", path, { headers: KEY })
  for (const path of ["/api/disk", "/api/orca", "/api/github", "/api/setup/summary", "/api/setup/claude", "/api/setup/projects"]) {
    expect(await read(path), path).toMatchObject({ status: 503, body: { error: expect.stringContaining("the daemon does not answer") } })
  }
  expect((await post(`/api/schedules/${"b".repeat(32)}/launch`)).status).toBe(503)
  expect(await read("/api/browser")).toMatchObject({ status: 200, body: { missing: "the daemon does not answer", profiles: [] } })
  expect(await read("/api/skills")).toMatchObject({ status: 200, body: { repositories: [] } })
  expect(await read("/openapi.json")).toMatchObject({ status: 200, body: { openapi: "3.1.0", info: { title: "Ponos" } } })
  // A browser reads this one: a page, not JSON.
  const back = await read("/api/github/manifest/callback?code=a&state=setup.x")
  expect([back.status, back.body]).toEqual([502, expect.stringContaining("the daemon does not answer")])
  expect((await read("/api/github/installed")).status).toBe(200)
  // Nothing half done: a provider that could not be checked is not kept.
  expect((await post("/api/setup/provider", { provider: "cli" })).status).toBe(503)
})

test("`ponos doctor` is run as the terminal runs it, and read whole", async () => {
  const { address } = await serving({ alone: true })
  const { body } = await ask(address, "GET", "/api/setup/doctor", { headers: KEY })
  expect(body).toMatchObject({ code: expect.any(Number), text: expect.stringContaining("Configuration") })
}, 60_000)

test("a key is written once its service took it, and the Test button writes nothing", async () => {
  let signed = false
  const { at, post } = await serving({
    said: {
      checkProvider: async (provider, key) => ({ ok: provider === "cli" ? signed : key.endsWith("good"), said: "checked" }),
      claude: async () => ({ ok: signed, said: "checked", installed: true, install: "", command: "" }),
    },
  })
  const file = () => readFileSync(join(at.config, "config.toml"), "utf8")
  const step = async (body: object) => (await post("/api/setup/provider", body)).body
  expect(await step({ provider: "api_key", key: "sk-ant-bad" })).toEqual({ ok: false, said: "checked" })
  expect(await step({ provider: "api_key", key: "sk-ant-good", save: false })).toEqual({ ok: true, said: "checked" })
  expect(file()).toBe("")
  await step({ provider: "openrouter", key: "sk-or-good" })
  expect(file()).toContain('provider = "openrouter"')
  expect(file(), "the key is the vault's").not.toContain("sk-or-good")
  // The CLI waits for its sign-in while another answers: nothing stops meanwhile.
  expect(await step({ provider: "cli" })).toMatchObject({ ok: false, kept: "OpenRouter" })
  expect(file()).toContain('provider = "openrouter"')
  signed = true
  expect(await step({ provider: "cli" })).toMatchObject({ ok: true, kept: "" })
  expect(file()).toContain('provider = "cli"')
})
