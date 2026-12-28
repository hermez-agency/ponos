/** The cases of `test_session.py`, on a `claude` of their own: started, followed, stopped, resumed. */

import { spawn } from "node:child_process"
import { once } from "node:events"
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { constants } from "node:os"
import { join } from "node:path"

import { isFiled, transcriptPath } from "@ponos/core/agent"
import { VAULT_MASK } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { type Asked, sessionCommand } from "../src/session/arguments.ts"
import { isLost, isSignalled } from "../src/session/ending.ts"
import { inheritable, WORKERS, workersEnvironment } from "../src/session/environment.ts"
import { endGroup } from "../src/session/group.ts"
import { type Handle, handleOf, handleRecord, isAlive, processState } from "../src/session/handle.ts"
import { launch } from "../src/session/launch.ts"
import { NotStarted } from "../src/session/outcome.ts"
import { adoptSession, runSession } from "../src/session/run.ts"
import type { StreamEvent } from "../src/session/stream.ts"
import { fakeClaude, isThere, masking, SESSION, start, until } from "./fake-claude.ts"
import { python } from "./python.ts"
import { machine } from "./support.ts"

const text = (said: string) => ({ type: "assistant", message: { content: [{ type: "text", text: said }] } })

/** The settings are JSON, which the two do not space alike. */
const settled = (command: string[]) =>
  command.map((word, index) => (command[index - 1] === "--settings" ? JSON.parse(word) : word))

const locked = () => {
  throw new Error("locked")
}

const isGone = (pid: number): boolean => ["", "Z"].includes(processState(pid))

test("a session that succeeds comes back with its account, its cost and its steps", async () => {
  const on = machine()
  const claude = fakeClaude(on, { events: [text("I read.")], answer: "Fait.\nCAVEAT: not on Windows\nRESULT: ok — done" })
  const events: StreamEvent[] = []
  let handle: Handle | undefined
  const outcome = await start(on, {}, { onEvent: (event) => events.push(event), track: (one) => (handle = one) })
  expect(outcome).toMatchObject({
    ok: true,
    blocked: false,
    summary: "done",
    cost: 0.25,
    turns: 3,
    code: 0,
    session: SESSION,
    caveats: ["not on Windows"],
  })
  expect(events.map(({ type }) => type)).toEqual(["assistant", "assistant", "result"])
  expect(handle).toMatchObject({ session: SESSION, log: outcome.log })
  expect(claude.seen()[0]).toMatchObject({ prompt: "work", cwd: on.root })
  // What a session writes is nobody else's to read.
  for (const path of [outcome.log, handle?.stderr ?? "", handle?.code ?? ""]) expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(existsSync(handle?.tmp || "/nowhere")).toBe(false)
})

test("a session that asks is blocked on its question", async () => {
  const on = machine()
  fakeClaude(on, { answer: "QUESTION: On publie ?\nMODE: yes-no\nRESULT: blocked — on publie ?" })
  const outcome = await start(on)
  expect(outcome).toMatchObject({ ok: false, blocked: true, error: "" })
  expect(outcome.question).toMatchObject({ ask: "On publie ?", mode: "yes-no" })
})

test("a session that fails says why, from its standard error when it said nothing else", async () => {
  const on = machine()
  fakeClaude(on, { stderr: "it broke\n", code: 3 })
  expect(await start(on)).toMatchObject({ ok: false, blocked: false, error: "it broke", code: 3, resulted: false })
})

test("a session killed from outside is told from one that failed", async () => {
  const on = machine()
  fakeClaude(on, { events: [text("half")], killed: "SIGKILL" })
  const outcome = await start(on)
  expect(outcome.code).toBe(-constants.signals.SIGKILL)
  expect(isSignalled(outcome)).toBe(true)
})

