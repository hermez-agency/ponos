/** `health/machine.ts`: what this computer gives a session — `tests/test_health.py` and the doctor's cases beside it. */

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import type { AddressInfo } from "node:net"
import { dirname, join } from "node:path"

import { problemsIn, serviceCheck } from "@ponos/core/agent"
import { expect, onTestFinished, test, vi } from "vitest"

import { missingChromium } from "../src/browser/chromium.ts"
import { filled, makeFix, tightenState } from "../src/health/index.ts"
import {
  browserChecks,
  computerChecks,
  desktopChecks,
  diskChecks,
  dockerCheck,
  freeCheck,
  loadCheck,
  logsCheck,
  memoryCheck,
  orcaChecks,
  priorityCheck,
  privateChecks,
  profileChecks,
  runnerChecks,
  toolChecks,
  workersCheck,
} from "../src/health/machine.ts"
import { leaseDesktop } from "../src/orca.ts"
import { installationOf, linesOf, verdicts } from "./health-support.ts"
import { config, executable, fake, type Machine, machine, write } from "./support.ts"

vi.mock(import("../src/browser/chromium.ts"), async (original) => ({ ...(await original()), missingChromium: vi.fn(() => "") }))

const modeOf = (path: string) => statSync(path).mode & 0o777
const french = readFileSync(join(import.meta.dirname, "../../console/src/lib/health-french.ts"), "utf8")

test("the tools the machine lacks", async () => {
  const on = machine()
  expect(verdicts(await toolChecks(on.state))).toEqual(["machine.git ok", "machine.ffmpeg info"])
  expect((await toolChecks(on.state))[0]?.params["version"]).toMatch(/^git version/)
  fake(on, "ffmpeg", [])
  rmSync(join(on.bin, "git"))
  expect(verdicts(await toolChecks(on.state))).toEqual(["machine.git error", "machine.ffmpeg ok"])
})

test("ffmpeg missing is a loss only once a video was sent", async () => {
  const { state } = machine()
  const folder = join(state, "web", "attachments", "chat")
  write(folder, { "1-notes.txt": "x" })
  expect(verdicts(await toolChecks(state)), "a document is no video").toContain("machine.ffmpeg info")
  write(folder, { "2-demo.mp4": "x" })
  expect(verdicts(await toolChecks(state))).toContain("machine.ffmpeg warn")
})

test("Docker that does not answer is a warning only for a local CI that wants it", () => {
  const silent = { installed: true, running: false, version: "", compose: false, error: "permission denied" }
  expect(dockerCheck(silent, false).state).toBe("info")
  expect(dockerCheck(silent, true)).toMatchObject({ state: "warn", evidence: "permission denied" })
  const answers = { ...silent, running: true, version: "29.0.0", error: "" }
  expect(dockerCheck(answers, true)).toMatchObject({ state: "ok", params: { version: "29.0.0" } })
})

test("whether Ponos's browser can start, and how to install it", () => {
  const on = machine()
  const ponos = config(on)
  const chrome = { browser: { ...ponos.browser, default: "chrome" as const } }
  const cases = [
    ["Playwright cannot be loaded here", "warn", "info"],
    ["Playwright's Chromium is not downloaded", "warn", "info"],
    ["", "ok", "ok"],
  ] as const
  for (const [missing, wanted, otherwise] of cases) {
    vi.mocked(missingChromium).mockReturnValue(missing)
    const [asked] = browserChecks(ponos, false)
    const [quiet] = browserChecks(chrome, false)
    expect([asked?.state, quiet?.state], missing).toEqual([wanted, otherwise])
    for (const one of [asked, quiet]) {
      if (!one) throw new Error("nothing said")
      if (missing.includes("downloaded")) expect(filled(one, one.steps[0] ?? "")).toMatch(/cli\.js install chromium/)
      if (one.state === "ok") continue
      for (const sentence of [one.title, one.said, one.cause, ...one.steps].filter(Boolean)) expect(french).toContain(`"${sentence}"`)
    }
  }
  expect(browserChecks(ponos, true), "nothing about what the image cannot install").toEqual([])
})

