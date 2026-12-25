/** Which browser a ticket is given: the profiles it holds, Ponos's own, or Claude in Chrome. */

import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { BrowserHolds, type ProjectSettings } from "@ponos/db"
import { describe, expect, onTestFinished, test, vi } from "vitest"

import { whyNoChromium } from "../src/browser/check.ts"
import { type BrowserDesk, browsing } from "../src/browser/given.ts"
import { type Asking, neededProfiles, outputDir, profileServers } from "../src/browser/profiles.ts"
import { tmpRoot } from "../src/leftovers.ts"
import { pass } from "../src/pass.ts"
import { bench, DONE, serving } from "./bench.ts"
import { becomes, held, opened, ran, statusOf } from "./scheduler-support.ts"
import { noChromium, PASSWORD, site, USER, withChromium, written } from "./site.ts"
import { board, config, executable, machine } from "./support.ts"
import { until } from "./fake-claude.ts"

const TWO = `
[browsers.cardona]
identity = "Salvador — the projects"

[browsers.Hermez]
identity = "Rémy Martinez on LinkedIn"
`
const ONE = "[browsers.cardona]\n"

const needed = (text: string, body: string, more: Partial<Asking> = {}) =>
  neededProfiles(config(machine(), text).browsers, { body, acting: true, project: "", container: false, ...more })

describe("the profiles a ticket needs", () => {
  test("those it names, else the only one there is when it acts: with two, nobody guesses", () => {
    expect(needed("", "Va sur le site.")).toEqual([])
    expect(needed(ONE, "Va sur le site.")).toEqual(["cardona"])
    expect(needed(TWO, "Va sur le site.")).toEqual([])
    expect(needed(TWO, "Navigateur : hermez")).toEqual(["hermez"])
    expect(needed(ONE, "Va sur le site.", { acting: false })).toEqual([])
    expect(needed(ONE, "Navigateur : cardona", { acting: false })).toEqual(["cardona"])
  })

  test("another browser asked for is never replaced by it, but in a container, which has no other", () => {
    expect(needed(ONE, "Navigateur : hermez")).toEqual([])
    expect(needed(ONE, "Navigateur : hermez", { container: true })).toEqual([])
    for (const [body, project] of [["Navigateur : chrome", ""], ["Va sur le site.", "chrome"]] as const) {
      expect(needed(ONE, body, { project })).toEqual([])
      expect(needed(ONE, body, { project, container: true })).toEqual(["cardona"])
    }
  })

  test("each is its own server on its own folder, with a short temporary folder", () => {
    const on = machine()
    const { browsers } = config(on, TWO)
    const holds = new BrowserHolds(board(on), on.state)
    const servers = profileServers({ ...browsers, command: "playwright-mcp --config '/app/my docker/mcp.json'" }, ["hermez", "nobody"], holds)
    expect(servers).toEqual({
      "browser-hermez": {
        type: "stdio",
        command: "playwright-mcp",
        args: ["--config", "/app/my docker/mcp.json", "--user-data-dir", browsers.profiles["hermez"]?.folder, "--output-dir", outputDir("hermez")],
        env: { TMPDIR: holds.shortTmp("hermez"), PWTEST_SOCKETS_DIR: holds.shortTmp("hermez") },
      },
    })
  })
})

function given(text = "", more: Partial<BrowserDesk> = {}) {
  const on = machine()
  const said: string[] = []
  const holds = new BrowserHolds(board(on), on.state)
  const desk: BrowserDesk = {
    config: config(on, text),
    dryRun: false,
    container: false,
    state: on.state,
    settings: { browser: () => null } as Pick<ProjectSettings, "browser">,
    vault: { logins: () => ({ SITE: "https://app.brevo.com/login" }) },
    holds,
    browserMissing: () => "",
    say: (line) => said.push(line),
    ...more,
  }
  onTestFinished(() => void holds.releaseTicket("t1"))
  const started = (body = "", kind = "external") => {
    const job = { body, kind, project: { page_id: "p1", name: "Brevo" }, session: "s1", ticket: { id: "t1", kind }, workdir: on.root }
    const found = browsing(desk, job as unknown as Parameters<typeof browsing>[1], join(on.root, "logs", "s1.jsonl"))
    const servers = found.mcpConfig ? (JSON.parse(readFileSync(found.mcpConfig, "utf8")) as { mcpServers: Record<string, { env: Record<string, string> }> }).mcpServers : {}
    return { ...found, servers }
  }
  return { holds, said, started }
}

