/** The browser profiles: who holds which, what Ponos's own keeps, and seeing one live. */

import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, onTestFinished, test } from "vitest"

import {
  BrowserHolds,
  BrowserProfiles,
  liveBrowsers,
  liveDir,
  liveId,
  liveScreen,
  openings,
  personId,
  recordOpening,
  sendToBrowser,
  sitesOf,
} from "../src/index.ts"
import { board, folder } from "./support.ts"

function holding(...names: string[]): BrowserHolds {
  const state = folder()
  const holds = new BrowserHolds(board(state), state)
  onTestFinished(() => {
    for (const name of names) holds.dropShortTmp(name)
  })
  return holds
}

describe("the holds", () => {
  test("a profile is held by one ticket at a time, all it needs or none, and given back", () => {
    const holds = holding()
    expect(holds.take(["cardona"], { ticket: "t1" })).toEqual([])
    expect(holds.take(["cardona"], { ticket: "t1" })).toEqual([])
    expect(holds.take(["cardona", "hermez"], { ticket: "t2" })).toEqual(["cardona"])
    expect([...holds.all().keys()]).toEqual(["cardona"])
    expect(holds.heldBy("t1")).toEqual(["cardona"])

    expect(holds.releaseTicket("t1")).toEqual(["cardona"])
    expect(holds.take(["hermez", "cardona"], { ticket: "t2" })).toEqual([])
    expect(holds.heldBy("t2")).toEqual(["cardona", "hermez"])
  })

  test("a person waits for a session, and is waited for", () => {
    const holds = holding()
    holds.take(["hermez"], { ticket: "t2" })
    expect(holds.take(["hermez"], { who: "salva" })).toEqual(["hermez"])
    holds.releaseTicket("t2")
    expect(holds.take(["hermez"], { who: "salva", ticket: "t3" })).toEqual([])
    expect(holds.all().get("hermez")).toMatchObject({ holder: "person", who: "salva", ticket: "t3" })
    expect(holds.take(["hermez"], { who: "ada" })).toEqual(["hermez"])
    // Held for that ticket by a person: not the session's, nor the session's to give back.
    expect(holds.take(["hermez"], { ticket: "t3" })).toEqual(["hermez"])
    expect(holds.heldBy("t3")).toEqual([])
    expect(holds.releaseTicket("t3")).toEqual([])
    expect(holds.releaseProfile("hermez")).toEqual(["hermez"])
  })

  test("what no session is on any more is swept, never what a person holds", () => {
    const holds = holding()
    holds.take(["cardona"], { ticket: "dead" })
    holds.take(["hermez"], { ticket: "alive" })
    holds.take(["other"], { who: "salva" })
    expect(holds.sweep(new Set(["alive"]))).toEqual(["cardona"])
    expect([...holds.all().keys()].toSorted()).toEqual(["hermez", "other"])
  })

  test("a board that is gone gives no profile, and stops nobody", () => {
    const state = folder()
    const on = board(state)
    const holds = new BrowserHolds(on, state)
    on.close()
    expect(holds.take(["cardona"], { ticket: "t1" })).toEqual(["cardona"])
    expect(holds.releaseTicket("t1")).toEqual([])
    expect(holds.all().size).toBe(0)
  })
})

describe("the temporary folder of a profile", () => {
  const LONG = "a".repeat(80)

  test("short enough for Chromium's socket, one each, and one per installation", () => {
    const [holds, other] = [holding(), holding()]
    const names = ["cardona", "hermez", LONG, `${LONG}b`]
    const folders = names.map((name) => holds.shortTmp(name))
    expect(new Set([...folders, other.shortTmp("hermez")]).size).toBe(5)
    for (const at of folders) {
      expect(join(at, "org.chromium.Chromium.XXXXXX", "SingletonSocket").length).toBeLessThanOrEqual(107)
    }
  })

  test("private, and gone when the profile is given back", () => {
    const holds = holding("hermez")
    holds.take(["hermez"], { ticket: "t1" })
    const { PWTEST_SOCKETS_DIR, TMPDIR = "" } = holds.makeShortTmp("hermez")
    expect(PWTEST_SOCKETS_DIR).toBe(TMPDIR)
    expect(statSync(TMPDIR).mode & 0o777).toBe(0o700)
    mkdirSync(join(TMPDIR, "browser"))
    holds.makeShortTmp("hermez")
    expect(holds.releaseTicket("t1")).toEqual(["hermez"])
    expect(existsSync(TMPDIR)).toBe(false)
  })

  test("a link somebody left at its name is refused, not followed", () => {
    const holds = holding()
    const at = holds.shortTmp("hermez")
    symlinkSync(folder(), at)
    onTestFinished(() => unlinkSync(at))
    expect(() => holds.makeShortTmp("hermez")).toThrow(at)
    expect(lstatSync(at).isSymbolicLink()).toBe(true)
  })
})