test("a container's browser is judged by its profiles and a real start", async () => {
  const on = machine()
  const broken = join(on.root, "broken")
  executable(
    join(on.bin, "playwright-mcp"),
    `#!${process.execPath}
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id } = JSON.parse(line)
  if (id === undefined) return
  const isError = require("node:fs").existsSync(${JSON.stringify(broken)})
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result: { isError, content: [{ type: "text", text: isError ? "Missing X server" : "### Page" }] } }))
})
`,
  )
  const desk = installationOf({ on, container: true, text: "[browsers.default]\n" })
  const folder = desk.config.browsers.profiles["default"]?.folder ?? ""
  expect(await profileChecks(desk)).toMatchObject([{ state: "warn", said: expect.stringContaining("No folder yet") }])
  mkdirSync(folder, { recursive: true })
  writeFileSync(broken, "")
  expect(await profileChecks(desk)).toMatchObject([{ state: "warn", evidence: "Missing X server" }])
  rmSync(broken)
  const [works] = await profileChecks(desk)
  expect(works).toMatchObject({ state: "ok", params: { names: "default" } })

  const none = { ...desk, config: config(on) }
  expect(await profileChecks(none)).toMatchObject([{ state: "warn", steps: [expect.stringContaining("PONOS_BROWSER_PROFILES")] }])
  expect(await profileChecks({ ...none, container: false }), "a machine that declares none has nothing to check").toEqual([])
})

test("computer use is said only once it is on, step by step", async () => {
  const on = machine()
  const asked = (more = "") => computerChecks(config(on, `[computer]\nenabled = true\n${more}`))
  expect(await computerChecks(config(on))).toEqual([])
  expect(linesOf(await asked())).toContain("Cua Driver is not found: `cua-driver`.")
  fake(on, "cua-driver", [])
  expect(linesOf(await asked())).toContain("no application is allowed")
  const systemctl = fake(on, "systemctl", [{ when: "", out: "failed\n", code: 3 }])
  const allowed = 'background = ["Firefox"]\n'
  expect(verdicts(await asked(allowed))).toEqual(["machine.computer warn"])
  systemctl.answer([{ when: "", out: "active\n" }])
  expect(linesOf(await asked(allowed))).toContain("ok machine.computer Computer use: Cua Driver answers: 1 in the background, 0")
})

test("Orca left on is named with the command that turns it off, and never switched from here", async () => {
  const on = machine()
  const value = join(on.root, "value")
  const orca = (said: string) => {
    writeFileSync(value, said)
    executable(join(on.bin, "gsettings"), `#!/bin/sh\n[ "$1" = get ] && cat "${value}" && exit 0\nprintf %s "$4" > "${value}"\n`)
  }
  expect(await orcaChecks(), "no GNOME here").toEqual([])
  executable(join(on.bin, "orca"), "#!/bin/sh\n")
  fake(on, "systemctl", [{ when: "", out: "" }])
  orca("true")
  expect(await orcaChecks()).toMatchObject([{ code: "machine.orca", steps: [expect.stringContaining("ponos computer orca off")] }])
  expect(readFileSync(value, "utf8")).toBe("true")
  const rules = join(on.root, "rules.json")
  writeFileSync(rules, JSON.stringify({ computer: true }))
  const lease = await leaseDesktop(rules)
  expect(await orcaChecks(), "a session is driving: nothing to say").toEqual([])
  await lease.release()
  orca("false")
  expect(await orcaChecks()).toEqual([])
})

