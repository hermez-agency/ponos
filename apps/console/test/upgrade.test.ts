/**
 * An update started from the page: what it waits for, what it says, and what it leaves to the
 * daemon — the cases of `test_update.py` and `test_config.py` about `web/upgrade.py`.
 *
 * The installation is a double, and so is the restart: nothing here is replaced or started.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { installing } from "@ponos/db"
import { type Installed, type Look, look, remember } from "@ponos/db/versions"
import { expect, test, vi } from "vitest"

import { folder } from "../../../packages/db/test/support.ts"
import { Refusal } from "../src/server/answers.ts"
import type { PonosConsole } from "../src/server/console.ts"
import type { Daemon } from "../src/server/daemon.ts"
import { Hub } from "../src/server/hub.ts"
import { repositoryPage, Upgrade } from "../src/server/upgrade.ts"

const OLD = "a".repeat(40)
const NEW = "b".repeat(40)
const NEWER = look({ current: OLD, latest: NEW, tag: "2.1.0", behind: 2, commits: ["Un", "Deux"] })

let root = ""
/** The installation the case set, null for a checkout. */
const double = vi.hoisted(() => ({ installed: (): Installed | null => null }))
vi.mock("@ponos/db/versions", async (original) => {
  const real = await original<typeof import("@ponos/db/versions")>()
  return { ...real, installed: () => double.installed(), waiting: (state: string) => real.waiting(state, double.installed()) }
})
double.installed = () => {
  if (!root) return null
  const current = { root, version: "2.0.0", commit: OLD, repository: "https://github.com/acme/ponos.git" }
  return { versions: root, app: join(root, "app"), current: current as Installed["current"] }
}

interface Given {
  /** What the daemon answers when it is asked to install. */
  install?: () => Promise<Look & { error: string; left: string[] }>
  found?: Look
  container?: boolean
  automatic?: boolean
}

function upgrading({ install = async () => ({ ...NEWER, error: "", left: ["a.service was edited: left alone"] }), found = NEWER, container = false, automatic = true }: Given = {}) {
  const state = folder()
  root = folder()
  remember(state, found)
  const said: string[] = []
  const hub = new Hub()
  const commands = { busy: false }
  const chats = { running: 0 }
  const daemon = {
    look: vi.fn(async () => found),
    install: vi.fn(install),
    reload: vi.fn(async () => {}),
  } satisfies Partial<Daemon>
  const console = {
    state,
    hub,
    commands,
    chats,
    daemon: daemon as Partial<Daemon> as Daemon,
    machine: { environment: container ? { PONOS_CONTAINER: "1" } : {}, home: root },
    config: { runner: { auto_update: automatic, update_channel: "release" } },
    journal: (line: string) => said.push(line),
  } as unknown as PonosConsole
  const restart = vi.fn()
  const make = () => new Upgrade(console, { restart, poll: 0.02 })
  const published = vi.spyOn(hub, "publish")
  return { chats, commands, daemon, hub, make, published, restart, state, upgrade: make() }
}

const phase = (upgrade: Upgrade) => upgrade.progress().phase
const detail = (upgrade: Upgrade) => upgrade.progress().detail

test("a click waits for what a restart would cut, then the version is put in place and both restart", async () => {
  const { chats, commands, daemon, make, restart, state, upgrade } = upgrading()
  commands.busy = true
  expect(upgrade.start().phase).toBe("waiting")
  await expect.poll(() => detail(upgrade)).toBe("a command is running")
  expect(() => upgrade.start(), "one at a time").toThrow("already under way")

  chats.running = 1
  commands.busy = false
  await expect.poll(() => detail(upgrade)).toBe("a conversation turn is being answered")
  const held = installing(state)
  chats.running = 0
  await expect.poll(() => detail(upgrade)).toBe("the daemon is installing an update")
  expect(daemon.install).not.toHaveBeenCalled()
  held.release()

  await expect.poll(() => restart.mock.calls.length, { timeout: 5000 }).toBe(1)
  expect(phase(upgrade)).toBe("restarting")
  expect(daemon.look).toHaveBeenCalledWith("release", true)
  expect(daemon.install).toHaveBeenCalledWith("release")
  expect(daemon.reload).toHaveBeenCalledOnce()
  const { log, target } = upgrade.progress()
  expect(target).toBe("2.1.0")
  expect(log.join("\n")).toContain("a.service was edited: left alone")

  // The process that comes back says it landed, once.
  const again = make()
  again.watch()
  again.stop()
  expect(again.progress()).toMatchObject({ phase: "done", detail: "2.1.0" })
  const later = make()
  later.watch()
  later.stop()
  expect(phase(later)).toBe("idle")
})

test("what still waits can be called off, and nothing is installed", async () => {
  const { commands, daemon, upgrade } = upgrading()
  commands.busy = true
  upgrade.start()
  await expect.poll(() => detail(upgrade)).toBe("a command is running")
  upgrade.cancel()
  await expect.poll(() => phase(upgrade)).toBe("idle")
  expect(daemon.install).not.toHaveBeenCalled()
  expect(() => upgrade.cancel()).toThrow("no longer waiting")
})

test("an update that failed says why, in the page and in its log, and can be asked again", async () => {
  const { restart, state, upgrade } = upgrading({
    install: async () => ({ ...NEWER, error: "it does not start: back on aaaaaaaa", left: [] }),
  })
  upgrade.start()
  await expect.poll(() => phase(upgrade)).toBe("failed")
  expect(upgrade.progress().error).toContain("back on aaaaaaaa")
  expect(upgrade.progress().log.some((line) => line.includes("failed:"))).toBe(true)
  expect(readFileSync(join(state, "web", "update.log"), "utf8")).toContain("failed:")
  expect(restart).not.toHaveBeenCalled()
  expect(upgrade.start()).toMatchObject({ phase: "downloading", error: "" })
})

