/** A project's own command in a worktree: its setup and its local CI. */

import { existsSync, readFileSync, statSync } from "node:fs"
import { delimiter, join } from "node:path"

import { docker } from "@ponos/core/agent"
import { expect, test, vi } from "vitest"

import {
  ciEnvironment,
  ciName,
  type CiPlan,
  cleanCi,
  inCiPlace,
  LABEL,
  planCi,
  runCi,
} from "../src/local-ci.ts"
import { planSetup, runSetup, type SetupPlan } from "../src/setup.ts"
import { executable, fake, folder, machine, write } from "./support.ts"

function planned(command: string): SetupPlan {
  const plan = planSetup(command, "/nowhere")
  if (!plan) throw new Error("nothing planned")
  return plan
}

test("the project's word comes first, then the repository's script, then nothing", async () => {
  const { root } = machine()
  expect(planSetup("  ", root)).toBeNull()
  write(root, { ".ponos/setup.sh": " \n" })
  expect(planSetup("", root)).toBeNull()

  write(root, { ".ponos/setup.sh": "echo from-script > ran.txt\n" })
  const script = planSetup("", root)
  expect(script).toMatchObject({ source: "repository", shown: ".ponos/setup.sh" })
  await runSetup(script ?? planned("false"), { workdir: root, log: join(root, "s.log"), minutes: 1 })
  expect(readFileSync(join(root, "ran.txt"), "utf8")).toBe("from-script\n")
  expect(planSetup(" uv sync ", root)).toMatchObject({ source: "project", shown: "uv sync" })
})

test("a setup that fails keeps the end of what it said, in a private log", async () => {
  const { root } = machine()
  const log = join(root, "logs", "s.log")
  const command = 'echo "$TOKEN $CI $PONOS_SETUP"; echo "ERR! no lockfile" >&2; exit 3'
  const ran = await runSetup(planned(command), { workdir: root, log, minutes: 1, secrets: { TOKEN: "given" } })
  expect(ran).toMatchObject({ ok: false, code: 3, timedOut: false })
  expect(ran.tail).toBe(`$ ${command}\ngiven true 1\nERR! no lockfile`)
  expect(statSync(log).mode & 0o777).toBe(0o600)
})

test("a command that cannot start is a failure, not a crash", async () => {
  const { root } = machine()
  const plan: SetupPlan = { argv: ["not-there"], shown: "not-there", source: "project" }
  const ran = await runSetup(plan, { workdir: root, log: join(root, "s.log"), minutes: 1 })
  expect(ran).toMatchObject({ ok: false, code: 127 })
  expect(readFileSync(join(root, "s.log"), "utf8")).toContain("not-there: spawn not-there ENOENT")
})

test("a setup that outlasts its time is killed with all it started, and said so", async () => {
  const { root } = machine()
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  try {
    const running = runSetup(planned("sleep 30 & echo $! > child; wait"), {
      workdir: root,
      log: join(root, "s.log"),
      minutes: 0,
    })
    const child = () => (existsSync(join(root, "child")) ? Number(readFileSync(join(root, "child"), "utf8")) : 0)
    while (!child()) await new Promise(setImmediate)
    vi.advanceTimersByTime(60_000)
    const ran = await running
    expect(ran).toMatchObject({ ok: false, code: -9, timedOut: true })
    expect(ran.tail).toContain("[ponos] setup stopped after 1 minutes")
    while (isAlive(child())) await new Promise(setImmediate)
  } finally {
    vi.useRealTimers()
  }
})

function isAlive(pid: number): boolean {
  try {
    return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8"))
  } catch {
    return false
  }
}

const TICKET = "1234abcd".repeat(4)

test("a declared CI comes first, then act on the workflows, then nothing", () => {
  const on = machine()
  const declared = { argv: ["sh", "-c", "make ci"], shown: "make ci", source: "project" }
  expect(planCi("  make ci ", on.root, TICKET)).toEqual(declared)
  write(on.root, { ".github/workflows/ci.yml": "on: push\n" })
  expect(planCi("", on.root, TICKET), "no act installed").toBeNull()
  const act = executable(join(on.bin, "act"), "#!/bin/sh\n")
  expect(planCi("", folder(), TICKET), "act with no workflow to read").toBeNull()
  expect(planCi("", on.root, TICKET)).toEqual({
    argv: [act, "--rm", "--container-options", `--label ${LABEL}=${ciName(TICKET)}`],
    shown: "act",
    source: "act",
  })
})

