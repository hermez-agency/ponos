/** The screen reader given back as it was, and the desktop's unit, with stand-ins for GNOME and systemd. */

import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { COMPUTER } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { desktopService, installDesktop, unitText } from "../src/desktop-service.ts"
import { chooseOrca, leaseDesktop, orcaDetails, orcaState, settleOrca, switchOrca } from "../src/orca.ts"
import { executable, fake, machine } from "./support.ts"

/** A `gsettings` that keeps its value in a file, a `systemctl` that logs. */
function desktop({ binary = true, gnome = true, on = false } = {}) {
  const { bin, root, state } = machine()
  const at = (name: string) => join(root, name)
  const put = (name: string, text: string) => writeFileSync(at(name), text)
  put("value", String(on))
  put("unit", on ? "active" : "inactive")
  put("startup", on ? "enabled" : "disabled")
  put("calls", "")
  const script = (name: string, body: string) => executable(join(bin, name), `#!/bin/sh\n${body}\n`)
  if (gnome) script("gsettings", `[ "$1" = get ] && cat "${at("value")}" && exit 0\n[ "$1" = set ] && printf %s "$4" > "${at("value")}"`)
  if (binary) script("orca", "exit 0")
  script(
    "systemctl",
    `echo "$@" >> "${at("calls")}"
case "$*" in *stop*) printf stopped > "${at("unit")}";; esac
case "$*" in *disable*) printf disabled > "${at("startup")}";; esac
case "$*" in *is-enabled*) cat "${at("startup")}";; esac
case "$*" in *is-active*) cat "${at("unit")}";; esac`,
  )
  const file = join(state, "orca.json")
  return {
    file,
    setting: () => readFileSync(at("value"), "utf8"),
    /** What Cua Driver does while it reads the accessibility tree. */
    turnedOn: () => put("value", "true"),
    calls: () => readFileSync(at("calls"), "utf8"),
    held: () => existsSync(file),
    rules: (name: string, computer = true) => {
      put(name, JSON.stringify({ computer }))
      return at(name)
    },
  }
}

const DEAD = 2 ** 22 + 12345

/** A daemon that died with that lease in its hands. */
function abandon(file: string, more: object = {}): void {
  const held = JSON.parse(readFileSync(file, "utf8")) as { leases: Record<string, object> }
  for (const lease of Object.values(held.leases)) Object.assign(lease, { pid: DEAD, session: null, ...more })
  writeFileSync(file, JSON.stringify(held))
}

test("a session that leaves Orca on finds it off again", async () => {
  const on = desktop()
  const lease = await leaseDesktop(on.rules("a"))
  on.turnedOn()
  expect(on.held()).toBe(true)
  await lease.release()
  expect([on.setting(), on.held()]).toEqual(["false", false])
})

test("on before the session, it stays on", async () => {
  const on = desktop({ on: true })
  await (await leaseDesktop(on.rules("a"))).release()
  expect(on.setting()).toBe("true")
  expect(on.calls()).not.toContain("stop")
})

test("sessions side by side restore once, after the last, what the first one found", async () => {
  const on = desktop()
  const first = await leaseDesktop(on.rules("a"))
  on.turnedOn()
  const second = await leaseDesktop(on.rules("b"))
  await second.release()
  expect(on.setting()).toBe("true")
  await first.release()
  expect(on.setting()).toBe("false")
})

test("the user's own switch during a session wins", async () => {
  const on = desktop()
  const lease = await leaseDesktop(on.rules("a"))
  expect(await chooseOrca(true)).toBe("")
  await lease.release()
  expect(on.setting()).toBe("true")
})

test("a session without the desktop takes no lease", async () => {
  const on = desktop()
  for (const rules of [on.rules("a", false), "", "/nowhere"]) await leaseDesktop(rules)
  expect(on.held()).toBe(false)
})

test("the lease of a daemon that died is let go after a while, not before the next one took it", async () => {
  const on = desktop()
  await leaseDesktop(on.rules("a"))
  on.turnedOn()
  abandon(on.file)
  await settleOrca()
  expect([on.held(), on.setting()]).toEqual([true, "true"])
  // The daemon after it takes it again, `before` kept.
  const again = await leaseDesktop(on.rules("a"))
  await again.follow(process.pid)
  abandon(on.file, { at: 1, session: process.pid })
  await settleOrca()
  expect(on.held()).toBe(true)
  abandon(on.file, { at: 1 })
  await settleOrca()
  expect([on.held(), on.setting()]).toEqual([false, "false"])
})

test("turned off, the unit is stopped, taken out of the start-up, and the setting read back", async () => {
  const on = desktop({ on: true })
  expect(await orcaDetails()).toEqual({ state: "on", service: "active", startup: "enabled" })
  expect(await switchOrca(false)).toBe("")
  expect(on.calls()).toContain("--user stop orca.service")
  expect(await orcaDetails()).toEqual({ state: "off", service: "stopped", startup: "disabled" })
  expect(await switchOrca(true)).toBe("")
  expect(await orcaState()).toBe("on")
})

test.each([{ gnome: false }, { binary: false }])("without GNOME or Orca nothing breaks: %o", async (lacking) => {
  const on = desktop(lacking)
  expect(await orcaDetails()).toEqual({ state: "unavailable" })
  expect(await switchOrca(true)).toBe("Orca is not available on this machine")
  await (await leaseDesktop(on.rules("a"))).release()
  await settleOrca()
  expect(on.held()).toBe(false)
})

test("the unit runs `serve`, and is enabled then started under the user's own configuration", async () => {
  const on = machine()
  const computer = { ...COMPUTER, enabled: true }
  expect(await installDesktop(computer)).toBe("systemd is not available here")
  expect(await desktopService()).toBe("unknown")
  const systemctl = fake(on, "systemctl", [{ when: "is-active", out: "active\n" }, { when: "", out: "" }])
  expect(await installDesktop(computer)).toBe("`cua-driver` is not found")
  expect(systemctl.calls()).toEqual([])

  chmodSync(executable(join(on.bin, "cua-driver"), "#!/bin/sh\n"), 0o755)
  expect(await installDesktop(computer)).toBe("")
  expect(systemctl.calls().map(({ args }) => args.join(" "))).toEqual([
    "--user daemon-reload",
    "--user enable --now ponos-cua-driver.service",
  ])
  const unit = join(on.root, "config", "systemd", "user", "ponos-cua-driver.service")
  expect(readFileSync(unit, "utf8")).toBe(unitText(computer))
  expect(unitText(computer)).toContain("ExecStart=cua-driver serve\n")
  expect(await desktopService()).toBe("active")

  systemctl.answer([{ when: "", err: "no bus", code: 1 }])
  expect(await installDesktop(computer)).toBe("no bus")
})
