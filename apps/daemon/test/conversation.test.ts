/**
 * The turn of a conversation, as the console asks for it on the daemon's socket: what its session
 * is started with, what is told as it goes, and what ends it. The cases of `test_web_console.py`
 * whose session is what matters; the queue and the rest are the console's.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { request } from "node:http"
import { join } from "node:path"
import { text } from "node:stream/consumers"

import { expect, onTestFinished, test, vi } from "vitest"

import { consoleAsks, consoleStreams } from "../src/asks.ts"
import { listen, type StreamLine } from "../src/control.ts"
import type { TurnAsked } from "../src/conversation.ts"
import type { Runner } from "../src/runner.ts"
import { bench, type Bench, type BenchOptions, serving } from "./bench.ts"
import { until } from "./fake-claude.ts"
import { executable } from "./support.ts"

vi.setConfig({ testTimeout: 40_000 })

const CHAT = "0123456789ab"
const SESSION = "11111111-1111-4111-8111-111111111111"
const OTHER = "22222222-2222-4222-8222-222222222222"
const TURN: TurnAsked = {
  chat: CHAT,
  session: SESSION,
  resume: false,
  fork: null,
  model: "sonnet",
  project: "",
  message: "count the tickets",
  address: "",
  servers: "",
}

/** The daemon's socket with that runner behind it, and what a console asks of it. */
async function reached(at: Bench, runner: () => Runner | null = () => at.run) {
  const socketPath = join(at.on.state, "daemon.sock")
  const orders = { wake: () => {}, reload: () => {}, stop: async () => {}, asks: consoleAsks(runner, () => {}), streams: consoleStreams(runner) }
  const server = await listen(socketPath, orders)
  onTestFinished(() => {
    server.closeAllConnections()
    server.close()
  })
  const post = (path: string, body: object, heard?: (said: string, hangUp: () => void) => void) =>
    new Promise<{ status: number; said: string }>((answered, failed) => {
      const asking = request({ socketPath, path, method: "POST" }, (answer) => {
        const status = answer.statusCode ?? 0
        if (heard) answer.on("data", (chunk: Buffer) => heard(String(chunk), () => asking.destroy()))
        text(answer).then((said) => answered({ status, said }), failed)
      })
      asking.on("error", failed)
      asking.end(JSON.stringify(body))
    })
  /** One turn, and each line of its answer. */
  const turn = async (asked: object = {}, heard?: Parameters<typeof post>[2]) => {
    const { said, status } = await post("/chat/turn", { ...TURN, ...asked }, heard)
    const lines = status === 200 ? said.trim().split("\n").map((line): StreamLine => JSON.parse(line)) : []
    return { status, said, events: lines.flatMap((line) => ("event" in line ? [line.event] : [])), last: lines.at(-1) }
  }
  return { post, turn }
}

/** On the case's own machine; its workspace is a folder that is not the home, where the skills go. */
function talking(options: BenchOptions = {}) {
  const at = bench({ play: { answer: "Seven." }, ...options, runner: { ...options.runner } })
  const workspace = join(at.on.root, "work")
  mkdirSync(workspace, { recursive: true })
  at.configure(`[runner]\nworkspace_root = "${workspace}"\n${options.text ?? ""}`)
  at.run.reconfigure()
  return { ...at, workspace }
}

const last = ({ claude }: Pick<Bench, "claude">) => claude.seen().at(-1)
const after = ({ args = [] }: { args?: string[] } = {}, flag: string) => args[args.indexOf(flag) + 1]
const logs = (at: Bench) => readdirSync(join(at.on.state, "web")).filter((name) => name.endsWith(".jsonl"))

test("a first turn is told the frame, then the message, and says its session as it goes", async () => {
  const at = talking()
  const { turn } = await reached(at)
  const { events, last: done, status } = await turn({ address: "http://127.0.0.1:8790" })
  expect(status).toBe(200)
  expect(events).toMatchObject([{ type: "assistant" }, { type: "result" }])
  expect(done).toEqual({ done: { ok: true, stopped: false, answer: "Seven.", error: "", cost: 0.25 } })
  const { prompt = "" } = last(at) ?? {}
  expect(prompt).toMatch(/^You are the assistant of a ponos workspace/)
  for (const told of ["- **Site** — ", "`ponos chat <id>`", "http://127.0.0.1:8790/mcp", `X-Ponos-Chat: ${CHAT}`]) expect(prompt).toContain(told)
  expect(prompt.endsWith("\n\ncount the tickets")).toBe(true)
  expect(last(at)?.cwd).toBe(at.workspace)
  const [log = ""] = logs(at)
  expect(log).toContain(CHAT)
  expect(statSync(join(at.on.state, "web", log)).mode & 0o777).toBe(0o600)
})

test("the next turn is the message alone, after its project", async () => {
  const at = talking()
  const { turn } = await reached(at)
  await turn()
  await turn({ resume: true, message: "and the drafts?", project: "Site" })
  expect(last(at)?.prompt).toBe("[This conversation is about the project “Site”.]\n\nand the drafts?")
  expect(after(last(at), "--resume")).toBe(SESSION)
  await turn({ fork: [SESSION, "a0"], session: OTHER, message: "and the ideas?" })
  expect(last(at)?.prompt, "the frame is in the copy already").toBe("and the ideas?")
  expect(after(last(at), "--resume")).toBe(SESSION)
  expect(after(last(at), "--session-id")).toBe(OTHER)
  expect(last(at)?.args).toContain("a0")
})

