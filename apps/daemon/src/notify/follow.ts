/**
 * A notification that leads somewhere, posted over D-Bus and followed until it is clicked —
 * the child half of `notify.py`.
 *
 * `notify-send` posts and forgets: it never hands back the identifier the desktop answers a
 * click with. So this process watches the bus, posts, waits, and opens the page. Anything that
 * goes wrong on the way falls back to the plain notification: told late, not told never.
 *
 * **The opening borrows the display of the session.** A daemon started at boot, before the
 * desktop, has no display and keeps that environment across its restarts: enough to hand an
 * address to a browser already open, not to open one. The user manager has been given it since.
 *
 * **One ticket, one notification**: the identifier of its last one is remembered and the next
 * is posted over it, and the process that followed the old one is let go, so that a click is
 * never answered twice.
 */

import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"
import type { Readable } from "node:stream"

import { privateDir, stateDir, writePrivate } from "@ponos/db"

import { log } from "../log.ts"
import { run } from "../shell.ts"
import { APP, iconOf, type Line, plain, SYNCHRONOUS } from "./plain.ts"

export interface Followed extends Line {
  /** What the click on the notification itself does, in the runner's language. */
  action: string
  /** More places to go than the ticket. */
  buttons: { label: string; url: string }[]
}

const BUS = "org.freedesktop.Notifications"
const OBJECT = "/org/freedesktop/Notifications"
/**
 * In seconds. A desktop that keeps notifications in a tray says one was closed when you clear
 * it, days later: a click nobody made within the hour is the better bargain.
 */
const LIFETIME = 3600
/** How long `xdg-open` is given to say how it went: some desktops run the browser inside it. */
const OPENING = 30
const REMEMBERED = 50
const GRAPHICAL = ["DISPLAY", "WAYLAND_DISPLAY", "XDG_CURRENT_DESKTOP", "XDG_SESSION_TYPE"]

/** Whether it could be started at all. */
const started = (child: ChildProcess): Promise<boolean> =>
  once(child, "spawn").then(
    () => true,
    () => false,
  )

export async function follow(shown: Followed, { lifetime = LIFETIME, opening = OPENING } = {}): Promise<void> {
  const { buttons, link } = shown
  const say = (message: string) => log.quiet(`notify: ${link}: ${message}`)
  // Before it is posted: a signal missed is a click lost.
  const watcher = spawn("dbus-monitor", ["--session", `type='signal',interface='${BUS}'`], {
    stdio: ["ignore", "pipe", "ignore"],
  })
  const isWatching = await started(watcher)
  const previous = rememberedFor(link)
  const id = isWatching ? await post(shown, previous.id, say) : ""
  if (!id) {
    watcher.kill()
    const why = isWatching ? "the notification was not posted" : "dbus-monitor could not start"
    return say(`${why}, fell back on notify-send (${(await plain(shown)) || "sent"})`)
  }
  say(`posted as ${id}, followed`)
  rememberFor(link, id, previous.pid)
  let expired = false
  const deadline = setTimeout(() => {
    expired = true
    watcher.kill()
  }, lifetime * 1000)
  const { action, token } = await clicked(watcher.stdout, id)
  clearTimeout(deadline)
  watcher.kill()
  if (!action) return say(expired ? `no click within ${lifetime} s, no longer followed` : "closed without a click")
  // A button is known by its place, which is all the desktop hands back.
  const places = new Map([["default", link], ...buttons.map(({ url }, index) => [`open-${index}`, url] as const)])
  const target = places.get(action)
  if (!target) return say(`'${action}' clicked, nowhere to go`)
  say(`'${action}' clicked, xdg-open ${target}${token && " with an activation token"}`)
  await open(target, token, { say, opening })
}

type Say = (message: string) => void

async function open(target: string, token: string, { opening, say }: { say: Say; opening: number }): Promise<void> {
  const environment = await graphical(say)
  // Without the token of the click, Wayland opens the page behind every other window.
  const activation = token && { XDG_ACTIVATION_TOKEN: token, DESKTOP_STARTUP_ID: token }
  const opened = spawn("xdg-open", [target], {
    env: { ...process.env, ...environment, ...activation },
    detached: true,
    stdio: "ignore",
  })
  const ended = once(opened, "exit").then(
    ([code]: unknown[]) => `xdg-open returned ${String(code)}`,
    (error: unknown) => `xdg-open could not be run: ${String(error)}`,
  )
  let late: NodeJS.Timeout | undefined
  const waited = new Promise<string>((over) => {
    late = setTimeout(() => over(`xdg-open still running after ${opening} s`), opening * 1000)
  })
  say(await Promise.race([ended, waited]))
  clearTimeout(late)
  opened.unref()
}