test("a session stopped on purpose ends with all it had started, and keeps what it said", async () => {
  const on = machine()
  const claude = fakeClaude(on, { events: [text("half of it")], waits: "signal", leaves: true })
  const stop = new AbortController()
  const running = start(on, {}, { stop: stop.signal })
  await until(() => isThere(on, "ready"))
  stop.abort()
  expect(await running).toMatchObject({ ok: false, stopped: true, answer: "half of it", error: "stopped" })
  expect(isGone(Number(readFileSync(join(on.root, "left"), "utf8")))).toBe(true)

  // The conversation is on disk: the next run carries it on where it stopped.
  expect(isFiled(SESSION)).toBe(true)
  claude.play({ answer: "RESULT: ok — finished" })
  expect(await start(on, { resume: true, prompt: "carry on" })).toMatchObject({ ok: true, session: SESSION })
  const { args = [], prompt } = claude.seen().at(-1) ?? {}
  expect(args[args.indexOf("--resume") + 1]).toBe(SESSION)
  expect(prompt).toBe("carry on")
})

test("a conversation begun on OpenRouter resumes on the default model once OpenRouter no longer answers", async () => {
  const on = machine()
  const claude = fakeClaude(on, { answer: "RESULT: ok — begun" })
  await start(on)
  const path = transcriptPath(SESSION)
  if (!path) throw new Error("the session was not filed")
  appendFileSync(path, `\n${JSON.stringify({ type: "assistant", message: { model: "anthropic/claude-opus-5.6" } })}\n`)
  const modelOf = async (asked: Parameters<typeof start>[1]) => {
    await start(on, { resume: true, ...asked })
    const { args = [] } = claude.seen().at(-1) ?? {}
    return args.includes("--model") ? args[args.indexOf("--model") + 1] : ""
  }
  expect(await modelOf({})).toBe("default")
  expect(await modelOf({ model: "sonnet" }), "what is asked for wins").toBe("sonnet")
  expect(await modelOf({ environment: { ANTHROPIC_BASE_URL: "https://openrouter.ai/api" } })).toBe("")
})

test("a session with no conversation left to resume is told from one that failed", async () => {
  const on = machine()
  fakeClaude(on)
  expect(isFiled(SESSION)).toBe(false)
  const outcome = await start(on, { resume: true })
  expect([outcome.ok, isLost(outcome)]).toEqual([false, true])
})

test("a session past its time is killed, and keeps its price", async () => {
  const on = machine()
  fakeClaude(on, { events: [{ type: "result", total_cost_usd: 4.2, num_turns: 37 }], waits: "signal" })
  const outcome = await start(on, { timeoutMinutes: 0.02 })
  expect(outcome).toMatchObject({ timedOut: true, resulted: true, cost: 4.2, turns: 37, ok: false })
  expect(outcome.error).toBe("session killed after 0.02 min")
})

test("what a session left running ends with it, even when it succeeds", async () => {
  const on = machine()
  fakeClaude(on, { leaves: true, answer: "RESULT: ok — done" })
  expect((await start(on)).ok).toBe(true)
  await until(() => isGone(Number(readFileSync(join(on.root, "left"), "utf8"))), 3000)
})

test("a session outlives the runner that started it, and the next one reads its log to the end", async () => {
  const on = machine()
  fakeClaude(on, { events: [text("before")], waits: "go", answer: "RESULT: ok — done" })
  const log = join(on.root, "logs", "run.jsonl")
  const started = launch({ prompt: "work", cwd: on.root, log, session: SESSION, masking: masking() })
  await until(() => isThere(on, "ready") && readFileSync(log, "utf8").includes("before"))
  expect(isAlive(started)).toBe(true)
  // As `ponos.db` gives it back to a runner that knows nothing of it.
  const found = handleOf(JSON.parse(JSON.stringify(handleRecord(started))))
  expect(found).toEqual(started)
  const events: StreamEvent[] = []
  const adopted = adoptSession(started, masking(), { onEvent: (event) => events.push(event) })
  writeFileSync(join(on.root, "go"), "")
  expect(await adopted).toMatchObject({ ok: true, summary: "done", answer: "RESULT: ok — done" })
  // Its first step is in the journal already.
  expect(JSON.stringify(events)).not.toContain("before")
  expect(isAlive(started)).toBe(false)
})

