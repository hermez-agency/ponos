/**
 * One line on this machine's screen, for work that happens while you look elsewhere —
 * `notify.py`.
 *
 * One that names a ticket is worth clicking, and `notify-send` cannot follow a click: it is
 * posted over D-Bus by a detached process (`notify/follow.ts`), since a run must not wait for
 * somebody to look at their screen. Everything else is `notify-send`.
 *
 * It fails quietly — a machine with no desktop is no reason for a ticket to fail — but not
 * mutely: which way each went, and why it fell back, is in `ponos.log` alone.
 */

import { spawn } from "node:child_process"
import { once } from "node:events"

import { firstLine } from "@ponos/core"

import { entryArguments } from "./entry.ts"
import { log } from "./log.ts"
import type { Followed } from "./notify/follow.ts"
import { plain } from "./notify/plain.ts"
import { which } from "./shell.ts"

/** Whether it reached the screen, as far as can be known here. */
export async function notify(shown: Followed): Promise<boolean> {
  const { link, title } = shown
  const fallen = link ? await handOver(shown) : "no link to follow"
  if (!fallen) {
    log.quiet(`notify: '${title}' sent by dbus+follow (${link})`)
    return true
  }
  const failed = await plain(shown)
  log.quiet(`notify: '${title}' sent by ${failed ? `nothing (${fallen}; ${failed})` : `notify-send (${fallen})`}`)
  return !failed
}

/** Give it to a process that outlives this one; "" when it was, else why not. */
async function handOver(shown: Followed): Promise<string> {
  const missing = ["gdbus", "dbus-monitor", "xdg-open"].filter((tool) => !which(tool))
  if (missing.length > 0) return `${missing.join(", ")} missing`
  try {
    const child = spawn(process.execPath, entryArguments("notify/main", JSON.stringify(shown)), {
      env: { ...process.env, NODE_OPTIONS: undefined },
      detached: true,
      stdio: "ignore",
    })
    await once(child, "spawn")
    child.unref()
    return ""
  } catch (error) {
    return `the child could not be started: ${firstLine(error)}`
  }
}