/** The display variables this process lacks and the user manager holds. */
async function graphical(say: Say): Promise<Record<string, string>> {
  const missing = GRAPHICAL.filter((name) => !process.env[name])
  if (missing.length === 0) return {}
  const { ok, out } = await run(["systemctl", "--user", "show-environment"], { timeout: 5 })
  const held = ok ? out.split("\n").map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)] as const) : []
  const taken = held.filter(([name, value]) => missing.includes(name) && value)
  if (taken.length > 0) say(`${taken.map(([name]) => name).join(", ")} taken from systemd`)
  return Object.fromEntries(taken)
}

/** The string literal `gdbus` expects: read as GVariant, a body of “42” would be a number, and refused. */
const literal = (text: string): string =>
  `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n").replaceAll("\t", "\\t")}"`

/** Show it over the one before; the identifier the desktop gave it, "" when it refused. */
async function post({ action, body, buttons, link, title, urgent, warning }: Followed, replaces: string, say: Say): Promise<string> {
  const actions = [["default", action], ...buttons.map(({ label }, index) => [`open-${index}`, label])]
  const hints = `{'urgency': <byte ${urgent ? 2 : 1}>, '${SYNCHRONOUS}': <${literal(link)}>}`
  const call = ["gdbus", "call", "--session", "--dest", BUS, "--object-path", OBJECT, "--method", `${BUS}.Notify`]
  // `--`: the expiry is -1, as long as the desktop likes, and would be read as an option.
  const given = ["--", literal(APP), replaces, literal(iconOf(warning)), literal(title), literal(body)]
  const { code, err, out } = await run(
    [...call, ...given, `[${actions.flat().map(literal).join(", ")}]`, hints, "-1"],
    { timeout: 10 },
  )
  const id = /uint32 (\d+)/.exec(out)?.[1] ?? ""
  if (!id) say(`gdbus refused the notification (exit ${code}): ${err || out || "nothing said"}`)
  return id
}

/**
 * Which action of that notification was clicked, "" when it was dismissed, and the token that
 * came just before. `dbus-monitor` writes a signal over several lines: its name first, then its
 * arguments. Identifiers are the desktop's and never shared: one that matches is ours.
 */
async function clicked(said: Readable, id: string): Promise<{ action: string; token: string }> {
  let signal = ""
  let awaited = ""
  let token = ""
  for await (const line of createInterface({ input: said })) {
    if (awaited) {
      const text = /string "(.*)"/.exec(line)?.[1]
      if (awaited === "ActionInvoked") return { action: text ?? "default", token }
      token = text ?? token
      awaited = ""
    } else if (line.includes("member=")) signal = line.slice(line.lastIndexOf("member=") + 7).trim()
    else if (line.trim() === `uint32 ${id}`) {
      if (signal === "NotificationClosed") return { action: "", token: "" }
      if (signal === "ActionInvoked" || signal === "ActivationToken") awaited = signal
    }
  }
  return awaited === "ActionInvoked" ? { action: "default", token } : { action: "", token: "" }
}

// -- which notification is a ticket's -------------------------------------------------

type Known = Record<string, unknown>
const memory = (): string => join(privateDir(stateDir()), "notifications.json")

function known(): Known {
  try {
    const read: unknown = JSON.parse(readFileSync(memory(), "utf8"))
    return typeof read === "object" && read !== null && !Array.isArray(read) ? { ...read } : {}
  } catch {
    return {}
  }
}

function rememberedFor(link: string): { id: string; pid: number } {
  const entry = known()[link]
  const { id, pid } = (typeof entry === "object" && entry !== null ? entry : {}) as Known
  return { id: typeof id === "string" && /^\d+$/.test(id) ? id : "0", pid: Number(pid) || 0 }
}

/** Keep this one as the ticket's, and let go of the process that followed the last. */
function rememberFor(link: string, id: string, stale: number): void {
  try {
    // Only when it really is one of ours: the pid it left may be a day old, and somebody else's.
    if (stale > 0 && stale !== process.pid && isFollower(stale)) process.kill(stale, "SIGTERM")
  } catch {
    // Gone meanwhile.
  }
  const { [link]: _, ...others } = known()
  try {
    const kept = Object.entries(others).slice(-REMEMBERED)
    writePrivate(memory(), JSON.stringify({ ...Object.fromEntries(kept), [link]: { id, pid: String(process.pid) } }))
  } catch {
    // The next notification will stand beside this one: not a reason to lose the click.
  }
}

const isFollower = (pid: number): boolean =>
  /\/notify\/main\.[jt]s\0|ponos\.notify/.test(readFileSync(`/proc/${pid}/cmdline`, "utf8"))