describe("what its session is started with", () => {
  test("an external ticket acts in Ponos's own browser, told the names of its logins and no value", () => {
    const { started } = given()
    const { chrome, mcpConfig = "", servers, told } = started()
    expect(chrome).toBe(false)
    expect(told).toContain("`SITE` — app.brevo.com")
    expect(servers["ponos-browser"]?.env).toMatchObject({ PONOS_BROWSER_PROJECT: "Brevo", PONOS_BROWSER_HEADLESS: "1", NODE_OPTIONS: "" })
    expect(statSync(mcpConfig).mode & 0o777).toBe(0o600)
    expect(started("", "code")).toEqual({ told: "", servers: {} })
  })

  test("in Claude in Chrome when the ticket, else its project says so", () => {
    expect(given().started("Navigateur : chrome")).toEqual({ told: "", servers: {} })
    const chosen = given("", { settings: { browser: () => "chrome" } })
    expect(chosen.started().servers).toEqual({})
    expect(chosen.started("Browser: ponos").chrome).toBe(false)
  })

  test("and when Ponos's cannot start, which is said", () => {
    const { said, started } = given("", { browserMissing: () => "Playwright's Chromium is not downloaded" })
    expect(started().chrome).toBeUndefined()
    expect(said).toEqual([expect.stringContaining("is not downloaded — Claude in Chrome instead")])
  })

  test("a vault that cannot be read costs the logins, and nothing else", () => {
    const { said, started } = given("", {
      vault: {
        logins: () => {
          throw new Error("no key")
        },
      },
    })
    expect(started().told).toContain("No login of the vault is granted")
    expect(said).toEqual([expect.stringContaining("cannot be read: no key")])
  })

  test("the profiles it holds replace everything else, and it is told those it was not given", () => {
    const { holds, started } = given(TWO)
    holds.take(["hermez"], { ticket: "t1" })
    const { chrome, servers, told } = started("Navigateur : hermez", "code")
    expect([chrome, Object.keys(servers)]).toEqual([false, ["browser-hermez"]])
    expect(told).toContain("`browser-hermez` — the `hermez` profile: Rémy Martinez on LinkedIn")
    expect(told).toContain("(`cardona`) are not given")
    expect(existsSync(holds.shortTmp("hermez"))).toBe(true)
    holds.releaseTicket("t1")
    expect(existsSync(holds.shortTmp("hermez"))).toBe(false)
  })

  test("with two profiles and none named, it is told to ask", () => {
    expect(given(TWO).started().told).toContain("`Navigateur : <profile>`")
    expect(given(TWO).started("", "code").told).toBe("")
  })
})

test("the check starts the profiles' server as a session does, once when it works", async () => {
  const on = machine()
  const [starts, broken] = [join(on.root, "starts"), join(on.root, "broken")]
  // Playwright MCP as far as the check goes: a line of its own, an answer to each request.
  const program = executable(
    join(on.root, "bin", "playwright-mcp"),
    `#!${process.execPath}
const { appendFileSync, existsSync } = require("node:fs")
appendFileSync(${JSON.stringify(starts)}, process.env.TMPDIR + "\\n")
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id } = JSON.parse(line)
  if (id === undefined) return
  console.log(JSON.stringify({ jsonrpc: "2.0", method: "notifications/message" }))
  const isError = existsSync(${JSON.stringify(broken)})
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result: { isError, content: [{ type: "text", text: isError ? "Missing X server" : "### Page" }] } }))
})
`,
  )
  const holds = new BrowserHolds(board(on), on.state)
  const browsers = { ...config(on, ONE).browsers, command: program }
  writeFileSync(broken, "")
  expect(await whyNoChromium(browsers, holds)).toBe("Missing X server")
  rmSync(broken)
  expect(await whyNoChromium(browsers, holds)).toBe("")
  expect(await whyNoChromium(browsers, holds)).toBe("")
  const folders = readFileSync(starts, "utf8").trim().split("\n")
  expect(folders).toHaveLength(2)
  for (const at of folders) {
    expect(at.startsWith(holds.shortTmp("probe-"))).toBe(true)
    expect(existsSync(at)).toBe(false)
  }
  expect(existsSync(tmpRoot()) ? readdirSync(tmpRoot()) : []).toEqual([])

  expect(await whyNoChromium({ ...browsers, command: join(on.root, "nobody") }, holds)).toContain("nobody")
  const mute = executable(join(on.root, "bin", "mute"), "#!/bin/sh\nexec sleep 30\n")
  expect(await whyNoChromium({ ...browsers, command: mute }, holds, 0.3)).toBe("no answer in 0.3 s")
  chmodSync(mute, 0o600)
  expect(await whyNoChromium({ ...browsers, command: mute }, holds)).toContain("EACCES")
})

