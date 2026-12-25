/**
 * What the user's systemd says about the daemon — `systemd.py`.
 *
 * `is-enabled` alone is not enough: an enabled unit can be failed, or stopped by hand. So
 * `ActiveState` is read beside it.
 */

import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"

export const SERVICE = "ponos.service"
/** What the service's unit sets so that its sessions yield to the desktop. */
export const PRIORITY = ["Nice", "CPUWeight", "IOSchedulingClass", "MemoryHigh"] as const

export interface Service {
  /** What `is-enabled` says — or `no systemd`, `not installed`, `unknown`. */
  enabled: string
  /** `ActiveState`: `active`, `inactive`, `failed`, `activating`… */
  active: string
  substate: string
  /** How many times systemd had to start it again. */
  restarts: number
}

/** `systemctl --user`, and what it wrote whatever its code; null when it could not be asked. */
export type Systemctl = (...args: string[]) => Promise<string | null>

export const systemctl: Systemctl = (...args) =>
  new Promise((answered) => {
    execFile("systemctl", ["--user", ...args], { timeout: 10_000 }, (error, out) => {
      // A code is an answer: `is-enabled` ends on 1 for a unit that is disabled.
      answered(error && typeof error.code !== "number" ? null : out)
    })
  })

function fieldsOf(shown: string): Record<string, string> {
  const lines = shown.split("\n").filter(Boolean)
  return Object.fromEntries(
    lines.map((line) => {
      const [key = "", ...value] = line.split("=")
      return [key.trim(), value.join("=").trim()]
    }),
  )
}

/** What `is-enabled` and `show` said, read. */
export function describe(enabled: string, shown: string): Service {
  const { ActiveState = "", SubState = "", NRestarts = "" } = fieldsOf(shown)
  return { enabled, active: ActiveState, substate: SubState, restarts: /^\d+$/.test(NRestarts) ? Number(NRestarts) : 0 }
}

/** One word for the header: `running`, or why it is not. */
export function label({ active, enabled }: Pick<Service, "active" | "enabled">): string {
  if (active === "active") return "running"
  return enabled === "enabled" ? active || "stopped" : enabled
}

/** `installed` says whether there is a `systemctl` here at all. */
export async function read(installed: boolean, ask: Systemctl = systemctl): Promise<Service> {
  if (!installed) return describe("no systemd", "")
  const enabled = await ask("is-enabled", SERVICE)
  const shown = await ask("show", SERVICE, "-p", "ActiveState,SubState,NRestarts")
  if (enabled === null || shown === null) return describe("unknown", "")
  return describe(enabled.trim() || "not installed", shown)
}

/**
 * What systemd applies to the daemon's service, empty when it cannot tell. Read off the loaded
 * unit rather than the file: one rewritten without a `daemon-reload` still runs at the old rank.
 */
export async function priority(installed: boolean, ask: Systemctl = systemctl): Promise<Record<string, string>> {
  return installed ? fieldsOf((await ask("show", SERVICE, "-p", PRIORITY.join(","))) ?? "") : {}
}

/**
 * Whether the daemon the installer started without systemd is still there. A restart leaves
 * its PID file behind and may hand the number to somebody else: the command line is read too.
 */
export function looping(state: string): boolean {
  try {
    const pid = readFileSync(join(state, "web", "run.pid"), "utf8").trim()
    return /^\d+$/.test(pid) && readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").includes("daemon")
  } catch {
    return false
  }
}