test("the desktop the Machine page relays, there or not, with or without a second factor", async () => {
  const on = machine()
  const server = createServer((socket) => socket.end()).listen(0, "127.0.0.1")
  await new Promise((ready) => server.once("listening", ready))
  onTestFinished(() => void server.close())
  const { port } = server.address() as AddressInfo
  const asked = (address: string, secrets = {}) => desktopChecks(config(on, `[machine]\ndesktop = "${address}"\n`, secrets))
  expect(await desktopChecks(config(on))).toEqual([])
  expect(await asked(`127.0.0.1:${port}`)).toMatchObject([{ state: "ok", steps: [expect.stringContaining("ponos machine totp")] }])
  const [guarded] = await asked(`127.0.0.1:${port}`, { PONOS_MACHINE_TOTP: "JBSWY3DPEHPK3PXP" })
  expect(guarded).toMatchObject({ state: "ok", steps: [] })
  expect(await asked("127.0.0.1:9")).toMatchObject([{ state: "warn", params: { address: "127.0.0.1:9" } }])
})

test("the disk's room, what holds it and what tidies it", async () => {
  const on = machine()
  const { runner } = config(on)
  expect(freeCheck(runner, 90_000).state).toBe("ok")
  expect(freeCheck(runner, 1000).state, "no ticket starts under the floor").toBe("error")
  expect(freeCheck({ min_free_disk_mb: 0 }, 1000).state).toBe("info")
  expect(freeCheck(runner, null).state, "the guard cannot tell").toBe("warn")
  const quiet = { ...runner, docker_prune: false, min_free_disk_mb: 0 }
  const found = await diskChecks(quiet, on.state)
  expect(problemsIn(found)).toBe(0)
  expect(verdicts(found)).toContain("machine.residue ok")
  writeFileSync(join(on.state, "tidied"), "")
  const tidied = (await diskChecks(quiet, on.state)).find(({ said }) => said.startsWith("Last tidied"))
  expect(tidied?.params["at"]).toContain(String(new Date().getFullYear()))
  expect(verdicts(await diskChecks({ ...quiet, log_retention_days: 0 }, on.state))).toContain("machine.tidy warn")
  mkdirSync(join(on.state, "worktrees", "leftover", "node_modules"), { recursive: true })
  expect(verdicts(await diskChecks(quiet, on.state))).toContain("machine.residue warn")
})

test("an orphan counts with the residue", async () => {
  const on = machine()
  write(join(on.state, "worktrees", "site-11111111"), { ".git": "gitdir: /nowhere/.git/worktrees/site\n", "app.php": "x" })
  mkdirSync(join(on.state, "worktrees", "left-22222222", "var"), { recursive: true })
  const found = await diskChecks({ ...config(on).runner, docker_prune: false }, on.state)
  expect(found.find(({ code }) => code === "machine.residue")).toMatchObject({ state: "warn", params: { count: "2" } })
})

test("logs over their ceiling are said, and whether the next rotation can do anything", () => {
  const ceiling = { log_max_mb: 1 }
  expect(logsCheck(ceiling, 1024, null).state).toBe("ok")
  const over = logsCheck(ceiling, 3 * 1024 ** 2, null)
  expect(over).toMatchObject({ state: "warn", said: expect.stringContaining("next rotation") })
  const blocked = { at: 1, removed: 3, freed: 30, size: 7, cap: 10, blocked: true }
  expect(logsCheck(ceiling, 3 * 1024 ** 2, blocked).said).toContain("nothing more is removed")
})

// -- what other accounts can read --------------------------------------------------

/** A state directory as a launch leaves it, with those files under it. */
function kept(modes: Record<string, number>): Machine {
  const on = machine()
  for (const [name, mode] of Object.entries(modes)) {
    write(on.state, { [name]: `#!/bin/sh\necho ${name}\n` })
    chmodSync(join(on.state, name), mode)
    for (let at = dirname(join(on.state, name)); at !== on.state; at = dirname(at)) chmodSync(at, 0o700)
  }
  chmodSync(on.state, 0o700)
  return on
}

