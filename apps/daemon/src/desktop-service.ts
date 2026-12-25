/** The `systemd --user` unit that keeps `cua-driver serve` running — the service of `computer.py`. */

import { mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

import type { Config } from "@ponos/core/agent"
import { writeAtomic } from "@ponos/db"

import { commandWords } from "./desktop.ts"
import { quoted, run, which } from "./shell.ts"

type Computer = Config["computer"]

export const SERVICE = "ponos-cua-driver.service"

const systemctl = (...args: string[]) => run(["systemctl", "--user", ...args], { timeout: 30 })

export function unitText(computer: Computer): string {
  return `[Unit]
Description=Cua Driver — the desktop for Ponos sessions
After=graphical-session.target

[Service]
ExecStart=${[...commandWords(computer), "serve"].map(quoted).join(" ")}
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
`
}

function unitPath(): string {
  return join(process.env["XDG_CONFIG_HOME"]?.trim() || join(homedir(), ".config"), "systemd", "user", SERVICE)
}

/** Write the unit, enable it and start it: "" when it is done, else why it is not. */
export async function installDesktop(computer: Computer): Promise<string> {
  const [command] = commandWords(computer)
  if (!which("systemctl")) return "systemd is not available here"
  if (!which(command)) return `\`${command}\` is not found`
  try {
    const path = unitPath()
    mkdirSync(dirname(path), { recursive: true })
    writeAtomic(path, unitText(computer))
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  for (const args of [["daemon-reload"], ["enable", "--now", SERVICE]]) {
    const { err, ok, out } = await systemctl(...args)
    if (!ok) return err || out || `systemctl ${args[0]} failed`
  }
  return ""
}

/** What systemd says of it: `unknown` without one. */
export async function desktopService(): Promise<string> {
  if (!which("systemctl")) return "unknown"
  return (await systemctl("is-active", SERVICE)).out || "inactive"
}
