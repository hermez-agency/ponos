/** `health/installation.ts`: channels, version, database and what was left running — `tests/test_health.py`. */

import { execFileSync, spawn } from "node:child_process"
import { copyFileSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { Http, problemsIn } from "@ponos/core/agent"
import { claim, drift, KNOWN_VERSION, openDatabase } from "@ponos/db"
import { expect, onTestFinished, test, vi } from "vitest"

import { makeFix, unopened } from "../src/health/index.ts"
import { answererChecks, databaseChecks, notificationChecks, strayChecks, versionChecks } from "../src/health/installation.ts"
import { installationOf, linesOf, verdicts, worktree } from "./health-support.ts"
import { board, config, fake, type Machine, machine } from "./support.ts"

// -- the channels ------------------------------------------------------------------

test("desktop notifications need a display, and the tool that sends them", async () => {
  const text = "[notify]\ndesktop = true\n"
  vi.stubEnv("WAYLAND_DISPLAY", undefined)
  const desk = installationOf({ text })
  const first = async (given = desk) => (await notificationChecks(given))[0]
  vi.stubEnv("DISPLAY", undefined)
  expect(await first()).toMatchObject({ code: "machine.desktop", state: "info", said: expect.stringContaining("no graphical session") })
  vi.stubEnv("DISPLAY", ":0")
  expect(await first()).toMatchObject({ code: "machine.desktop", state: "warn" })
  expect(verdicts(await notificationChecks(desk))).toEqual(["machine.desktop warn", "machine.notify info"])
  fake(desk.on, "notify-send", [])
  expect(await first()).toMatchObject({ state: "ok" })
  expect(await first({ ...desk, container: true })).toMatchObject({ state: "info" })
  expect(await first(installationOf({ text: "[notify]\ndesktop = false\n" }))).toMatchObject({ state: "info" })
})

/** Telegram, as a case answers `getMe`. */
function telegram(me: Response | object): Http {
  const reply = (url: string) => {
    if (url.includes("getMe")) return me instanceof Response ? me.clone() : Response.json({ ok: true, result: me })
    return Response.json({ ok: true, result: { title: "Team" } })
  }
  return new Http({ pause: () => Promise.resolve(), fetch: ({ url }) => Promise.resolve(reply(url)) })
}

test("each channel answers or says why it does not, and who may answer on it", async () => {
  const on = (chat: string, more = "", http = telegram({ username: "ponos_bot" })) =>
    notificationChecks(
      installationOf({
        text: `[notify]\ndesktop = false\n[notify.telegram]\nchat = "${chat}"\n${more}`,
        secrets: { PONOS_TELEGRAM_TOKEN: "1:a" },
        http,
      }),
    )
  const group = await on("-100")
  expect(verdicts(group)).toEqual([
    "machine.desktop info",
    "machine.notify ok",
    "machine.answerers warn",
    "machine.notify info",
    "machine.notify info",
  ])
  expect(linesOf(group)).toContain("Telegram: @ponos_bot → Team.")
  expect(verdicts(await on("42")), "a private chat").toContain("machine.answerers info")
  expect(verdicts(await on("-100", 'allowed_users = ["7"]\n'))).toContain("machine.answerers ok")

  const refused = Response.json({ ok: false, description: "invalid_auth: the token was revoked" }, { status: 401 })
  const [, silent] = await on("-100", "", telegram(refused))
  expect(silent).toMatchObject({ state: "error", evidence: expect.stringContaining("revoked") })
})

test("a code Slack answers with is said in words", async () => {
  const http = new Http({ pause: () => Promise.resolve(), fetch: () => Promise.resolve(Response.json({ ok: false, error: "invalid_auth" })) })
  const text = '[notify]\ndesktop = false\n[notify.slack]\nchannel = "C1"\n'
  const [, slack] = await notificationChecks(installationOf({ text, http, secrets: { PONOS_SLACK_TOKEN: "xoxb" } }))
  expect(slack).toMatchObject({ state: "error", said: "{{channel}} refused the bot token.", params: { channel: "Slack" } })
})

test("replies that are not read leave nobody to name", () => {
  const { notify } = config(machine())
  expect(answererChecks({ name: "slack", allowed: new Set() }, { ...notify, replies: false })).toEqual([])
})

// -- the version ---------------------------------------------------------------------

test("the version, and what the last look at the remote found", async () => {
  const desk = installationOf()
  const kept = (said: object) => writeFileSync(join(desk.state, "update.json"), JSON.stringify(said))
  const second = async (given = desk) => (await versionChecks(given, "9.9.9"))[1]
  expect(await second()).toMatchObject({ state: "info", said: expect.stringContaining("No version check") })
  const [current, newer] = ["a".repeat(40), "b".repeat(40)]
  kept({ current, latest: newer, tag: "v9.9.9" })
  expect(linesOf(await versionChecks(desk, "9.9.8"))).toContain("aaaaaaaa installed, v9.9.9 (bbbbbbbb) available.")
  expect((await second())?.state).toBe("warn")
  kept({ current, latest: current })
  expect((await second())?.state).toBe("ok")
  kept({ reason: "git fetch: no network" })
  expect(await second()).toMatchObject({ state: "warn", evidence: "git fetch: no network" })
  const image = await versionChecks({ ...desk, container: true }, "9.9.9")
  expect(new Set(image.map(({ state }) => state)), "an image is its version").toEqual(new Set(["info"]))
})

// -- the database ----------------------------------------------------------------------

const file = ({ state }: Machine) => join(state, "ponos.db")

/** The file changed behind the back of whoever has it open. */
function byHand(on: Machine, statement: string): void {
  const client = new DatabaseSync(file(on))
  client.exec(statement)
  client.close()
}

function refusalOf(on: Machine): unknown {
  try {
    openDatabase(file(on)).close()
  } catch (error) {
    return error
  }
  throw new Error("it opened")
}

test("the database's version, and one a newer Ponos migrated", () => {
  const on = machine()
  const held = board(on)
  const found = databaseChecks(held)
  expect(verdicts(found)).toEqual(["machine.database ok"])
  expect(linesOf(found)).toContain(`schema version ${KNOWN_VERSION} of ${KNOWN_VERSION}`)
  held.close()
  byHand(on, `PRAGMA user_version = ${KNOWN_VERSION + 1}`)
  const newer = unopened(file(on), refusalOf(on))
  expect(newer).toMatchObject({ state: "error", evidence: expect.stringContaining("newer version"), steps: [] })
})

test("the copy taken before a migration, and how to put it back", () => {
  const on = machine()
  const held = board(on)
  const location = file(on)
  const backup = `${location}.v${KNOWN_VERSION - 1}.bak`
  copyFileSync(location, backup)
  const found = databaseChecks(held)
  expect(verdicts(found)).toEqual(["machine.database ok", "machine.database info"])
  const restore = `rm -f ${location}-wal ${location}-shm && cp ${backup} ${location}`
  expect(found[1]?.params).toMatchObject({ backup, restore })
  held.close()
  byHand(on, `PRAGMA user_version = ${KNOWN_VERSION + 1}`)
  const newer = unopened(location, refusalOf(on))
  expect(newer.params["restore"]).toBe(restore)
  expect(newer.steps.join()).toContain("{{restore}}")
})

test("migrations applied in another order ask for nothing", () => {
  const held = board(machine())
  // A branch cut before `spending` had applied its `occurrences` as the 28th.
  held.client.exec(`
    UPDATE migrations SET rowid = 1000 WHERE name = 'spending';
    UPDATE migrations SET rowid = -rowid WHERE rowid >= 28;
    UPDATE migrations SET rowid = 1 - rowid WHERE rowid < 0;
    UPDATE migrations SET rowid = 28 WHERE name = 'occurrences';
  `)
  const found = databaseChecks(held)
  expect(problemsIn(found)).toBe(0)
  expect(found.at(-1)).toMatchObject({ state: "info", said: expect.stringContaining("nothing to do"), evidence: expect.stringContaining("occurrences as number 28") })
})

test("a missing table comes with the commands that copy the file and make it", () => {
  const on = machine()
  const held = board(on)
  held.client.exec("DROP TABLE mends")
  const found = databaseChecks(held).at(-1)
  expect(found).toMatchObject({ state: "error", evidence: "table mends is missing" })
  held.close()
  for (const command of ["copy", "repair"]) {
    expect(found?.steps.join()).toContain(`{{${command}}}`)
    execFileSync("sh", ["-c", found?.params[command] ?? "false"])
  }
  const copy = `${file(on)}.before-repair.bak`
  expect(statSync(copy).mode & 0o777).toBe(0o600)
  const kept = new DatabaseSync(copy, { readOnly: true })
  expect(drift(kept).said, "the file as it was").toEqual(["table mends is missing"])
  kept.close()
  expect(verdicts(databaseChecks(board(on)))).toEqual(["machine.database ok"])
})

test("a column that differs is not repaired by hand", () => {
  const held = board(machine())
  held.client.exec("ALTER TABLE claims RENAME COLUMN status TO state")
  const found = databaseChecks(held).at(-1)
  expect(found).toMatchObject({ state: "error", params: {}, steps: [expect.stringContaining("Do not change the file by hand")] })
})

// -- what was left running ----------------------------------------------------------------

/** A process of the case's own in that folder. */
function sleeping(cwd: string) {
  mkdirSync(cwd, { recursive: true })
  const child = spawn("sleep", ["300"], { cwd, stdio: "ignore" })
  onTestFinished(() => void child.kill("SIGKILL"))
  return { pid: child.pid ?? 0, gone: new Promise((ended) => child.once("exit", ended)), child }
}

const TICKET = "40c451680af48106bf14c2f60a1b2c3d"

test("what a session left running is said, a worktree at a time", async () => {
  const desk = installationOf()
  expect(verdicts(await strayChecks(desk))).toEqual(["machine.stray ok"])
  const [going, finished] = [worktree(desk.on, "ponos-0a1b2c3d"), worktree(desk.on, "ponos-9f8e7d6c")]
  sleeping(going)
  const { pid } = sleeping(finished)
  const composed = [["ponos-0a1b2c3d", going], ["ponos-9f8e7d6c", finished]].map((one) => `${one.join("\t")}\n`).join("")
  fake(desk.on, "docker", [{ when: "ps", out: composed }])
  // Its session is live, then it is only claimed, between two of them.
  const claimed = installationOf({ on: desk.on, board: desk.board })
  claim(claimed.board, TICKET, "ready")
  for (const one of [{ ...desk, live: () => [TICKET] }, claimed]) {
    const found = await strayChecks(one)
    expect(verdicts(found)).toEqual(["machine.stray warn", "machine.stray warn"])
    expect(found[0]?.params["name"]).toBe("ponos-9f8e7d6c")
    expect(found[1]?.params).toEqual({ name: "ponos-9f8e7d6c", count: "1" })
    expect(found[1]?.evidence).toBe(`${pid} sleep 300`)
  }
})

test("a process of the folder itself is no ticket's: nothing offers to stop it", async () => {
  const desk = installationOf()
  sleeping(join(desk.state, "worktrees"))
  expect(await strayChecks(desk)).toMatchObject([{ state: "warn", fix: null }])
})

test("a worktree's leftover processes are one line, and are stopped once confirmed", async () => {
  const desk = installationOf()
  const name = "opoil-f0ee7aa7"
  const root = worktree(desk.on, name)
  const children = [0, 1, 2, 3, 4, 5].map((at) => sleeping(at % 2 ? join(root, "frontend") : root))
  const found = await strayChecks(desk)
  expect(found).toMatchObject([{ state: "warn", params: { name, count: "6" }, fix: { action: "stray_processes", target: name } }])
  expect(found[0]?.evidence.split("\n"), "five of them, and that there are more").toHaveLength(6)
  const asked = { action: "stray_processes", target: name }
  await expect(makeFix(desk, { ...asked, confirmed: false })).rejects.toThrow("once it is confirmed")
  for (const target of ["../elsewhere", "", ".."]) {
    await expect(makeFix(desk, { ...asked, target, confirmed: true })).rejects.toThrow("not one left behind")
  }
  const taken = { ...desk, live: () => ["00000000000000000000000000000000".slice(8) + "f0ee7aa7"] }
  await expect(makeFix(taken, { ...asked, confirmed: true }), "taken up since").rejects.toThrow("not one left behind")
  expect(children.every(({ child }) => child.exitCode === null && child.signalCode === null)).toBe(true)
  expect(await makeFix(desk, { ...asked, confirmed: true })).toBe("6 process(es) stopped")
  await Promise.all(children.map(({ gone }) => gone))
  await expect(makeFix(desk, { action: "format_disk", confirmed: true })).rejects.toThrow("unknown fix: format_disk")
})