test("what others can read in the state is said, and closed once confirmed", async () => {
  const [shot, readme] = ["web/attachments/talk/abc-screenshot.png", "worktrees/ticket/README.md"]
  const on = kept({ [shot]: 0o600, [readme]: 0o644 })
  const { state } = on
  expect(verdicts(privateChecks(state))).toEqual(["machine.private ok"])
  chmodSync(join(state, shot), 0o664)
  chmodSync(join(state, "web", "attachments"), 0o775)
  chmodSync(join(state, "worktrees", "ticket"), 0o755)
  const [found] = privateChecks(state)
  expect(found, "a clone's files are the project's: not walked").toMatchObject({
    state: "warn",
    params: { count: "2" },
    fix: { action: "state_private" },
  })
  chmodSync(state, 0o755)
  expect(verdicts(privateChecks(state))).toEqual(["machine.private error"])
  const desk = installationOf({ on })
  for (const file of readdirSync(state)) if (file.startsWith("ponos.db")) chmodSync(join(state, file), 0o600)
  await expect(makeFix(desk, { action: "state_private", confirmed: false })).rejects.toThrow("once it is confirmed")
  expect(modeOf(state)).toBe(0o755)
  expect(await makeFix(desk, { action: "state_private", confirmed: true })).toBe("3 entries tightened")
  expect([modeOf(state), modeOf(join(state, shot)), modeOf(join(state, readme))]).toEqual([0o700, 0o600, 0o644])
  expect(verdicts(privateChecks(state))).toEqual(["machine.private ok"])
})

test("a checkout is not walked, and the folder that holds it must be closed", () => {
  const { state } = kept(Object.fromEntries(["worktrees", "scratch", "orphans"].map((name) => [`${name}/site/README.md`, 0o644])))
  for (const name of ["worktrees", "scratch", "orphans"]) chmodSync(join(state, name, "site"), 0o755)
  expect(verdicts(privateChecks(state))).toEqual(["machine.private ok"])
  chmodSync(join(state, "orphans"), 0o755)
  expect(privateChecks(state)).toMatchObject([{ state: "warn", params: { shown: "orphans" } }])
})

test("tightening changes modes and nothing else: links and live checkouts are left alone", () => {
  const modes = {
    "logs/one.jsonl.code": 0o664,
    "orca.lock": 0o664,
    "github/bin/gh": 0o755,
    "orphans/site/run.sh": 0o775,
    "orphans/site/object": 0o444,
    "worktrees/site/run.sh": 0o775,
    "scratch/site/run.sh": 0o775,
  }
  const { root, state } = kept(modes)
  const outside = join(root, "outside")
  write(outside, { "shared.txt": "not Ponos's" })
  chmodSync(join(outside, "shared.txt"), 0o644)
  chmodSync(outside, 0o755)
  for (const [name, target] of [["file", "shared.txt"], ["folder", "."], ["nowhere", "gone"]] as const) {
    symlinkSync(join(outside, target), join(state, "logs", name))
  }
  const there = readdirSync(state, { recursive: true }).length
  expect(tightenState(state)).toMatchObject({ refused: 0 })
  expect(Object.fromEntries(Object.keys(modes).map((name) => [name, modeOf(join(state, name))]))).toEqual({
    "logs/one.jsonl.code": 0o600,
    "orca.lock": 0o600,
    "github/bin/gh": 0o700,
    "orphans/site/run.sh": 0o700,
    "orphans/site/object": 0o400,
    "worktrees/site/run.sh": 0o775,
    "scratch/site/run.sh": 0o775,
  })
  expect([modeOf(join(outside, "shared.txt")), modeOf(outside)]).toEqual([0o644, 0o755])
  expect(readdirSync(state, { recursive: true }), "nothing removed").toHaveLength(there)
  expect(existsSync(join(outside, "shared.txt"))).toBe(true)
})

// -- the guards and the daemon --------------------------------------------------------