const cookie = (name: string, domain: string, value: string, expires = -1) => ({ name, domain, path: "/", value, expires })

const only = (...cookies: ReturnType<typeof cookie>[]) => ({ cookies, origins: [] })

describe("what Ponos's browser keeps", () => {
  test("what every session left is merged, a sign-out goes, and a reset forgets it all", () => {
    const profiles = new BrowserProfiles(folder())
    expect([profiles.load("Brevo"), profiles.all()]).toEqual([null, []])
    profiles.save("Brevo", only(cookie("sid", ".app.brevo.com", "one")))
    profiles.save("Brevo", only(cookie("sid", "dokploy.io", "two")))
    profiles.save("Brevo", only(cookie("sid", ".app.brevo.com", "three")))
    expect(profiles.load("Brevo")?.cookies).toMatchObject([{ value: "three" }, { value: "two" }])
    expect(sitesOf(profiles.load("Brevo"))).toEqual(["app.brevo.com", "dokploy.io"])

    profiles.save("Brevo", only(), new Set(["sid|dokploy.io|/"]))
    profiles.save("Brevo", only(cookie("old", "gone.io", "x", Date.now() / 1000 - 60)))
    expect(profiles.all()).toMatchObject([{ slug: "brevo", sites: ["app.brevo.com"] }])

    const path = profiles.path("Brevo")
    expect([path, join(path, "..")].map((one) => statSync(one).mode & 0o777)).toEqual([0o600, 0o700])
    expect([profiles.reset("Brevo"), profiles.load("Brevo"), profiles.reset("Brevo")]).toEqual([true, null, false])
  })

  test("a project's name is a file name, whatever it is, and a broken file is an unused profile", () => {
    const profiles = new BrowserProfiles(folder())
    expect(profiles.path("../../etc/Passwd")).toMatch(/\/profiles\/etc-passwd\.json$/)
    expect(profiles.path("日本")).toMatch(/\/no-project\.json$/)
    profiles.save("Brevo", only())
    writeFileSync(profiles.path("Brevo"), "{")
    expect(profiles.load("Brevo")).toBeNull()
  })
})

function showing(state: string, id: string, more: object = {}): void {
  mkdirSync(liveDir(state), { recursive: true })
  const said = { project: "Brevo", ticket: "t1", url: "", title: "", at: "2026-12-24T10:00:00", pid: process.pid, person: false, waiting: "" }
  writeFileSync(join(liveDir(state), `${id}.json`), JSON.stringify({ ...said, ...more }))
}

describe("the live view", () => {
  test("the browsers that run are listed, those that died or froze are not", () => {
    const state = folder()
    expect(liveBrowsers(state)).toEqual([])
    showing(state, "old", { at: "2026-12-24T09:00:00" })
    showing(state, "new")
    showing(state, "dead", { pid: 2 ** 22 + 12345 })
    showing(state, "frozen")
    utimesSync(join(liveDir(state), "frozen.json"), 1, 1)
    writeFileSync(join(liveDir(state), "half.json"), "{")
    expect(liveBrowsers(state).map(({ id }) => id)).toEqual(["new", "old"])
  })

  test("a screen looked at says so, and an identifier is never a path", () => {
    const state = folder()
    showing(state, "s1")
    expect(liveScreen(state, "s1")).toBeNull()
    writeFileSync(join(liveDir(state), "s1.png"), "png")
    expect(liveScreen(state, "s1")).toBe(join(liveDir(state), "s1.png"))
    expect(existsSync(join(liveDir(state), "s1.watch"))).toBe(true)
    expect([liveId("../../etc/passwd"), liveId("...")]).toEqual(["etc-passwd", "browser"])
    expect(personId("Mon Projet")).toBe("person-mon-projet")
  })

  test("the console's actions are handed over in order, to a browser that is there", () => {
    const state = folder()
    showing(state, "s1")
    sendToBrowser(state, "s1", { action: "click", x: 3, y: 4 })
    sendToBrowser(state, "s1", { action: "type", text: "123456" })
    const path = join(liveDir(state), "s1.in")
    expect(readFileSync(path, "utf8").trim().split("\n").map((line) => JSON.parse(line) as unknown)).toEqual([
      { action: "click", x: 3, y: 4 },
      { action: "type", text: "123456" },
    ])
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(() => sendToBrowser(state, "nobody", { action: "close" })).toThrow("no such browser")
    expect(() => sendToBrowser(state, "s1", { action: "evaluate" as "click" })).toThrow("an action is one of")
  })
})

test("the journal of the doors keeps who, which and from where, newest first", () => {
  const on = board()
  for (const door of ["desktop", "terminal"]) recordOpening(on, { who: "salva", door, address: "100.64.0.1", profile: "" })
  expect(openings(on)).toMatchObject([{ door: "terminal", who: "salva" }, { door: "desktop", address: "100.64.0.1" }])
  expect(openings(on, 1)).toHaveLength(1)
})
