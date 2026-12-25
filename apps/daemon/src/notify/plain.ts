/** A line on the screen by `notify-send`, and the words both ways of showing one share. */

import { existsSync } from "node:fs"
import { join, resolve } from "node:path"

import { release } from "@ponos/core/agent"

import { run, which } from "../shell.ts"

export const APP = "Ponos"
/** What GNOME and Ubuntu read as “replace the one with this tag”. */
export const SYNCHRONOUS = "x-canonical-private-synchronous"
/** Ponos's mark on a transparent background: the console's icons are opaque squares. */
const ICON = join(release()?.root ?? resolve(import.meta.dirname, "../../../../src/ponos"), "icons", "ponos-256.png")

export interface Line {
  title: string
  body: string
  /** It stays until it is dealt with: something waits for you. */
  urgent: boolean
  /** It went wrong, which its icon says. */
  warning: boolean
  /** The page of the ticket, which also says which notification this one takes the place of. */
  link: string
}

export function iconOf(warning: boolean): string {
  if (warning) return "dialog-warning"
  return existsSync(ICON) ? ICON : "dialog-information"
}

/** `notify-send`, and why it could not: "" when it was sent. */
export async function plain({ body, link, title, urgent, warning }: Line): Promise<string> {
  const binary = which("notify-send")
  if (!binary) return "notify-send is missing"
  const urgency = urgent ? "critical" : "normal"
  const hint = link ? ["--hint", `string:${SYNCHRONOUS}:${link}`] : []
  const { err, ok } = await run([binary, "--app-name", APP, "--urgency", urgency, "--icon", iconOf(warning), ...hint, "--", title, body], {
    timeout: 10,
  })
  return ok ? "" : `notify-send failed: ${err}`
}
