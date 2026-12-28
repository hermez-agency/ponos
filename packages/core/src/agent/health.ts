/**
 * What a check of the installation says, and the one check the console can make when no daemon
 * is there to make the others — `health/check.py`, and `_service` of `health/machine.py`.
 */

import type { Service } from "./systemd.ts"

export type FixAction = "state_private" | "stray_processes" | "project_branch" | "vault_every_project" | "use_provider"

/** What Ponos can do about a check, once it is confirmed. */
export interface Fix {
  action: FixAction
  label: string
  confirm: string
  /** The names it is about, quoted, for the sentence that asks. */
  missing: string
  target: string
}

/**
 * One question and its answer. The sentences are templates: `{{name}}` is a hole of `params`,
 * which the terminal fills in and the console's dictionary translates around.
 */
export interface HealthCheck {
  code: string
  group: string
  /** `info` is a setting said rather than judged. */
  state: "ok" | "warn" | "error" | "info"
  title: string
  said: string
  params: Record<string, string>
  /** Why it is likely so, and what to do by hand. */
  cause: string
  steps: string[]
  url: string
  /** What a tool printed, quoted — never translated. */
  evidence: string
  /** What each name in a list is worth; the name is a thing of the user's own. */
  notes: { name: string; said: string[] }[]
  /** Null when Ponos cannot make the fix itself. */
  fix: Fix | null
}

export type CheckDetails = Partial<Omit<HealthCheck, "code" | "group" | "state" | "title" | "said">>

export function check(
  code: string,
  state: HealthCheck["state"],
  title: string,
  said: string,
  details: CheckDetails = {},
): HealthCheck {
  const none = { params: {}, cause: "", steps: [], url: "", evidence: "", notes: [], fix: null }
  return { code, group: code.split(".", 1)[0] ?? "", state, title, said, ...none, ...details }
}

export const problemsIn = (checks: readonly HealthCheck[]): number => checks.filter(({ state }) => state === "error").length

/** Nothing takes a ticket here until somebody starts it: said without systemd to ask. */
export function noDaemon(): HealthCheck {
  const said =
    "No systemd here and no daemon: no ticket is taken until `ponos daemon` is started (`ponos run` for a single run)."
  return check("machine.runner", "warn", "Runner", said)
}

/** Why nobody answers for the daemon, from what systemd says of it. */
export function daemonCheck(service: Pick<Service, "active" | "enabled">): HealthCheck {
  return service.enabled === "unknown" || service.enabled === "no systemd" ? noDaemon() : serviceCheck(service)
}

/**
 * The daemon's unit, and an error while it is not running. `enabled` says nothing of a unit
 * that failed or was stopped by hand: `ActiveState` is what tells.
 */
export function serviceCheck({ active, enabled }: Pick<Service, "active" | "enabled">): HealthCheck {
  if (enabled !== "enabled") {
    return check("machine.runner", "error", "Runner", "The runner's daemon is {{state}}: no ticket is picked up.", {
      params: { state: enabled },
      cause: "`ponos service on` was never run, or ponos.service was disabled.",
      steps: ["In a terminal on this machine, run `ponos service on`."],
    })
  }
  if (active === "active") return check("machine.runner", "ok", "Runner", "The runner's daemon is running.")
  return check("machine.runner", "error", "Runner", "The runner's daemon is enabled but not running ({{state}}).", {
    params: { state: active || "stopped" },
    cause: "ponos.service stopped, or keeps failing to start.",
    steps: [
      "In a terminal on this machine, run `ponos service on`.",
      "If it stops again, read why: `journalctl --user -u ponos.service -n 50`.",
    ],
  })
}
