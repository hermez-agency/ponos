/**
 * `test_machine.py` and the machine's half of `test_web_server.py`: the two doors that are the
 * whole machine, and everything that keeps them shut. The built console, in this process.
 */

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { digest, openings } from "@ponos/db"
import { describe, expect, test, vi } from "vitest"

import { addressOf, relayedBy } from "../src/server/attempts.ts"
import { desktopAddress, onScreen } from "../src/server/machine/desktop.ts"
import { codeAt, Factor, factorAddress, newSecret } from "../src/server/machine/factor.ts"
import { isPrivate } from "../src/server/machine/networks.ts"
import { Passes } from "../src/server/machine/passes.ts"
import { iconState } from "../src/server/machine/state.ts"
import { proxied } from "../src/server/machine/windows.ts"
import { heard, KEY, knock, type Machine, machine, opened, passFor, program, screen, TOKEN } from "./machine-support.ts"
import { ask } from "./support.ts"

/** RFC 6238's own secret, "12345678901234567890" in base32. */
const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
const TERMINAL = "/api/machine/terminal"
const DESKTOP = "/api/machine/desktop"

const open = (at: Pick<Machine, "address">, body: Record<string, string>, headers: Record<string, string> = {}) =>
  ask(at.address, "POST", "/api/machine/open", { headers: { ...KEY, ...headers }, body })

describe("who may knock", () => {
  test("this machine, the tailnet and the networks the file names are private, and nothing else is", () => {
    for (const ours of ["127.0.0.1", "127.8.0.1", "::1", "100.64.0.1", "100.127.255.254", "fd7a:115c:a1e0::5"]) {
      expect(isPrivate(ours), ours).toBe(true)
    }
    for (const not of ["100.128.0.1", "192.168.1.4", "203.0.113.9", "8.8.8.8", "::", "fd7b::1", "::ffff:127.0.0.1", "", "nobody", "127.0.0.1.evil"]) {
      expect(isPrivate(not), not).toBe(false)
    }
    expect(isPrivate("192.168.1.4", ["192.168.1.0/24", "nonsense"])).toBe(true)
    expect(isPrivate("192.168.2.4", ["192.168.1.0/24"])).toBe(false)
    expect(isPrivate("2001:db8::4", ["2001:db8::/32"])).toBe(true)
  })

  test("only a declared proxy is believed about whom it relays", () => {
    const loopback = ["127.0.0.1", "::1"]
    expect(relayedBy("127.0.0.1", "", loopback)).toBe("127.0.0.1")
    expect(relayedBy("::ffff:127.0.0.1", "100.64.0.9", loopback)).toBe("100.64.0.9")
    // What the caller wrote itself comes first; the proxy's word is the last.
    expect(relayedBy("127.0.0.1", "127.0.0.1, 203.0.113.9", loopback)).toBe("203.0.113.9")
    expect(relayedBy("203.0.113.9", "127.0.0.1", loopback)).toBe("203.0.113.9")
    expect(relayedBy("127.0.0.1", "unknown", loopback)).toBe("unknown")
    // A proxy that names nobody does not make them this machine.
    expect(isPrivate(relayedBy("127.0.0.1", "203.0.113.9,", loopback))).toBe(false)
    // Whole here, folded where the attempts are counted.
    expect(relayedBy("2001:db8::4", "", loopback)).toBe("2001:db8::4")
    expect(addressOf("2001:db8::4", "", loopback)).toBe("2001:db8::/64")
  })
})