describe("the whole road", () => {
  test("two tickets of one profile go one after the other, the next one of the queue meanwhile", async () => {
    const at = opened({ play: held("First", "Second", "Other"), text: TWO })
    const [first, second] = ["First", "Second"].map((title, rank) =>
      // Not of the same millisecond: which goes first would be drawn.
      at.ticket(title, { kind: "writing", subtype: "", created_at: `2026-12-24T10:0${rank}:00.000Z`, mission: `Do it: ${title}.\n\nNavigateur : hermez` }),
    )
    if (!first || !second) throw new Error("no ticket")
    const other = at.ticket("Other", { kind: "writing", subtype: "", mission: "Do it: Other." })
    serving(at)
    await until(() => ran(at, first, other).join() === "1,1")
    expect(at.run.holds.heldBy(first.id)).toEqual(["hermez"])
    expect(at.claude.seen().find(({ prompt }) => prompt.includes("Do it: First."))?.args).toContain("--mcp-config")
    at.go("Other")
    await until(() => at.said.some((line) => line.includes("Second — waiting: its browser profile hermez is in use")))
    expect(ran(at, second)).toEqual([0])
    at.go("First")
    await becomes(at, first, "done")
    await until(() => ran(at, second)[0] === 1)
    expect(at.run.holds.heldBy(second.id)).toEqual(["hermez"])
    at.go("Second")
    await becomes(at, second, "done")
    await until(() => at.run.holds.all().size === 0)
  })

  test("what a daemon that died held is given back at the first look", async () => {
    const at = opened({ text: TWO })
    at.run.holds.take(["hermez"], { ticket: "0".repeat(32) })
    at.run.holds.take(["cardona"], { who: "salva" })
    serving(at)
    await until(() => at.run.holds.all().size === 1)
    expect(at.said).toContain("  ↺ browser profile(s) given back: hermez")
  })

  test.skipIf(noChromium)("an external ticket signs in with the vault, and the password is written nowhere", async () => {
    withChromium()
    vi.setConfig({ testTimeout: 60_000 })
    const where = await site()
    const at = bench({
      play: {
        browses: [
          ["browser_login", { entry: "SITE" }],
          ["browser_read", { what: "text" }],
          ["browser_type", { label: "Mot de passe", value: PASSWORD }],
          ["browser_login", { entry: "SITE", url: `${where.replace("127.0.0.1", "localhost")}/login` }],
          ["browser_login", { entry: "OTHER" }],
          ["browser_screenshot", {}],
        ],
        answer: DONE,
      },
    })
    at.vault.create({ name: "SITE", kind: "login", values: { user: USER, password: PASSWORD }, projects: ["Site"], url: `${where}/login` })
    const ticket = at.ticket("Read the projects", { kind: "external", subtype: "" })
    await pass(at.run)
    expect(statusOf(at, ticket), at.said.join("\n")).toBe("done")
    const [call] = at.claude.seen()
    expect(call?.prompt).toContain("`SITE`")
    const told = written(at.on).filter((path) => path.endsWith(".jsonl")).map((path) => readFileSync(path, "utf8")).join("\n")
    for (const said of [
      "browser_login: connected",
      "Projets : alpha, beta",
      "browser_type: refused: that is a value of the vault",
      "browser_login: refused: localhost is not the site of SITE",
      "browser_login: refused: 'OTHER' is not a login granted",
      "browser_screenshot: [image]",
    ]) {
      expect(told).toContain(said)
    }
    // The page's own words, and the case's own notes: `play.json` asks for it, `seen.jsonl` keeps the environment.
    const kept = written(at.on).filter((path) => !/(?:play\.json|seen\.jsonl)$/.test(path))
    expect(kept.filter((path) => readFileSync(path).includes(PASSWORD))).toEqual([])
  })
})