test("a process just started, whose arguments are not there yet, is a session that begins", async () => {
  const beginning = spawn(process.execPath, [], { argv0: "", stdio: ["pipe", "ignore", "ignore"] })
  const pid = beginning.pid ?? 0
  expect(isAlive({ pid, session: SESSION })).toBe(true)
  const gone = once(beginning, "exit")
  beginning.kill("SIGKILL")
  // Not reaped yet: a zombie, with no arguments either.
  while (processState(pid) !== "Z" && processState(pid) !== "") continue
  expect(isAlive({ pid, session: SESSION })).toBe(false)
  await gone
  expect(isAlive({ pid, session: SESSION })).toBe(false)
})

test("a pid somebody else took is no session, nor is a record that says nothing", () => {
  machine()
  expect(isAlive({ pid: process.pid, session: SESSION })).toBe(false)
  expect(handleOf({})).toBeNull()
  // Signalling the group 1, or 0, would be signalling everybody.
  for (const pid of [0, 1, -4, "x"]) {
    expect(handleOf({ session_id: "s", pid, log: "l", stderr: "e", code: "c", cwd: "/" })).toBeNull()
  }
})

test("a listener that throws is dropped, and the session goes on", async () => {
  const on = machine()
  fakeClaude(on, { events: [text("one"), text("two")], answer: "RESULT: ok — done" })
  let told = 0
  const onEvent = () => {
    told += 1
    throw new Error("no")
  }
  expect((await start(on, {}, { onEvent })).ok).toBe(true)
  expect(told).toBe(1)
})

test("a prompt never reaches the command line, whatever its size", async () => {
  const on = machine()
  const claude = fakeClaude(on)
  const marker = `vite --port ${crypto.randomUUID()}`
  for (const prompt of [`Restart the server: ${marker}.`, `${marker} ${"x".repeat(300_000)}`]) {
    expect((await start(on, { prompt })).ok).toBe(true)
    const { args = [], prompt: got } = claude.seen().at(-1) ?? {}
    expect(got).toBe(prompt)
    expect(args.some((word) => word.includes(marker))).toBe(false)
  }
})

test("a session is not given the runner's own secrets, and what it prints of them is masked", async () => {
  const on = machine()
  const own = {
    PONOS_WEB_PASSWORD: "password-of-the-console",
    PONOS_WEB_TOKEN: "token-of-the-console",
    PONOS_GITHUB_TOKEN: "github_pat_token-of-github",
    PONOS_TELEGRAM_TOKEN: "token-of-telegram",
    PONOS_SLACK_TOKEN: "xoxb-token-of-slack",
  }
  for (const [name, value] of Object.entries({ ...own, UNRELATED: "kept" })) vi.stubEnv(name, value)
  const said = `${own.PONOS_SLACK_TOKEN} ${own.PONOS_GITHUB_TOKEN}`
  const claude = fakeClaude(on, { events: [text(said)], answer: `${said}\nRESULT: ok — done`, stderr: said })
  const heard: StreamEvent[] = []
  const outcome = await start(
    on,
    { environment: { NPM_TOKEN: "granted-by-the-vault" }, masking: masking(...Object.values(own)) },
    { onEvent: (event) => heard.push(event) },
  )
  const { environment } = claude.seen()[0] ?? { environment: {} }
  for (const name of Object.keys(own)) expect(environment).not.toHaveProperty(name)
  expect(environment).toMatchObject({ UNRELATED: "kept", NPM_TOKEN: "granted-by-the-vault" })
  const everywhere = [outcome.log, outcome.log.replace(".jsonl", ".err")].map((path) => readFileSync(path, "utf8"))
  for (const written of [...everywhere, JSON.stringify(heard), outcome.answer]) {
    expect(written).toContain(VAULT_MASK)
    for (const value of Object.values(own)) expect(written).not.toContain(value)
  }
})