describe("the second factor", () => {
  test("its codes are RFC 6238's", () => {
    expect(codeAt(SECRET, 1)).toBe("287082")
    expect(codeAt(SECRET, Math.floor(1_111_111_109 / 30))).toBe("081804")
    expect(codeAt(SECRET, Math.floor(20_000_000_000 / 30))).toBe("353130")
    expect(codeAt("not base32!", 1)).toBe("")
  })

  test("a step's either side is taken, and none twice", () => {
    const factor = new Factor()
    expect(factor.check(SECRET, codeAt(SECRET, 98), 100 * 30)).toBe(false)
    expect(factor.check(SECRET, codeAt(SECRET, 99), 100 * 30)).toBe(true)
    expect(factor.check(SECRET, codeAt(SECRET, 99), 100 * 30)).toBe(false)
    const code = codeAt(SECRET, 101)
    expect(factor.check(SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, 100 * 30)).toBe(true)
    // An earlier step than the last one taken is a replay too.
    expect(factor.check(SECRET, codeAt(SECRET, 100), 100 * 30)).toBe(false)
  })

  test("what is no code, or no secret, opens nothing", () => {
    for (const typed of ["", "12345", "1234567", "abcdef", "٢٨٧٠٨٢"]) expect(new Factor().check(SECRET, typed, 30)).toBe(false)
    expect(new Factor().check("", "287082", 30)).toBe(false)
    expect(new Factor().check("not base32!", "", 30)).toBe(false)
  })

  test("a new secret is one an app reads", () => {
    const secret = newSecret()
    expect(secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(newSecret()).not.toBe(secret)
    expect(factorAddress(secret, "a b")).toBe(`otpauth://totp/Ponos:a%20b?secret=${secret}&issuer=Ponos&digits=6&period=30`)
  })
})

test("a pass opens one door, once, within a minute", () => {
  let now = 0
  const passes = new Passes(() => now)
  const pass = passes.issue("terminal")
  expect(passes.redeem(pass, "terminal")).toBe(true)
  expect(passes.redeem(pass, "terminal")).toBe(false)
  const other = passes.issue("desktop")
  expect(passes.redeem(other, "terminal")).toBe(false)
  expect(passes.redeem(other, "desktop"), "spent at the wrong door").toBe(false)
  const late = passes.issue("desktop")
  now = 61
  expect(passes.redeem(late, "desktop")).toBe(false)
  expect(passes.redeem("", "desktop")).toBe(false)
})

test("the desktop is a host and a port, and a display on this machine", () => {
  expect(desktopAddress("127.0.0.1:5901")).toEqual({ host: "127.0.0.1", port: 5901 })
  expect(desktopAddress("[::1]:5901")).toEqual({ host: "::1", port: 5901 })
  for (const none of ["", "5901", "localhost", "host:", "host:99999"]) expect(desktopAddress(none)).toBeNull()
  expect(onScreen({ host: "127.0.0.1", port: 5903 })).toEqual({ DISPLAY: ":3" })
  expect(onScreen({ host: "203.0.113.9", port: 5903 })).toEqual({})
  expect(onScreen(null)).toEqual({})
  expect(proxied({})).toEqual([])
  expect(proxied({ PLAYWRIGHT_MCP_PROXY_SERVER: "socks5://home:1055" })).toEqual([
    "--proxy-server=socks5://home:1055",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  ])
})

describe("a WebSocket nobody may open is refused before it is accepted", () => {
  const SIGN_IN = '[web]\nemail = "me@example.com"\n[machine]\ndesktop = "127.0.0.1:1"\n'

  test.each<[string, Record<string, string>]>([
    ["signed out", { Authorization: "" }],
    ["with a wrong token", { Authorization: "Bearer a-guess" }],
    ["from another site's page", { Origin: "https://evil.example" }],
    ["from no page at all", { Origin: "" }],
    ["under another name", { Host: "evil.example" }],
    ["through Funnel", { "Tailscale-Funnel-Request": "?1" }],
    ["from the Internet, through this machine's proxy", { "X-Forwarded-For": "203.0.113.9" }],
    ["from a private network nobody named", { "X-Forwarded-For": "192.168.1.4" }],
    ["through a proxy that names nobody", { "X-Forwarded-For": "203.0.113.9," }],
  ])("%s, whatever its pass", async (_, headers) => {
    const at = await machine(SIGN_IN)
    for (const [door, path] of [["terminal", TERMINAL], ["desktop", DESKTOP]] as const) {
      const pass = at.console.passes.issue(door)
      expect(await knock(at.address, `${path}?pass=${pass}`, { headers }), door).toBe(403)
      // It was not even looked at: the page it was given to still opens with it.
      expect(at.console.passes.redeem(pass, door)).toBe(true)
    }
  })

  test.each(["reader", "member"] as const)("by a %s", async (role) => {
    const at = await machine(SIGN_IN, { PONOS_WEB_PASSWORD: digest("one I remember") })
    const { code } = at.console.accounts.invite(role)
    const joined = await ask(at.address, "POST", "/api/invite", {
      body: { code, name: "Tom", email: "tom@example.com", password: "long enough" },
    })
    expect(joined.status).toBe(200)
    const Cookie = joined.headers["set-cookie"]?.split(";")[0] ?? ""
    const signed = { Authorization: "", Cookie }
    expect((await ask(at.address, "GET", "/api/me", { headers: { Cookie } })).status).toBe(200)
    expect((await ask(at.address, "GET", "/api/machine", { headers: { Cookie } })).status).toBe(403)
    expect((await open({ ...at }, { door: "terminal" }, signed)).status).toBe(403)
    const pass = at.console.passes.issue("terminal")
    expect(await knock(at.address, `${TERMINAL}?pass=${pass}`, { headers: signed })).toBe(403)
    expect(at.console.passes.redeem(pass, "terminal")).toBe(true)
  })

  test("without a pass, with a spent one, or with the other door's", async () => {
    const at = await machine(SIGN_IN)
    expect(await knock(at.address, TERMINAL)).toBe(403)
    expect(await knock(at.address, `${TERMINAL}?pass=nonsense`)).toBe(403)
    const pass = await passFor(at, { door: "desktop" })
    expect(await knock(at.address, `${TERMINAL}?pass=${pass}`)).toBe(403)
    expect(await knock(at.address, `${DESKTOP}?pass=${pass}`)).toBe(403)
    const once = await passFor(at, { door: "terminal" })
    await opened(at.address, `${TERMINAL}?pass=${once}`)
    expect(await knock(at.address, `${TERMINAL}?pass=${once}`)).toBe(403)
  })

  test("at any other address", async () => {
    const at = await machine()
    for (const path of ["/", "/api/events", "/api/machine", "/api/machine/terminal/more", "//api/machine/terminal", "/api/machine/%74erminal"]) {
      const pass = await passFor(at, { door: "terminal" })
      expect(await knock(at.address, `${path}?pass=${pass}`), path).toBe(403)
    }
  })
})

// Each failure makes its address wait before its token is looked at again: from others, then.
const from = (host: number) => ({ "X-Forwarded-For": `100.64.0.${host}` })

describe("confirming a door", () => {
  test("it is refused from outside, for a door that is none, and for a desktop there is not", async () => {
    const at = await machine()
    expect(await open(at, { door: "window" })).toMatchObject({ status: 400 })
    expect(await open(at, { door: "terminal", profile: "hermez" })).toMatchObject({ status: 400 })
    expect(await open(at, { door: "desktop" })).toMatchObject({ status: 409, body: { error: "there is no desktop here" } })
    const outside = await open(at, { door: "terminal" }, { "X-Forwarded-For": "203.0.113.9" })
    expect(outside).toMatchObject({
      status: 403,
      body: { error: "the machine opens from this machine or the tailnet only, not from 203.0.113.9" },
    })
    // Funnel relays from this machine: its header is what says where it came from.
    expect(await open(at, { door: "terminal" }, { "Tailscale-Funnel-Request": "?1" })).toMatchObject({ status: 404 })
    expect(openings(at.console.board)).toEqual([])
  })

  test("it asks for the code when there is a second factor, and takes one once", async () => {
    const at = await machine("", { PONOS_MACHINE_TOTP: SECRET })
    const wrong = { status: 403, body: { error: "the code is wrong, or already used" } }
    expect(await open(at, { door: "terminal" })).toMatchObject(wrong)
    const code = codeAt(SECRET, Math.floor(Date.now() / 30_000))
    expect(await open(at, { door: "terminal", code }, from(2))).toMatchObject({ status: 200 })
    expect(await open(at, { door: "terminal", code }, from(3))).toMatchObject(wrong)
    expect(await open(at, { door: "terminal", code }, from(3)), "a guess is counted").toMatchObject({ status: 429 })
    const { body } = await ask(at.address, "GET", "/api/machine", { headers: { ...KEY, ...from(4) } })
    expect(body).toMatchObject({ second_factor: true })
    expect(JSON.stringify(body)).not.toContain(SECRET)
  })

  test("it is written down: who, when, which, from where", async () => {
    const at = await machine('[machine]\nnetworks = ["192.168.1.0/24"]\n')
    await passFor(at, { door: "terminal" })
    await open(at, { door: "terminal" }, { "X-Forwarded-For": "192.168.1.4" })
    const { body } = await ask(at.address, "GET", "/api/machine", { headers: { ...KEY, "X-Forwarded-For": "192.168.2.4" } })
    expect(body).toMatchObject({
      desktop: false,
      terminal: true,
      second_factor: false,
      reachable: false,
      address: "192.168.2.4",
      openings: [
        { who: "token", door: "terminal", address: "192.168.1.4", profile: "" },
        { who: "token", door: "terminal", address: "127.0.0.1", profile: "" },
      ],
    })
  })
})

const shell = async (at: Machine, size = "") => {
  const socket = await opened(at.address, `${TERMINAL}?pass=${await passFor(at, { door: "terminal" })}${size}`)
  return { socket, ...heard(socket), type: (text: string) => socket.send(Buffer.from(text)) }
}

describe("the terminal", () => {
  test("is a login shell in the workspace, at the size the page says", async () => {
    const at = await machine()
    const { socket, type, until } = await shell(at, "&columns=100&rows=30")
    type("stty size; tty; echo $TERM$COLORTERM\n")
    await until("30 100")
    await until(/\/dev\/pts\/\d+/)
    await until("xterm-256colortruecolor")
    socket.send(JSON.stringify({ resize: [140, 50] }))
    // The size is set beside the shell: asked again until it took.
    await vi.waitFor(async () => {
      type("echo size=$(stty size)\n")
      await new Promise((later) => setTimeout(later, 150))
      expect(await until("size=")).toContain("size=50 140")
    }, 5000)
    // What is no size is passed over, and is not typed either.
    socket.send("rm nothing")
    type("echo still-$((40+2))\n")
    expect(await until("still-42")).not.toContain("rm nothing")
  })

  test("Ctrl-C reaches what runs in it", async () => {
    const { type, until } = await shell(await machine())
    type("echo before-$((1+1)); sleep 60\n")
    await until("before-2")
    await new Promise((later) => setTimeout(later, 200))
    type("\x03")
    type("echo after-$((2+2))\n")
    await until("after-4")
  })

  test("closes with its shell, and ends it when it closes", async () => {
    const at = await machine()
    const left = await shell(at)
    const closed = new Promise((over) => left.socket.once("close", over))
    left.type("exit\n")
    await closed

    const { socket, type, until } = await shell(at)
    type("echo pid=$$.\n")
    const [, pid = ""] = /pid=(\d+)\./.exec(await until(/pid=\d+\./)) ?? []
    expect(existsSync(`/proc/${pid}`)).toBe(true)
    socket.close()
    await vi.waitFor(() => expect(existsSync(`/proc/${pid}`)).toBe(false), 5000)
  })

  test("one that will not hear is killed, and none outlives its console", async () => {
    const at = await machine()
    const { type, until } = await shell(at)
    type("trap '' HUP; echo pid=$$.\n")
    const [, pid = ""] = /pid=(\d+)\./.exec(await until(/pid=\d+\./)) ?? []
    await at.close()
    expect(existsSync(`/proc/${pid}`)).toBe(false)
  })
})

describe("the desktop", () => {
  test("is relayed both ways, whole, and closed with either side", async () => {
    const { connections, port } = await screen()
    const at = await machine(`[machine]\ndesktop = "127.0.0.1:${port}"\n`)
    const socket = await opened(at.address, `${DESKTOP}?pass=${await passFor(at, { door: "desktop" })}`, { protocols: ["binary"] })
    expect(socket.protocol).toBe("binary")
    const { all, until } = heard(socket)
    await until("RFB 003.008\n")
    const large = "x".repeat(3 * 1024 * 1024)
    socket.send(Buffer.from(large))
    await vi.waitFor(() => expect(all().length).toBe(12 + large.length), 8000)
    socket.close()
    await vi.waitFor(() => expect(connections.size).toBe(0))

    const again = await opened(at.address, `${DESKTOP}?pass=${await passFor(at, { door: "desktop" })}`)
    heard(again)
    const closed = new Promise((over) => again.once("close", over))
    await vi.waitFor(() => expect(connections.size).toBe(1))
    for (const connection of connections) connection.destroy()
    await closed
  })

  test("that does not answer is refused", async () => {
    const at = await machine('[machine]\ndesktop = "127.0.0.1:1"\n')
    expect(await knock(at.address, `${DESKTOP}?pass=${await passFor(at, { door: "desktop" })}`)).toBe(403)
  })
})

const FILE = (folder: string) =>
  `[machine]\ndesktop = "127.0.0.1:5907"\n[browsers.hermez]\nfolder = "${folder}"\nidentity = "the agency"\n`

describe("a profile opened on the desktop", () => {
  /** A Chromium that writes how it was started, and leaves its window open. */
  const WINDOW = '#!/bin/sh\nprintf "%s\\n" "$DISPLAY" "$TMPDIR" "$@" > "$HOME/window.part"\nmv "$HOME/window.part" "$HOME/window"\nexec sleep 60\n'

  async function profiled() {
    const at = await machine("", { PLAYWRIGHT_MCP_PROXY_SERVER: "socks5://home:1055" })
    const root = at.at.environment["HOME"] ?? ""
    const folder = join(root, "profile")
    const { writeFileSync } = await import("node:fs")
    writeFileSync(join(at.at.config, "config.toml"), FILE(folder))
    program(join(root, "bin"), "chromium", WINDOW)
    const state = async () => {
      const { body } = await ask(at.address, "GET", "/api/machine", { headers: KEY })
      return (body as { profiles: { name: string; holder: string; who: string }[] }).profiles[0]
    }
    return { ...at, folder, window: join(root, "window"), state }
  }

  test("is held by who opened it, on its own folder and screen, until it is given back", async () => {
    const at = await profiled()
    expect(await at.state()).toMatchObject({ name: "hermez", identity: "the agency", holder: "" })
    await passFor(at, { door: "desktop", profile: "Hermez" })
    expect(await at.state()).toMatchObject({ holder: "person", who: "token" })
    await vi.waitFor(() => expect(existsSync(at.window)).toBe(true))
    const [display, temporary, ...given] = readFileSync(at.window, "utf8").trim().split("\n")
    expect(display).toBe(":7")
    expect(temporary).toBe(at.console.holds.shortTmp("hermez"))
    expect(given).toEqual(expect.arrayContaining([`--user-data-dir=${at.folder}`, "--password-store=basic", "--proxy-server=socks5://home:1055"]))
    // A second click finds it open.
    await passFor(at, { door: "desktop", profile: "hermez" })
    expect(openings(at.console.board).map(({ profile }) => profile)).toEqual(["hermez", "hermez"])

    const given2 = await ask(at.address, "POST", "/api/machine/profiles/hermez/release", { headers: KEY })
    expect(given2).toMatchObject({ status: 200, body: { ok: true } })
    expect(await at.state()).toMatchObject({ holder: "" })
    expect(existsSync(temporary ?? "")).toBe(false)
    expect(await ask(at.address, "POST", "/api/machine/profiles/nobody/release", { headers: KEY })).toMatchObject({ status: 404 })
  })

  test("a session's is refused, and is not a person's to give back", async () => {
    const at = await profiled()
    expect(at.console.holds.take(["hermez"], { ticket: "T-1" })).toEqual([])
    expect(await open(at, { door: "desktop", profile: "hermez" })).toMatchObject({
      status: 409,
      body: { error: "a session holds it, for T-1" },
    })
    await at.console.windows.giveBack("hermez")
    expect(await at.state()).toMatchObject({ holder: "session" })
    expect(existsSync(at.window)).toBe(false)
    expect(openings(at.console.board)).toEqual([])
  })

  test("closed by hand, or forgotten for hours, it is given back", async () => {
    const at = await profiled()
    program(join(at.at.environment["HOME"] ?? "", "bin"), "chromium", "#!/bin/sh\nexit 0\n")
    await passFor(at, { door: "desktop", profile: "hermez" })
    await vi.waitFor(async () => expect(await at.state()).toMatchObject({ holder: "" }))
    // Taken by a console that is gone: nobody has its window any more.
    at.console.holds.take(["hermez"], { who: "me@example.com" })
    const HOUR = 3_600_000
    expect(await at.console.windows.expire(Date.now() + HOUR)).toEqual([])
    expect(await at.console.windows.expire(Date.now() + 5 * HOUR)).toEqual(["hermez"])
    expect(at.console.holds.all().size).toBe(0)
  })

  test("a profile that is none, or a machine without Chromium, says so", async () => {
    const at = await profiled()
    expect(await at.console.windows.open("constructor", "me")).toBe("no such profile")
    expect(await open(at, { door: "desktop", profile: "nobody" })).toMatchObject({ status: 409, body: { error: "no such profile" } })
    const bare = await machine(FILE(at.folder), { PATH: join(at.folder, "nothing") })
    expect(await open(bare, { door: "desktop", profile: "hermez" })).toMatchObject({ status: 409, body: { error: "Chromium is not installed" } })
  })
})

const ticket = (id: string, column: string, block?: unknown) => ({ id, column, public_id: `P-${id}`, title: `T${id}`, ...(block !== undefined && { block }) })

describe("the icon by the clock", () => {
  const why = { en: "Question", fr: "Question posée" }

  test("says the most pressing state first, and the blocked tickets in all of them", () => {
    const blocked = ticket("1", "blocked", { label: why, code: "x" })
    const running = ticket("2", "running")
    const shown = [{ id: "1", public_id: "P-1", title: "T1", why }]
    expect(iconState([blocked, running], "running")).toEqual({ state: "blocked", daemon: "running", running: 1, blocked: shown })
    expect(iconState([blocked, running], "failed")).toEqual({ state: "stopped", daemon: "failed", running: 1, blocked: shown })
    expect(iconState([running, ticket("3", "review")], "running").state).toBe("working")
    expect(iconState([ticket("3", "review"), ticket("4", "done")], "running").state).toBe("idle")
    expect(iconState([ticket("5", "blocked", null)], "running").blocked[0]?.why).toEqual({ en: "", fr: "" })
  })

  test("asks with the token and no cookie", async () => {
    const at = await machine("", { PONOS_CONTAINER: "1" })
    expect((await ask(at.address, "GET", "/api/desktop")).status).toBe(401)
    const { body, status } = await ask(at.address, "GET", "/api/desktop", { headers: { Authorization: `Bearer ${TOKEN}` } })
    expect(status).toBe(200)
    expect(body).toEqual({ state: "stopped", daemon: "stopped", running: 0, blocked: [] })
  })
})
