/** What every group of checks is written with — `health/check.py`. */

import { lines, trim } from "@ponos/core"
import type { Fix, FixAction, HealthCheck } from "@ponos/core/agent"
import { localMoment } from "@ponos/db"

import { toolInstall } from "../prerequisites.ts"
import type { Runner } from "../runner.ts"

export { check, type CheckDetails, type HealthCheck } from "@ponos/core/agent"

/** In seconds: one probe never holds a page for longer, and a remote that does not answer is the case at hand. */
export const PROBE_TIMEOUT = 15

export const GROUPS = ["board", "github", "claude", "projects", "machine", "settings"] as const
export type Group = (typeof GROUPS)[number]

/** What the checks read: a run of the daemon, or of the command alone. */
export type HealthDesk = Pick<
  Runner,
  | "access"
  | "apps"
  | "board"
  | "claimed"
  | "config"
  | "configure"
  | "container"
  | "github"
  | "holds"
  | "http"
  | "ledger"
  | "library"
  | "live"
  | "login"
  | "machine"
  | "masking"
  | "providers"
  | "resolver"
  | "settings"
  | "spending"
  | "state"
  | "usage"
  | "vault"
>

/** A sentence of a check with its holes filled, for the terminal. */
export function filled({ params }: Pick<HealthCheck, "params">, template: string): string {
  return template.replaceAll(/\{\{(\w+)\}\}/g, (hole, name: string) => params[name] ?? hole)
}

export const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))
export const firstLineOf = (text: string): string => lines(trim(text))[0] ?? ""

/** The steps of a check whose tool is missing: first the command that installs it here, when one is known. */
export function installing(tool: string, ...steps: string[]): Pick<HealthCheck, "steps" | "params"> {
  const command = toolInstall(tool)
  return command ? { steps: ["Install it: `{{command}}`.", ...steps], params: { command } } : { steps, params: {} }
}

export function fix(action: FixAction, label: string, confirm: string, names: readonly string[] = [], target = ""): Fix {
  return { action, label, confirm, missing: names.map((name) => `“${name}”`).join(", "), target }
}

/** `2026-09-14 09:00`, on this machine's clock. */
export const minuteOf = (at: Date): string => localMoment(at).slice(0, 16).replace("T", " ")
