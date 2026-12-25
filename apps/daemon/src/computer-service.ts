/** The user's own service of Cua Driver, which the sessions that drive the desktop talk to — `computer.py`. */

import { mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { trim } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import { writeAtomic } from "@ponos/db"

import { split } from "./guards/shell-words.ts"
import { quoted, run, which } from "./shell.ts"

export const COMPUTER_SERVICE = "ponos-cua-driver.service"

const driver = ({ computer }: Pick<Config, "computer">): string[] => {
  const words = split(computer.command) ?? []
  return words.length > 0 ? words : ["cua-driver"]
}

export function unitText(config: Pick<Config, "computer">): string {
  return `[Unit]
Description=Cua Driver — the desktop for Ponos sessions
After=graphical-session.target

[Service]
ExecStart=${[...driver(config), "serve"].map(quoted).join(" ")}
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
`
}

/** Write the unit, enable it and start it; "" when it is done, else why it is not. */
export async function installComputer(config: Pick<Config, "computer">): Promise<string> {
  const [command = ""] = driver(config)
  if (!which("systemctl")) return "systemd is not available here"
  if (!which(command)) return `\`${command}\` is not found`
  const units = join(trim(process.env["XDG_CONFIG_HOME"] ?? "") || join(homedir(), ".config"), "systemd", "user")
  try {
    mkdirSync(units, { recursive: true })
    writeAtomic(join(units, COMPUTER_SERVICE), unitText(config))
  } catch (error) {
    return (error as Error).message
  }
  for (const words of [["daemon-reload"], ["enable", "--now", COMPUTER_SERVICE]]) {
    const { err, ok, out } = await run(["systemctl", "--user", ...words], { timeout: 30 })
    if (!ok) return err || out || `systemctl ${words[0]} failed`
  }
  return ""
}

/** What systemd says of it; `unknown` without systemd. */
export async function computerState(): Promise<string> {
  if (!which("systemctl")) return "unknown"
  const { out } = await run(["systemctl", "--user", "is-active", COMPUTER_SERVICE], { timeout: 10 })
  return out || "inactive"
}