test("a conversation chosen on Fable runs on Opus, and a slug is OpenRouter's to name", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "sk-or-test")
  const at = talking()
  const { turn } = await reached(at)
  await turn({ model: "fable" })
  expect(after(last(at), "--model"), "the chat is never a ticket's Model").toBe("opus")
  await turn({ model: "deepseek/deepseek-r1", session: OTHER })
  expect(after(last(at), "--model")).toBe("deepseek/deepseek-r1")
  expect(last(at)?.environment).toMatchObject({ ANTHROPIC_AUTH_TOKEN: "sk-or-test", ANTHROPIC_BASE_URL: "https://openrouter.ai/api" })
  await turn({ model: "sonnet", session: "33333333-3333-4333-8333-333333333333" })
  expect(last(at)?.environment, "a Claude model stays on the CLI").not.toHaveProperty("ANTHROPIC_BASE_URL")
})

test("the skills of Ponos are put in the workspace, and nobody else's is touched", async () => {
  const at = talking()
  const { turn } = await reached(at)
  const { skills } = at.run
  const make = (name: string, more = {}) => skills.create({ name, description: name, body: "x\n", ...more })
  const everyone = make("pour-tous")
  make("pour-site", { scope: [at.site.replaceAll("-", "")] })
  make("eteinte", { enabled: false })
  const folder = join(at.workspace, ".claude", "skills")
  mkdirSync(join(folder, "autre"), { recursive: true })
  writeFileSync(join(folder, "autre", "SKILL.md"), "---\nname: autre\ndescription: x\n---\n")
  writeFileSync(join(at.workspace, ".claude", "settings.local.json"), '{"a": 1}')
  await turn()
  expect(readdirSync(folder).toSorted()).toEqual(["autre", "pour-tous"])
  await turn({ resume: true, project: " site " })
  expect(readdirSync(folder).toSorted(), "the project's own").toEqual(["autre", "pour-site", "pour-tous"])
  skills.update(everyone.id, { enabled: false })
  await turn({ resume: true })
  expect(readdirSync(folder)).toEqual(["autre"])
  expect(readFileSync(join(at.workspace, ".claude", "settings.local.json"), "utf8")).toBe('{"a": 1}')
})

const LOOKING = { type: "assistant", message: { content: [{ type: "text", text: "Looking." }] } }
const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test("Stop ends the session and what it had started, and keeps what it had said", async () => {
  const at = talking({ play: { events: [LOOKING], leaves: true, waits: "signal" } })
  const { post, turn } = await reached(at)
  const taken = turn()
  await until(() => existsSync(join(at.on.root, "ready")))
  expect((await post("/chat/stop", { session: OTHER })).status, "another's is not reached").toBe(200)
  expect(at.run.conversing.get(SESSION)?.signal.aborted).toBe(false)
  await post("/chat/stop", { session: SESSION })
  expect((await taken).last).toMatchObject({ done: { ok: false, stopped: true, answer: "Looking." } })
  expect(alive(Number(readFileSync(join(at.on.root, "left"), "utf8")))).toBe(false)
  expect(at.run.conversing.size).toBe(0)
})

test("a console that goes away takes its turn with it", async () => {
  const at = talking({ play: { events: [LOOKING], waits: "signal" } })
  const { turn } = await reached(at)
  await expect(turn({}, (_, hangUp) => hangUp())).rejects.toThrow()
  await until(() => at.run.conversing.size === 0)
})

test("a stopped daemon ends the turns it answers, and a restart waits for them", async () => {
  const at = talking({ play: { events: [LOOKING], until: "go", answer: "Seven." } })
  const { turn } = await reached(at)
  const { ended, signals } = serving(at)
  let over = false
  void ended.then(() => {
    over = true
  })
  const taken = turn()
  await until(() => existsSync(join(at.on.root, "ready")))
  signals.end("reload")
  await new Promise((later) => setTimeout(later, 1500))
  expect(over).toBe(false)
  signals.end("stop")
  expect(await ended).toBe("stop")
  expect((await taken).last).toMatchObject({ done: { stopped: true, answer: "Looking." } })
})

test("a session that fails says why, and one that cannot start is not taken", async () => {
  const at = talking({ play: { stderr: "overloaded", code: 1 } })
  const { post, turn } = await reached(at)
  expect((await turn()).last).toMatchObject({ done: { ok: false, stopped: false, error: expect.stringContaining("overloaded") } })
  expect(JSON.parse((await post("/chat/ready", {})).said)).toEqual({ missing: "" })
  vi.stubEnv("PATH", join(at.on.root, "nowhere"))
  expect(JSON.parse((await post("/chat/ready", {})).said)).toEqual({ missing: "claude not found in PATH" })
})

test("a daemon whose configuration does not read takes no turn", async () => {
  const { post, turn } = await reached(bench(), () => null)
  expect((await post("/chat/ready", {})).status).toBe(409)
  expect(await turn()).toMatchObject({ status: 409, said: "the daemon waits for a configuration that reads" })
})

test("a title is asked of the light model, somewhere it leaves nothing", async () => {
  const at = talking({ play: { answer: "Counting the tickets" } })
  const { post } = await reached(at)
  const asked = async () => JSON.parse((await post("/chat/title", { chat: CHAT, prompt: "Give a title" })).said)
  expect(await asked()).toEqual({ answer: "Counting the tickets" })
  expect(last(at)).toMatchObject({ prompt: "Give a title", cwd: join(at.on.state, "scratch", `title-${CHAT}`) })
  expect(after(last(at), "--model")).toBe(at.run.config.runner.classify_model)
  expect(existsSync(join(at.on.state, "scratch", `title-${CHAT}`))).toBe(false)
  executable(join(at.on.bin, "claude"), "#!/bin/sh\nexit 1\n")
  expect(await asked(), "no title rather than half of one").toEqual({ answer: "" })
})