test("what the runner adds wins over the shell it was started from", async () => {
  const on = machine()
  const claude = fakeClaude(on)
  vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-shell")
  vi.stubEnv("CLAUDE_CODE_EFFORT_LEVEL", "low")
  await start(on, { environment: { OPENROUTER_API_KEY: "sk-or-v1-configured" } })
  await start(on, { effort: "high" })
  const [first, second] = claude.seen().map(({ environment }) => environment)
  expect(first).toMatchObject({
    OPENROUTER_API_KEY: "sk-or-v1-configured",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    CLAUDE_CODE_EFFORT_LEVEL: "low",
  })
  expect(first?.["TMPDIR"]).toContain(SESSION.slice(0, 8))
  // An effort chosen is not to be overruled by a variable.
  expect(second).not.toHaveProperty("CLAUDE_CODE_EFFORT_LEVEL")
})

test("a session is told its share of the cores under every name its tests read", () => {
  expect(workersEnvironment(2)).toEqual(Object.fromEntries(WORKERS.map((name) => [name, "2"])))
  expect(workersEnvironment(0)["GOMAXPROCS"]).toBe("1")
  expect(inheritable({ A: "1", B: undefined, PONOS_WEB_TOKEN: "t" })).toEqual({ A: "1" })
})

test("a machine with no claude starts nothing", async () => {
  const on = machine()
  await expect(async () => start(on)).rejects.toThrow(NotStarted)
})

test("the CLI that cannot be started leaves its reason and its code", async () => {
  const on = machine()
  fakeClaude(on)
  writeFileSync(join(on.bin, "claude"), "#!/nowhere/at/all\n")
  expect(await start(on)).toMatchObject({ ok: false, code: 127 })
})

test("the command line is the one the Python writes", () => {
  machine()
  const plain = { permission_mode: "bypassPermissions", resume: false, model: "", max_budget_usd: 0 }
  const cases: [Asked, Record<string, unknown>][] = [
    [{}, plain],
    [{ resume: true, permissionMode: "plan" }, { ...plain, resume: true, permission_mode: "plan" }],
    [
      { chrome: false, tools: false, model: "opus", effort: "high", maxBudget: 2.5, mcpConfig: "/m.json", signed: true },
      { ...plain, chrome: false, tools: false, model: "opus", effort: "high", max_budget_usd: 2.5, mcp_config: "/m.json", attribution: true },
    ],
    [{ fork: { session: "p", anchor: "a" } }, { ...plain, fork: ["p", "a"] }],
  ]
  const theirs = python(
    "commands",
    cases.map(([, asked]) => asked),
  ) as string[][]
  expect(cases.map(([asked]) => settled(sessionCommand("/bin/claude", "s", asked)))).toEqual(theirs.map(settled))
})

test("a guarded session asks its hook before every tool", () => {
  const command = sessionCommand("claude", "s", { guard: "/rules.json" })
  const { hooks } = JSON.parse(command[command.indexOf("--settings") + 1] ?? "")
  expect(hooks.PreToolUse[0].matcher).toBe("*")
  expect(hooks.PreToolUse[0].hooks[0].command).toContain("/rules.json")
})

test("a group that will not end is killed once its grace is over, and one already gone costs nothing", async () => {
  machine()
  await endGroup(2 ** 22 + 1)
  const deaf = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); console.log('up'); setInterval(() => {}, 1000)"], {
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  })
  await new Promise((ready) => deaf.stdout.once("data", ready))
  const ended = new Promise((over) => deaf.once("exit", (_, signal) => over(signal)))
  await endGroup(deaf.pid ?? 0, 0.2)
  expect(await ended).toBe("SIGKILL")
})

test("a session that cannot be written down for a restart runs all the same", async () => {
  const on = machine()
  fakeClaude(on)
  const asked = { prompt: "work", cwd: on.root, log: join(on.root, "run.jsonl"), masking: masking() }
  expect((await runSession(asked, { track: locked })).ok).toBe(true)
})
