/**
 * `ponos-browser`: the protocol, what it refuses before any browser starts, then a real
 * Chromium on a profile of the case's own and a site of this machine.
 */

import { execFileSync, spawn } from "node:child_process"
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"

import { configDir, installation } from "@ponos/core/agent"
import { BrowserProfiles, liveBrowsers, liveScreen, personId, sendToBrowser, sitesOf, Vault } from "@ponos/db"
import { describe, expect, onTestFinished, test, vi } from "vitest"

import { Engine, toldBy } from "../src/browser/engine.ts"
import { handle } from "../src/browser/protocol.ts"
import { until } from "./fake-claude.ts"
import { CODE, noChromium, PASSWORD, site, USER, withChromium } from "./site.ts"
import { type Machine, machine } from "./support.ts"

vi.setConfig({ testTimeout: 60_000 })

interface Said {
  isError: boolean
  content: { type: string; text?: string; data?: string }[]
}

function vaultOf(on: Machine): Vault {
  const here = installation()
  const keyring = { usable: () => false, read: () => null, write: () => false, clear: () => {} }
  return new Vault({ state: on.state, config: configDir(here), environment: here.environment, keyring })
}

/** A session's browser, told what the runner tells it. */
function session(on: Machine, vault: Vault, logins: Record<string, string>, more: Record<string, string> = {}, person = false) {
  const environment = {
    PONOS_BROWSER_PROJECT: "Brevo",
    PONOS_BROWSER_TICKET: "t1",
    PONOS_BROWSER_SESSION: "s1",
    PONOS_BROWSER_LOGINS: JSON.stringify(logins),
    PONOS_BROWSER_DOWNLOADS: join(on.root, "work"),
    ...more,
  }
  const warned: string[] = []
  const engine = new Engine({ told: toldBy(environment, person), state: on.state, vault, environment, warn: (line) => warned.push(line) })
  onTestFinished(() => engine.close())
  const call = async (name: string, given: object = {}): Promise<Said> => {
    const reply = await handle(engine, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: given } })
    return (reply as { result: Said }).result
  }
  const say = async (name: string, given: object = {}) => (await call(name, given)).content[0]?.text ?? "[image]"
  return { engine, call, say, warned }
}

const login = (vault: Vault, name: string, url: string) =>
  vault.create({ name, kind: "login", values: { user: USER, password: PASSWORD }, projects: ["Brevo"], url })

describe("before any browser starts", () => {
  test("the server speaks MCP and lists its tools", async () => {
    const on = machine()
    const { engine } = session(on, vaultOf(on), {})
    const ask = (message: object) => handle(engine, { jsonrpc: "2.0", ...message })
    expect(await ask({ id: 1, method: "initialize", params: {} })).toMatchObject({
      result: { serverInfo: { name: "ponos-browser" }, capabilities: { tools: {} } },
    })
    expect(await ask({ method: "notifications/initialized" })).toBeNull()
    const listed = (await ask({ id: 2, method: "tools/list" })) as { result: { tools: { name: string }[] } }
    const verbs = ["navigate", "read", "click", "type", "press", "screenshot", "download", "upload", "login"]
    expect(listed.result.tools.map(({ name }) => name)).toEqual(verbs.map((verb) => `browser_${verb}`))
    expect(await ask({ id: 3, method: "nope" })).toMatchObject({ error: { code: -32601 } })
    expect(await ask({ id: 4, method: "tools/call", params: { name: "toString" } })).toMatchObject({ result: { isError: true } })
  })

  test("a login not granted, or on another site, is refused and written down", async () => {
    const on = machine()
    const vault = vaultOf(on)
    const { id } = login(vault, "SITE", "https://app.brevo.com/login")
    const { engine, say } = session(on, vault, { SITE: "https://app.brevo.com/login" })
    expect(await say("browser_login", { entry: "LEADZ" })).toMatch(/^refused: 'LEADZ' is not a login granted/)
    expect(await say("browser_login", { entry: "SITE", url: "https://brevo.com.evil.io/" })).toMatch(
      /^refused: brevo\.com\.evil\.io is not the site of SITE/,
    )
    expect(engine.isStarted).toBe(false)
    expect(vault.history(id)[0]).toMatchObject({ action: "login-refused", ticket: "t1" })
  })

  test("a value of the vault is never typed nor said back, one of another project's either", async () => {
    const on = machine()
    const held = { SITE_USER: USER, SITE_PASSWORD: PASSWORD, LEADZ_PASSWORD: "another-password-of-leadz" }
    const { call, engine } = session(on, vaultOf(on), { SITE: "https://app.brevo.com/login" }, held)
    for (const value of [PASSWORD, `  ${PASSWORD} `, `x${PASSWORD}x`, held.LEADZ_PASSWORD]) {
      const { content, isError } = await call("browser_type", { label: "Mot de passe", value })
      expect([isError, content[0]?.text]).toEqual([true, expect.stringMatching(/^refused: that is a value of the vault/)])
      expect(content[0]?.text).not.toContain(PASSWORD)
    }
    expect(engine.isStarted).toBe(false)
    expect(await engine.masked(`Bonjour ${USER}, ${PASSWORD}`)).toBe("Bonjour ••••, ••••")
    expect(engine.maskedError(`TimeoutError: ${PASSWORD}`)).not.toContain(PASSWORD)
  })

  test("without its Chromium, the session is told so rather than left waiting", async () => {
    const on = machine()
    vi.stubEnv("PLAYWRIGHT_BROWSERS_PATH", join(on.root, "nowhere"))
    // Playwright reads where its browsers are once, when it is loaded: asked of a process of its own.
    const module = join(import.meta.dirname, "../src/browser/chromium.ts")
    const said = execFileSync(process.execPath, ["-e", `import(${JSON.stringify(module)}).then((m) => console.log(m.missingChromium()))`], { encoding: "utf8" })
    expect(said.trim()).toBe("Playwright's Chromium is not downloaded")
  })
})

