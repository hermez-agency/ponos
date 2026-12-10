import { why } from "./api"
import { t } from "./i18n"
import { refusals } from "./refusals"

/* What the Machine page and its two doors share, without noVNC or xterm.js:
 * the page loads each door only when it is opened. */

/* Their words in French, fetched with them: see `machine-french.ts`. */
export const machineWords = () => import("./machine-french").then((module) => module.MACHINE_FRENCH)

/** The WebSocket address of a door, on this console. */
export const doorUrl = (door: "desktop" | "terminal", pass: string, query = "") =>
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/api/machine/${door}?pass=${encodeURIComponent(pass)}${query}`

/* What the doors refuse with, said in the page's language — off the first
 * load's list, since only this page meets them (`refusals.ts`). */
const REFUSED = refusals([
  "say which door: desktop or terminal",
  "the machine opens from this machine or the tailnet only, not from {{address}}",
  "there is no desktop here",
  "the code is wrong, or already used",
  "no such profile",
  "there is no desktop to open it on",
  "Chromium is not installed",
  "a session holds it, for {{ticket}}",
  "{{who}} holds it",
  "Chromium did not start: {{error}}",
  "the page's address is not a web address",
  "only a blocked ticket is unblocked on the machine",
  "this ticket was not stopped by a page in a browser",
  "the block names no browser profile",
  "no browser profile is named {{profile}}",
  "nobody holds a browser profile for this ticket any more",
])

/** A refusal of a door, in the page's language. */
export const refused = (error: unknown): string => {
  const message = why(error)
  const found = REFUSED(message)
  return found ? t(found.key, found.params) : message
}
