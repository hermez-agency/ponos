/**
 * What an installation has outside its own directory, the launcher and the units — the part of
 * `update.py` that writes them.
 *
 * Each is written only when it is this installation's. An update tried on a throwaway copy
 * once found the machine's launcher first and pointed it at the copy: where a launcher or a
 * unit is found says nothing about whose it is; what it runs does.
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { basename, delimiter, dirname, join } from "node:path"

import { which } from "@ponos/core/agent"
import { writeAtomic } from "@ponos/db"

export const UNITS = ["ponos.service", "ponos-web.service", "ponos-tailscale.service"] as const

function read(path: string): string {
  try {
    return readFileSync(path, "utf8")
  } catch {
    return ""
  }
}

/** The installation a launcher runs, "" when it is not one of ours to read. */
const runs = (binary: string): string => /^APP_DIR="\$\(cd -P "(.+)" && pwd\)"$/m.exec(read(binary))?.[1] ?? ""

/** By the link and not by what it leads to, which an update moves; its folder may be reached through one. */
function named(app: string): string {
  try {
    return join(realpathSync(dirname(app)), basename(app))
  } catch {
    return app
  }
}

function isOf(binary: string, app: string): boolean {
  const its = runs(binary)
  return its !== "" && named(its) === named(app)
}

const ownPlace = (): string => join(homedir(), ".local", "bin", "ponos")

/** Every `ponos` there is: those of the `PATH`, in its order, then `install.sh`'s place. */
function launchers(): string[] {
  const folders = (process.env["PATH"] ?? "").split(delimiter).filter(Boolean)
  return [...folders.map((folder) => join(folder, "ponos")), ownPlace()].filter((path) => existsSync(path))
}

/** This installation's `ponos`: its place when there is none at all, "" when every one is another's. */
export function launcher(app: string): string {
  const found = launchers()
  return found.length === 0 ? ownPlace() : (found.find((binary) => isOf(binary, app)) ?? "")
}

export function unitsDir(): string {
  return join(process.env["XDG_CONFIG_HOME"] || join(homedir(), ".config"), "systemd", "user")
}

/**
 * The first unit that starts something else, and what. One whose launcher is gone starts
 * nothing, and is nobody's: it is written again.
 */
function foreignUnit(app: string): [unit: string, binary: string] | null {
  for (const name of UNITS) {
    const unit = join(unitsDir(), name)
    const binary = /^ExecStart=(\S+)/m.exec(read(unit))?.[1] ?? ""
    if (binary && existsSync(binary) && !isOf(binary, app)) return [unit, binary]
  }
  return null
}

function whose(binary: string): string {
  const its = runs(binary)
  return its ? `runs ${its}` : "is not a launcher install.sh wrote"
}

/** What is not written because it is not this installation's, one line each. */
export function leftAlone(app: string): string[] {
  const said: string[] = []
  if (!launcher(app)) {
    const [binary = ""] = launchers()
    said.push(`${binary} ${whose(binary)}, not ${app}: launcher and units left as they are`)
  }
  const foreign = which("systemctl") ? foreignUnit(app) : null
  if (foreign) {
    const [unit, binary] = foreign
    said.push(`${unit} starts ${binary}, which ${whose(binary)}, not ${app}: units left as they are`)
  }
  return said
}

/** Whether the units there are this installation's to write and to restart. */
export const ownsUnits = (app: string): boolean => launcher(app) !== "" && !foreignUnit(app)

/** Renamed over the old one: a service may start it at any moment. */
export function writeLauncher(app: string): void {
  const binary = launcher(app)
  if (!binary) return
  mkdirSync(dirname(binary), { recursive: true })
  writeAtomic(binary, readFileSync(join(app, "bin", "ponos.in"), "utf8").replaceAll("@APP_DIR@", () => app), 0o755)
}

/**
 * All the units or none; whether they were written. Written whether or not they are enabled:
 * an update never turns on what somebody turned off, and never leaves it on an older command.
 */
export function writeUnits(app: string): boolean {
  if (!ownsUnits(app)) return false
  mkdirSync(unitsDir(), { recursive: true })
  for (const name of UNITS) {
    const text = readFileSync(join(app, "systemd", `${name}.in`), "utf8")
    const written = text.replaceAll("@BIN@", () => launcher(app)).replaceAll("@PATH@", () => process.env["PATH"] ?? "")
    writeFileSync(join(unitsDir(), name), written)
  }
  return true
}
