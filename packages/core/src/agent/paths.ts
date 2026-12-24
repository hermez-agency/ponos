/**
 * Where an installation keeps its files — the paths of `config.py`.
 *
 * Each takes the environment and the home it reads, so that a test, or a throwaway
 * copy, is a pair of arguments rather than a process to disguise. What is *written*
 * under the state directory goes through `stateDir` of `@ponos/db`, and only through
 * it: that one refuses the installed Ponos's own until the switch.
 */

import { homedir } from "node:os"

import { trim } from "../text.ts"

export type Environment = Readonly<Record<string, string | undefined>>

/** The machine as a reading of the configuration sees it. */
export interface Installation {
  environment: Environment
  home: string
}

/** This process's own, `HOME` first as a shell reads it. */
export function installation(environment: Environment = process.env): Installation {
  return { environment, home: environment["HOME"] || homedir() }
}

/** A variable without the spaces around it, "" when it is not set. */
export function variable({ environment }: Installation, name: string): string {
  return trim(environment[name] ?? "")
}

/**
 * A path as `pathlib` spells it: no doubled slash, no `.`, no ending slash — and `..`
 * kept, since a link may stand before it. A folder read from the file is compared
 * with one Python wrote down.
 */
export function spelled(path: string): string {
  const parts = path.split("/").filter((part) => part !== "" && part !== ".")
  return path.startsWith("/") ? `/${parts.join("/")}` : parts.join("/") || "."
}

/** `~` and `~/…` under the home; anything else as it is. */
export function expanded(path: string, home: string): string {
  return spelled(path === "~" || path.startsWith("~/") ? home + path.slice(1) : path)
}

/** Set by the image: no systemd there, no desktop, and a new version is a new image. */
export function inContainer(machine: Installation): boolean {
  return ["1", "true", "yes"].includes(variable(machine, "PONOS_CONTAINER").toLowerCase())
}

function under(machine: Installation, name: string, otherwise: string): string {
  return spelled(`${machine.environment[name] || `${machine.home}/${otherwise}`}/ponos`)
}

export function configDir(machine: Installation): string {
  return under(machine, "XDG_CONFIG_HOME", ".config")
}

export function cacheDir(machine: Installation): string {
  return under(machine, "XDG_CACHE_HOME", ".cache")
}

/** `PONOS_CONFIG`, or `config.toml` where the installation keeps it. */
export function configPath(machine: Installation): string {
  const override = machine.environment["PONOS_CONFIG"]
  return override ? spelled(override) : `${configDir(machine)}/config.toml`
}

/** Claude Code's own directory: `CLAUDE_CONFIG_DIR` moves it as a whole, sessions included. */
export function claudeDir(machine: Installation): string {
  return expanded(variable(machine, "CLAUDE_CONFIG_DIR") || "~/.claude", machine.home)
}

/** Where a browser profile with no `folder` of its own is kept: `PONOS_PROFILES`, or the state's. */
export function profilesRoot(machine: Installation): string {
  const given = variable(machine, "PONOS_PROFILES")
  if (given) return expanded(given, machine.home)
  return `${under(machine, "XDG_STATE_HOME", ".local/state")}/profiles`
}