test("a daemon that took the installation in between is waited for, one that is not there is said", async () => {
  let asked = 0
  const taken = upgrading({
    install: async () => {
      asked += 1
      if (asked === 1) throw new Refusal(409, "the daemon is installing an update")
      return { ...NEWER, error: "", left: [] }
    },
  })
  taken.upgrade.start()
  await expect.poll(() => taken.restart.mock.calls.length, { timeout: 5000 }).toBe(1)
  expect(asked).toBe(2)

  const { daemon, upgrade } = upgrading()
  daemon.look.mockRejectedValue(new Refusal(503, "the daemon does not answer"))
  upgrade.start()
  await expect.poll(() => phase(upgrade)).toBe("failed")
  expect(upgrade.progress().error).toBe("the daemon does not answer")
})

test("where it cannot be done here, the page shows what to type and nothing starts", () => {
  const { upgrade } = upgrading()
  expect(upgrade.offer()).toMatchObject({ available: true, automatic: true, manual: "", command: "ponos update", latest: "bbbbbbbb", behind: 2 })
  expect(upgrade.offer().notes).toBe("https://github.com/acme/ponos/releases/tag/2.1.0")
  expect(upgrade.offer(false)).toMatchObject({ automatic: false, manual: "an update is started from the machine the runner is on" })

  const image = upgrading({ container: true }).upgrade
  expect(image.offer()).toMatchObject({ automatic: false, command: "docker compose pull && docker compose up -d" })
  expect(() => image.start()).toThrow("a new version is a new image")

  const { upgrade: newest } = upgrading({ found: look({ current: OLD, latest: OLD }) })
  expect(() => newest.start()).toThrow("already the newest version")

  const { upgrade: unpacked } = upgrading()
  root = ""
  expect(unpacked.offer()).toMatchObject({ automatic: false, manual: expect.stringContaining("not installed by install.sh") })
})

test("the look of every quarter of an hour is told once to the page, and not made with the updates off", async () => {
  const { daemon, published, state, upgrade } = upgrading({ found: look({ current: OLD, latest: OLD }) })
  daemon.look.mockImplementation(async () => {
    remember(state, NEWER, { clock: false })
    return NEWER
  })
  await upgrade.look()
  await upgrade.look()
  expect(daemon.look, "not the daemon's own look").toHaveBeenCalledWith("release", false)
  expect(published.mock.calls.filter(([kind]) => kind === "upgrade")).toHaveLength(1)

  const off = upgrading({ automatic: false })
  await off.upgrade.look()
  expect(off.daemon.look).not.toHaveBeenCalled()
})

/** What an open page is sent when it reconnects to this process, which numbers its events from the start again. */
async function replayed(hub: Hub): Promise<Record<string, unknown>[]> {
  const channel = hub.subscribe(40)
  const said: Record<string, unknown>[] = []
  for (let event = await channel.next(1); event; event = await channel.next(1)) if (event.kind === "upgrade") said.push({ ...event.payload })
  hub.unsubscribe(channel)
  return said
}

test("a page open since before the daemon updated by itself is told that nothing is on offer any more", async () => {
  // The daemon installed the version the page still offers, and restarted this console: no
  // marker, and a look that finds nothing new. Clicked, that offer answered 409.
  const { hub, upgrade } = upgrading({ found: look({ current: OLD, latest: OLD, tag: "2.0.0" }) })
  upgrade.watch()
  upgrade.stop()
  expect(await replayed(hub)).toEqual([expect.objectContaining({ available: false, phase: "idle", current: "aaaaaaaa" })])

  // With the updates off there is no look at all, and it is said the same.
  const off = upgrading({ automatic: false, found: look({ current: OLD, latest: OLD }) })
  off.upgrade.watch()
  off.upgrade.stop()
  expect(await replayed(off.hub)).toHaveLength(1)
})

test("what the daemon found on its own is told to the page too", async () => {
  const { published, state, upgrade } = upgrading({ found: look({ current: OLD, latest: OLD }) })
  upgrade.watch()
  upgrade.stop()
  remember(state, NEWER)
  await upgrade.look()
  expect(published).toHaveBeenLastCalledWith("upgrade", expect.objectContaining({ available: true, tag: "2.1.0" }))
})

test("a micro-version has notes of its own", () => {
  const { upgrade } = upgrading({ found: { ...NEWER, tag: "2.0.1-next.3" } })
  expect(upgrade.offer().notes).toBe("https://github.com/acme/ponos/releases/tag/2.0.1-next.3")
})

test("a marker nobody can read is no update that landed", () => {
  const { state, upgrade } = upgrading()
  mkdirSync(join(state, "web"), { recursive: true })
  writeFileSync(join(state, "web", "upgrade.json"), "{")
  upgrade.watch()
  upgrade.stop()
  expect(phase(upgrade)).toBe("idle")
})

test("a repository's page is GitHub's, however its address is written", () => {
  for (const address of ["https://github.com/acme/ponos.git", "git@github.com:acme/ponos.git", "ssh://git@github.com/acme/ponos"]) {
    expect(repositoryPage(address)).toBe("https://github.com/acme/ponos")
  }
  expect(repositoryPage("https://gitlab.com/acme/ponos")).toBe("")
})
