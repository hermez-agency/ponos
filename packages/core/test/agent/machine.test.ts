/** What the agent asks of its machine: the site of a login, the service, the two doors on the tailnet. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, onTestFinished, test } from "vitest"

import { hostOf, sameSite, systemd, tailscale } from "../../src/agent/index.ts"

describe("a login's site", () => {
  const entry = "https://dokploy.cardona.digital/login"

  test.each([
    "https://dokploy.cardona.digital/dashboard",
    "https://DOKPLOY.cardona.digital./",
    "https://eu.dokploy.cardona.digital/",
    "dokploy.cardona.digital",
  ])("a login is typed on %s", (url) => {
    expect(sameSite(url, entry)).toBe(true)
  })

  test.each([
    "https://cardona.digital/",
    "https://dokploy.cardona.digital.evil.io/",
    "https://evil-dokploy.cardona.digital.io/",
    "https://evildokploy.cardona.digital/",
    // As Chromium reads them: the host is what follows the `@`, and a backslash is a slash.
    "https://dokploy.cardona.digital@evil.io/",
    "https://evil.io\\@dokploy.cardona.digital/",
    "not a url at all",
    "",
  ])("and never on %s", (url) => {
    expect(sameSite(url, entry)).toBe(false)
  })

  test("an entry without an address has no site", () => {
    expect(sameSite(entry, "")).toBe(false)
    expect(hostOf("about:blank")).toBe("")
  })
})

const says = (enabled: string | null, shown: string | null): systemd.Systemctl => (verb) =>
  Promise.resolve(verb === "is-enabled" ? enabled : shown)

describe("the service", () => {
  test("an enabled unit may be failed: what it does is said, not what it is meant to do", async () => {
    const failed = await systemd.read(true, says("enabled\n", "ActiveState=failed\nSubState=failed\nNRestarts=5\n"))
    expect(failed).toEqual({ enabled: "enabled", active: "failed", substate: "failed", restarts: 5 })
    expect(systemd.label(failed)).toBe("failed")
    expect(systemd.label(systemd.describe("enabled", "ActiveState=active\n"))).toBe("running")
    expect(systemd.label(systemd.describe("disabled", "ActiveState=inactive\n"))).toBe("disabled")
    expect(systemd.label(systemd.describe("enabled", ""))).toBe("stopped")
  })

  test("no systemd, no unit, no answer: each has its word", async () => {
    expect(systemd.label(await systemd.read(false))).toBe("no systemd")
    expect(systemd.label(await systemd.read(true, says("", "")))).toBe("not installed")
    expect(systemd.label(await systemd.read(true, says(null, null)))).toBe("unknown")
    expect(await systemd.priority(false)).toEqual({})
    expect(await systemd.priority(true, says("", "Nice=10\nCPUWeight=50\n"))).toEqual({ Nice: "10", CPUWeight: "50" })
  })

  test("the daemon without systemd is told by its pid file and its command line", () => {
    const state = mkdtempSync(join(tmpdir(), "ponos-core-"))
    onTestFinished(() => rmSync(state, { recursive: true, force: true }))
    expect(systemd.looping(state)).toBe(false)
    mkdirSync(join(state, "web"))
    // Alive, and somebody else's.
    writeFileSync(join(state, "web", "run.pid"), String(process.pid))
    expect(systemd.looping(state)).toBe(false)
    writeFileSync(join(state, "web", "run.pid"), "../1")
    expect(systemd.looping(state)).toBe(false)
  })
})

const NAME = "laptop.tail1234.ts.net"

function served({ extra = {}, funnel = true, port = 8787 } = {}): string {
  const local = `http://127.0.0.1:${port}`
  const open = tailscale.PUBLIC_PATHS.map((path) => [path, { Proxy: local + path }])
  return JSON.stringify({
    Web: {
      [`${NAME}:8443`]: { Handlers: { "/": { Proxy: local } } },
      [`${NAME}:443`]: { Handlers: { ...Object.fromEntries(open), ...extra } },
    },
    AllowFunnel: funnel ? { [`${NAME}:443`]: true } : {},
  })
}

const held = (json: string) => tailscale.configured(json, NAME, 8787)

const refuses: tailscale.Run = ([verb]) =>
  Promise.resolve(
    verb === "status"
      ? { code: 0, out: JSON.stringify({ BackendState: "Running", Self: { DNSName: NAME } }), err: "" }
      : { code: 1, out: "", err: "Funnel not available\nask an admin" },
  )

test("Funnel reaches those paths and what is under them, not what starts like them", () => {
  const allowed = ["/mcp", "/oauth/token", "/.well-known/oauth-protected-resource/mcp", "/api/hooks/x"]
  expect(allowed.every(tailscale.funnelAllowed)).toBe(true)
  expect(["/", "/api/tickets", "/mcpx", "/api/machine/terminal"].some(tailscale.funnelAllowed)).toBe(false)
})

describe("the doors on the tailnet", () => {
  test("the MCP paths go through Funnel, the console on another port and never its root", () => {
    const [console, ...funnelled] = tailscale.commands(8787)
    expect(console).toEqual(["serve", "--bg", "--https=8443", "http://127.0.0.1:8787"])
    expect(funnelled.map((line) => line.slice(0, 4))).toEqual(
      ["/mcp", "/oauth", "/.well-known", "/api/hooks"].map((path) => ["funnel", "--bg", "--https=443", `--set-path=${path}`]),
    )
    expect(funnelled.some((line) => line.at(-1)?.endsWith(":8787"))).toBe(false)
  })

  test("both doors are in place only when they are exactly ours", () => {
    expect(held(served())).toBe(true)
    expect(["{}", "not json", served({ port: 9000 }), served({ funnel: false })].map(held)).toEqual([false, false, false, false])
    // A root handler on the funnel port is the console, public.
    expect(held(served({ extra: { "/": { Proxy: "http://127.0.0.1:8787" } } }))).toBe(false)
  })

  test("the watch waits for the tailnet, publishes, and publishes again after a drift", async () => {
    const on = { backend: "Stopped", serve: "{}" }
    const [ran, said]: [string[][], string[]] = [[], []]
    const run: tailscale.Run = (args) => {
      ran.push([...args])
      const [verb, what] = args
      if (verb === "status") {
        return Promise.resolve({ code: 0, out: JSON.stringify({ BackendState: on.backend, Self: { DNSName: `${NAME}.` } }), err: "" })
      }
      if (what === "status") return Promise.resolve({ code: 0, out: on.serve, err: "" })
      on.serve = served()
      return Promise.resolve({ code: 0, out: "", err: "" })
    }
    let step = -1
    const sleep = () => {
      step += 1
      if (step === 1) on.backend = "Running"
      if (step === 4) on.serve = "{}"
      return Promise.resolve()
    }
    await tailscale.watch(8787, { run, sleep, say: (line) => said.push(line), rounds: 7 })
    expect(ran.filter(([verb, what]) => verb !== "status" && what !== "status")).toHaveLength(2 * 5)
    expect(said[0]).toMatch(/^tailscale is Stopped/)
    expect(said.filter((line) => line.includes("serving"))).toHaveLength(2)
  })

  test("a missing binary, and a refusal, are said once and stop nothing", async () => {
    const said: string[] = []
    const watching = { sleep: () => Promise.resolve(), say: (line: string) => said.push(line), rounds: 3 }
    await tailscale.watch(8787, { ...watching, run: () => Promise.reject(new tailscale.TailscaleError("tailscale is not installed")) })
    expect(said.splice(0)).toEqual(["tailscale is not installed"])
    await tailscale.watch(8787, { ...watching, run: refuses })
    expect(said).toEqual([expect.stringMatching(/^tailscale serve .*: ask an admin$/)])
  })
})