describe.skipIf(noChromium)("in a real Chromium", () => {
  test("a session signs in by the entry's name, reads behind the form, and leaves it signed in", async () => {
    const on = machine()
    withChromium()
    const [vault, at] = [vaultOf(on), await site()]
    const { id } = login(vault, "SITE", `${at}/login`)
    const profiles = new BrowserProfiles(on.state)
    expect(profiles.load("Brevo")).toBeNull()
    const one = session(on, vault, { SITE: `${at}/login` })
    expect(await one.say("browser_login", { entry: "SITE" })).toMatch(/^connected: now on Espace privé/)
    const text = await one.say("browser_read", { what: "text" })
    expect(text).toContain("Projets : alpha, beta")
    expect(text).toContain("Connecté en tant que ••••")
    expect(await one.say("browser_read")).toMatch(/heading "Espace privé"/)
    const [shot] = (await one.call("browser_screenshot")).content
    expect(Buffer.from(shot?.data ?? "", "base64").subarray(1, 4).toString()).toBe("PNG")
    expect(vault.history(id)[0]).toMatchObject({ action: "login", project: "Brevo" })
    await one.engine.close()
    expect(sitesOf(profiles.load("Brevo"))).toEqual(["127.0.0.1"])
    expect(statSync(profiles.path("Brevo")).mode & 0o777).toBe(0o600)
    expect(liveBrowsers(on.state)).toEqual([])

    const next = session(on, vault, { SITE: `${at}/login` }, { PONOS_BROWSER_SESSION: "s2" })
    expect(await next.say("browser_navigate", { url: `${at}/private/again` })).toContain("Espace privé")
    // Another project's browser knows nothing of it.
    const other = session(on, vault, {}, { PONOS_BROWSER_SESSION: "s3", PONOS_BROWSER_PROJECT: "Leadz" })
    expect(await other.say("browser_navigate", { url: `${at}/private` })).toContain("Connexion")
  })

  test("two browsers of one project side by side both sign in, and keep one profile", async () => {
    const on = machine()
    withChromium()
    const [vault, at] = [vaultOf(on), await site()]
    login(vault, "SITE", `${at}/login`)
    const browse = async (name: string) => {
      const { engine, say } = session(on, vault, { SITE: `${at}/login` }, { PONOS_BROWSER_SESSION: name })
      const signed = await say("browser_login", { entry: "SITE" })
      await say("browser_navigate", { url: `${at}/private/${name}` })
      const read = await say("browser_read", { what: "text" })
      await engine.close()
      return [signed, read]
    }
    for (const [index, [signed, read]] of (await Promise.all([browse("one"), browse("two")])).entries()) {
      expect(signed).toMatch(/^connected/)
      expect(read).toContain(`Page /private/${["one", "two"][index]}`)
    }
    // The same name on the same site is one cookie: the last kept wins.
    expect(new BrowserProfiles(on.state).load("Brevo")?.cookies).toHaveLength(1)
  })

  test("nothing is typed on another site it is sent to, past a CAPTCHA or a one-time code", async () => {
    const on = machine()
    withChromium()
    const [vault, at] = [vaultOf(on), await site()]
    const paths = { CODE: "/otp-login", ROBOT: "/captcha-login", ELSEWHERE: "/elsewhere" }
    const logins = Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, at + path]))
    const ids = Object.entries(logins).map(([name, url]) => login(vault, name, url).id)
    const { engine, say } = session(on, vault, logins)
    expect(await say("browser_login", { entry: "ELSEWHERE" })).toMatch(/^refused: the sign-in page is on localhost/)
    expect(await say("browser_login", { entry: "ROBOT" })).toMatch(/^second factor requested: the site asks for a CAPTCHA/)
    expect(await say("browser_login", { entry: "CODE" })).toMatch(/^second factor requested: the site asks for a second factor/)
    expect(existsSync(join(on.root, "work", "ponos-browser-sign-in.png"))).toBe(true)
    expect(vault.history(ids[0] ?? "")[0]).toMatchObject({ action: "login-second-factor" })
    expect(sitesOf(new BrowserProfiles(on.state).load("Brevo"))).toEqual([])
    expect(liveBrowsers(on.state)).toMatchObject([{ id: "s1", waiting: "a second factor", person: false }])

    // A person finishes it from the console, on the same profile.
    for (const action of [{ action: "click", x: 0, y: 0 }, { action: "press", key: "Tab" }, { action: "type", text: CODE }, { action: "press" }] as const) {
      sendToBrowser(on.state, "s1", action)
    }
    expect(await engine.consoleActions()).toEqual({ played: 4, closing: false })
    expect(await say("browser_read", { what: "text" })).toContain("Espace privé")
    expect(liveScreen(on.state, "s1")).not.toBeNull()
    sendToBrowser(on.state, "s1", { action: "close" })
    expect(await engine.consoleActions()).toEqual({ played: 1, closing: true })
    expect(sitesOf(new BrowserProfiles(on.state).load("Brevo"))).toEqual(["127.0.0.1"])
  })

  test("a form in two steps is filled, and a refused password is said without its value", async () => {
    const on = machine()
    withChromium()
    const [vault, at] = [vaultOf(on), await site()]
    const { id } = login(vault, "SITE", `${at}/two-steps`)
    const { say } = session(on, vault, { SITE: `${at}/two-steps` })
    expect(await say("browser_login", { entry: "SITE" })).toMatch(/^connected: now on/)
    const wrong = session(on, vault, { SITE: `${at}/login` }, { PONOS_BROWSER_PROJECT: "", PONOS_BROWSER_SESSION: "s2", SITE_USER: USER, SITE_PASSWORD: "not-the-password" })
    expect(await wrong.say("browser_login", { entry: "SITE" })).toBe("failed: the site did not let the login in — Identifiants incorrects.")
    expect(vault.history(id)[0]).toMatchObject({ action: "login-failed" })
  })

  test("it clicks, types, gives a file and keeps one, by what the page calls things", async () => {
    const on = machine()
    withChromium()
    const server = createServer((asked, answer) => {
      if (asked.url === "/file") {
        // The site names the file: a name, never a path.
        return answer.writeHead(200, { "Content-Disposition": 'attachment; filename="../../report.csv"' }).end("a;b\n")
      }
      return answer.writeHead(200, { "Content-Type": "text/html" }).end(`<title>Tools</title>
        <label>Name <input oninput="document.title = this.value"></label>
        <label>File <input type="file" onchange="document.title = this.files[0].name"></label>
        <button onclick="document.title = 'clicked'">Go</button><a href="/file">Take it</a>`)
    })
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))
    onTestFinished(() => void server.close())
    const { port } = server.address() as { port: number }
    const { call, say } = session(on, vaultOf(on), {})
    expect(await say("browser_navigate", { url: `http://127.0.0.1:${port}/` })).toMatch(/^Opened: Tools/)
    expect(await say("browser_type", { label: "Name", value: "Ada" })).toMatch(/^Typed\. Now on: Ada/)
    expect(await say("browser_click", { role: "button", name: "Go" })).toMatch(/^Clicked\. Now on: clicked/)
    const [, kept = ""] = /^Downloaded: (.*)$/.exec(await say("browser_download", { text: "Take it" })) ?? []
    expect(dirname(kept)).toBe(join(on.root, "work"))
    expect(readFileSync(kept, "utf8")).toBe("a;b\n")
    writeFileSync(join(on.root, "work", "logo.txt"), "x")
    expect(await say("browser_upload", { label: "File", path: "logo.txt" })).toMatch(/^Given logo\.txt\. Now on: logo\.txt/)
    expect(await call("browser_click")).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/^say which element/) }] })
    expect(await call("browser_upload", { label: "File", path: "nothing.txt" })).toMatchObject({ isError: true })
  })

  test("opened for a person, it is the same browser, theirs until they close it", async () => {
    const on = machine()
    withChromium()
    const at = await site()
    const child = spawn(process.execPath, [join(import.meta.dirname, "../src/browser/main.ts"), "--person", `${at}/login`], {
      env: { ...process.env, PONOS_BROWSER_PROJECT: "Brevo", PONOS_BROWSER_SESSION: personId("Brevo"), PONOS_BROWSER_HEADLESS: "1" },
      stdio: "ignore",
    })
    const gone = new Promise<number | null>((over) => child.once("exit", over))
    onTestFinished(() => void child.kill())
    await until(() => liveBrowsers(on.state).length === 1)
    expect(liveBrowsers(on.state)).toMatchObject([{ id: "person-brevo", person: true, title: "Connexion", url: `${at}/login` }])
    sendToBrowser(on.state, "person-brevo", { action: "goto", url: `${at}/` })
    await until(() => liveBrowsers(on.state)[0]?.title === "Accueil")
    sendToBrowser(on.state, "person-brevo", { action: "close" })
    expect(await gone).toBe(0)
    expect(liveBrowsers(on.state)).toEqual([])
  })
})
