import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"

import { onTestFinished } from "vitest"

import {
  type Database,
  type Keyring,
  type KeySlot,
  Ledger,
  type LedgerOptions,
  openDatabase,
  Vault,
} from "../src/index.ts"

const ROOT = resolve(import.meta.dirname, "../../..")

/** When what a case was given goes: with the case, or with the whole file for `afterAll`. */
type AtTheEnd = (over: () => void) => void

/** A folder of the case's own, gone with it. */
export function folder(atTheEnd: AtTheEnd = onTestFinished): string {
  const path = mkdtempSync(join(tmpdir(), "ponos-db-"))
  atTheEnd(() => rmSync(path, { recursive: true, force: true }))
  return path
}

/** A home of the case's own: its state and its configuration, no keyring in reach. */
export interface Home {
  state: string
  config: string
  environment: Record<string, string>
}

export function home(atTheEnd?: AtTheEnd): Home {
  const root = folder(atTheEnd)
  const [state, config, bin] = [join(root, "state", "ponos"), join(root, "config", "ponos"), join(root, "bin")]
  for (const path of [state, config, bin]) mkdirSync(path, { recursive: true })
  // Never the machine's own PATH: `secret-tool` on it answers for the installed Ponos.
  for (const tool of ["git", "flock"]) {
    const found = (process.env["PATH"] ?? "").split(delimiter).find((one) => existsSync(join(one, tool)))
    if (found) symlinkSync(join(found, tool), join(bin, tool))
  }
  const environment = {
    HOME: root,
    PATH: bin,
    XDG_STATE_HOME: join(root, "state"),
    XDG_CONFIG_HOME: join(root, "config"),
    PYTHONDONTWRITEBYTECODE: "1",
    // Where the CI's Python finds its own library.
    ...(process.env["LD_LIBRARY_PATH"] && { LD_LIBRARY_PATH: process.env["LD_LIBRARY_PATH"] }),
  }
  return { state, config, environment }
}

export function board(state = folder()): Database {
  const opened = openDatabase(join(state, "ponos.db"))
  onTestFinished(() => opened.close())
  return opened
}

export function ledger(on: Database, options: Partial<LedgerOptions> = {}): Ledger {
  return new Ledger(on, { mask: (text) => text, ...options })
}

/** A keyring of the case's own; `refuses` is one that cannot be written. */
export function fakeKeyring({ usable = true, refuses = false } = {}): Keyring & { held: Map<KeySlot, string> } {
  const held = new Map<KeySlot, string>()
  return {
    held,
    usable: () => usable,
    read: (slot) => held.get(slot) ?? null,
    write: (slot, text) => {
      if (!refuses) held.set(slot, text)
      return !refuses
    },
    clear: (slot) => {
      held.delete(slot)
    },
  }
}

export function vault({ state, config, environment }: Home, keyring: Keyring = fakeKeyring({ usable: false })): Vault {
  return new Vault({ state, config, environment, keyring })
}

const VENV = join(ROOT, ".venv", "bin", "python")
const PYTHON = process.env["PONOS_PYTHON"] ?? (existsSync(VENV) ? VENV : "python3")
export const PYTHON_PATH = PYTHON.includes("/")
  ? PYTHON
  : execFileSync("sh", ["-c", 'command -v "$0"', PYTHON], { encoding: "utf8" }).trim()
const SCRIPT = join(import.meta.dirname, "python_side.py")

/** Ask the Python, on that home's board. */
export function python(at: Home, command: string, ...args: string[]): unknown {
  const said = execFileSync(PYTHON_PATH, [SCRIPT, command, ...args], { env: at.environment, encoding: "utf8" })
  return JSON.parse(said)
}

/** The Python holding something, until it is let go. */
export async function pythonHolding(at: Home, command: string): Promise<{ pid: number; letGo: () => Promise<void> }> {
  const child: ChildProcessWithoutNullStreams = spawn(PYTHON_PATH, [SCRIPT, command], { env: at.environment })
  onTestFinished(() => {
    child.kill()
  })
  const ended = new Promise<void>((done) => {
    child.once("exit", () => done())
  })
  await new Promise<void>((held, failed) => {
    let complaint = ""
    child.stderr.on("data", (text) => {
      complaint += String(text)
    })
    child.stdout.once("data", () => held())
    child.once("exit", () => failed(new Error(complaint)))
  })
  return {
    pid: child.pid ?? 0,
    letGo: () => {
      child.stdin.end("\n")
      return ended
    },
  }
}