test("memory and load say when they are short, and when they cannot tell", () => {
  const { runner } = config(machine())
  const memory = (free: number | null) => linesOf([memoryCheck(runner, free)])
  expect(memory(100)).toMatch(/^warn .*100 MB available, under runner\.min_free_memory_mb \(2048 MB\)/)
  expect(memory(4096)).toMatch(/^ok .*4096 MB available \(a session starts above 2048 MB\)/)
  expect(memory(null)).toMatch(/^info .*the memory guard cannot tell/)
  expect(memoryCheck({ min_free_memory_mb: 0 }, 100).state).toBe("info")
  const load = (measured: number) => linesOf([loadCheck(runner, { load: measured, cores: 20 })])
  expect(load(74)).toMatch(/^warn .*Load 74\.0 on 20 cores, above runner\.max_load_per_core \(1\.5, so 30\)/)
  expect(load(12)).toMatch(/^ok .*Load 12\.0 on 20 cores \(a session starts at 30 or below\)/)
  expect(loadCheck({ max_load_per_core: 0 }, { load: 74, cores: 20 }).state).toBe("info")
})

test("how many workers a session is given", () => {
  const room = { cores: 20, free: 30_000 }
  const said = (given: object) => linesOf([workersCheck({ session_workers: 0, max_concurrent: 15, ...given }, room)])
  expect(said({})).toContain("take 8 workers at most, fewer beside others: 20 cores shared by the sessions")
  expect(said({ session_workers: 6 })).toContain("runner.session_workers = 6")
})

test("a daemon that does not run, and the places it holds", async () => {
  expect(serviceCheck({ enabled: "enabled", active: "active" })).toMatchObject({ state: "ok" })
  const stopped = serviceCheck({ enabled: "enabled", active: "failed" })
  expect(stopped, "enabled is not enough").toMatchObject({ state: "error", said: expect.stringContaining("not running") })
  expect(serviceCheck({ enabled: "disabled", active: "" }).state).toBe("error")

  const on = machine()
  const desk = installationOf({ on, text: "[runner]\nmax_concurrent = 3\n" })
  // No systemd, and no daemon: nothing takes a ticket.
  const [alone] = await runnerChecks(desk)
  expect(alone).toMatchObject({ code: "machine.runner", state: "warn", said: expect.stringContaining("ponos daemon") })
  expect((await runnerChecks({ ...desk, container: true }))[0]).toMatchObject({ code: "machine.runner", state: "ok" })

  // The command with no user session behind it, as under WSL: the background daemon is what there is.
  fake(on, "systemctl", [{ when: "show-environment", err: "Failed to connect to bus", code: 1 }])
  expect((await runnerChecks(desk))[0]).toMatchObject({ code: "machine.runner", state: "warn" })

  fake(on, "systemctl", [
    { when: "show-environment", out: "" },
    { when: "is-enabled", out: "enabled\n" },
    { when: "ActiveState", out: "ActiveState=active\nSubState=running\nNRestarts=0\n" },
    { when: "Nice", out: "Nice=10\nIOSchedulingClass=3\n" },
  ])
  const found = await runnerChecks(desk)
  expect(verdicts(found)).toEqual([
    "machine.places info",
    "machine.runner ok",
    "machine.priority ok",
    "settings.permissions info",
    "settings.workers info",
    "settings.progress info",
  ])
  expect(found[0]?.params).toMatchObject({ places: "3" })
})

function ranked(given: Record<string, string>): string {
  const found = priorityCheck(given)
  return found ? linesOf([found]) : ""
}

test("the rank the sessions run at", () => {
  const shown = { Nice: "10", CPUWeight: "20", IOSchedulingClass: "3", MemoryHigh: String(18 * 2 ** 30) }
  expect(ranked(shown)).toContain("ok machine.priority Priority: Sessions in the background: nice 10, CPUWeight 20, I/O idle, MemoryHigh 18.0 GB.")
  const former = { Nice: "0", CPUWeight: "[not set]", IOSchedulingClass: "2", MemoryHigh: "infinity" }
  expect(ranked(former)).toMatch(/^warn .*MemoryHigh infinity/)
  expect(priorityCheck(former)?.steps[0]).toContain("ponos service on")
  expect(priorityCheck({}), "no systemd, nothing to say").toBeNull()
})