test("a CI is named after its ticket and keeps the end of what it said", async () => {
  const { root } = machine()
  const log = join(root, "ci.log")
  const count = "i=1; while [ $i -le 500 ]; do echo $i; i=$((i+1)); done"
  const command = `${count}; echo "$COMPOSE_PROJECT_NAME $PONOS_CI_NAME $CI"; exit 4`
  const run = (declared: string) => {
    const plan = { argv: ["sh", "-c", declared], shown: declared, source: "project" } satisfies CiPlan
    return runCi(plan, { workdir: root, name: "ponos-ci-abc", log, minutes: 1 })
  }
  const red = await run(command)
  expect(red).toMatchObject({ ok: false, code: 4 })
  expect(red.tail.split("\n")).toHaveLength(200)
  expect(red.tail).toMatch(/^302\n[^]*\n500\nponos-ci-abc ponos-ci-abc true$/)
  expect(readFileSync(log, "utf8"), "all of it is in the log").toMatch(/^1\n2\n/)
  expect(await run("true")).toMatchObject({ ok: true, code: 0, tail: "" })
  const long = await run('i=0; while [ $i -lt 300 ]; do printf "%0999dé\\n" $i; i=$((i+1)); done')
  expect(Array.from(long.tail)).toHaveLength(20_000)
  expect(long.tail).not.toContain("�")
})

test("the runner's own code is taken off the CI's PYTHONPATH, and what the project gives is not", () => {
  machine()
  const [installed, theirs] = [folder(), folder()]
  write(installed, { "ponos/__init__.py": "" })
  vi.stubEnv("PYTHONPATH", [installed, theirs].join(delimiter))
  expect(ciEnvironment("n")["PYTHONPATH"]).toBe(theirs)
  vi.stubEnv("PYTHONPATH", installed)
  expect(ciEnvironment("n")).not.toHaveProperty("PYTHONPATH")
  expect(ciEnvironment("n", { PYTHONPATH: installed })["PYTHONPATH"]).toBe(installed)
})

test("Docker is absent, down or there, and asked once a minute", async () => {
  const on = machine()
  expect(await docker({ fresh: true })).toMatchObject({ installed: false, running: false })
  const said = fake(on, "docker", [{ when: "info", err: "warning\npermission denied", code: 1 }])
  expect(await docker(), "the last answer still holds").toMatchObject({ installed: false })
  const down = { installed: true, running: false, version: "", error: "permission denied" }
  expect(await docker({ fresh: true })).toEqual(down)
  said.answer([{ when: "info", out: "29.0.0\n" }])
  expect(await docker({ fresh: true })).toEqual({ installed: true, running: true, version: "29.0.0", error: "" })
})

test("what a CI left is removed by its names alone", async () => {
  const on = machine()
  expect(await cleanCi("ponos-ci-abc"), "no docker").toBe(0)
  const said = fake(on, "docker", [
    { when: "ps -aq --filter label=ponos.ci=ponos-ci-abc", out: "c1\n" },
    { when: "ps -aq --filter name=^/?ponos-ci-abc", out: "c2\nc1\n" },
    { when: "network ls -q --filter label=com.docker.compose.project=ponos-ci-abc", out: "n1\n" },
    { when: "ps -aq" },
    { when: "ls -q" },
    { when: "rm -f -v c1 c2", out: "c1\nc2\n" },
    { when: "network rm n1", out: "n1\n" },
  ])
  expect(await cleanCi("ponos-ci-abc")).toBe(3)
  const removals = said.calls().map((call) => call.args.join(" ")).filter((args) => /\brm\b/.test(args))
  expect(removals, "no volume was found: none is removed").toEqual(["rm -f -v c1 c2", "network rm n1"])
})

test("a local CI waits for a place when the machine has none left, and the others go on", async () => {
  machine()
  const order: string[] = []
  let second: Promise<unknown> = Promise.resolve()
  await inCiPlace(1, async () => {
    await new Promise<void>((waited) => {
      second = inCiPlace(1, async () => order.push("second"), { waiting: waited, every: 0.02 })
    })
    order.push("first")
  })
  await second
  expect(order).toEqual(["first", "second"])
  const both = await inCiPlace(2, (one) => inCiPlace(2, async (other) => [one, other]))
  expect(both, "two places, two runs at once").toEqual([0, 1])
  await expect(inCiPlace(1, () => Promise.reject(new Error("broke")))).rejects.toThrow("broke")
  expect(await inCiPlace(1, async (place) => place), "a run that broke gave its place back").toBe(0)
})
