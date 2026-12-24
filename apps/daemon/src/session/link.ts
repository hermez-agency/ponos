/**
 * `ponos://session/<id>`: a link that reopens a session, wherever it ran.
 *
 * When the runner is on a server the transcript is there too, and `host` makes the click open
 * the session over ssh from whichever machine it was made on.
 *
 * **A link is something anybody can write in a page, and a click hands its words to a command
 * line**: `host=-oProxyCommand=…` is an option of ssh, not a machine. So each word is checked
 * against its shape rather than escaped: one that cannot begin with a dash cannot be an option.
 */

import { spawn } from "node:child_process"
import { homedir } from "node:os"

import { isFolder } from "../files.ts"
import { quoted, which } from "../shell.ts"

const SCHEME = "ponos"
const SESSION = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/
const HOST = /^[A-Za-z0-9_.@:[\]][A-Za-z0-9_.@:[\]-]{0,254}$/

/** A link that is not one of ours, or that asks for what a link may not. */
export class LinkRefused extends Error {}
/** What opening it takes is not on this machine. */
export class NotInstalled extends Error {}

function escaped(text: string, safe: string): string {
  return Array.from(text, (one) => {
    if (safe.includes(one)) return one
    return encodeURIComponent(one).replaceAll(/[!'()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`)
  }).join("")
}

export function deepLink(session: string, cwd = "", host = ""): string {
  const query = [cwd && `cwd=${escaped(cwd, "/")}`, host && `host=${escaped(host, "@.:-")}`].filter(Boolean)
  return `${SCHEME}://session/${session}${query.length > 0 ? `?${query.join("&")}` : ""}`
}

export interface Resuming {
  cwd: string
  command: [string, ...string[]]
}

/** The directory and the command a link means: apart from `openLink`, to be checked without a terminal. */
export function resuming(uri: string): Resuming {
  const link = URL.parse(uri)
  if (link?.protocol !== `${SCHEME}:`) throw new LinkRefused(`not a ${SCHEME}:// link: ${uri}`)
  const parts = link.pathname.split("/").filter(Boolean)
  const action = link.host || (parts.shift() ?? "")
  if (action !== "session") {
    throw new LinkRefused(`unknown action “${action}” — expected ${SCHEME}://session/<id>`)
  }
  const session = parts.at(-1) ?? ""
  if (!session) throw new LinkRefused("no session identifier in the link")
  if (!SESSION.test(session)) {
    throw new LinkRefused(
      `“${session}” is not a session identifier — letters, digits and dashes, not starting with a dash`,
    )
  }
  const cwd = link.searchParams.get("cwd") || homedir()
  const host = link.searchParams.get("host") ?? ""
  if (host) {
    if (!HOST.test(host)) {
      throw new LinkRefused(
        `“${host}” is not an ssh destination — user@host, with letters, digits ` +
          "and . _ : @ [ ] - only, and never a leading dash",
      )
    }
    if (!which("ssh")) throw new NotInstalled(`ssh not found — cannot reach ${host}`)
    const remote = `cd ${quoted(cwd)} 2>/dev/null; claude --resume ${quoted(session)}`
    return { cwd: homedir(), command: ["ssh", "-t", "--", host, remote] }
  }
  const binary = which("claude")
  if (!binary) throw new NotInstalled("claude not found in PATH")
  return { cwd: isFolder(cwd) ? cwd : homedir(), command: [binary, "--resume", session] }
}

type Terminal = [string, (cwd: string) => string[], joined?: boolean]

const TERMINALS: readonly Terminal[] = [
  ["gnome-terminal", (cwd) => [`--working-directory=${cwd}`, "--"]],
  ["konsole", (cwd) => ["--workdir", cwd, "-e"]],
  ["xfce4-terminal", (cwd) => [`--working-directory=${cwd}`, "-e"], true],
  ["kitty", (cwd) => ["--directory", cwd]],
  ["alacritty", (cwd) => ["--working-directory", cwd, "-e"]],
  ["foot", (cwd) => ["--working-directory", cwd]],
  ["x-terminal-emulator", () => ["-e"]],
]

/** Open a terminal on that session: the one `PONOS_TERMINAL` names, else the first installed. */
export function openLink(uri: string): void {
  const { cwd, command } = resuming(uri)
  const preferred = process.env["PONOS_TERMINAL"] ?? ""
  const wanted: Terminal[] = preferred ? [[preferred, () => ["-e"]]] : []
  const found = [...wanted, ...TERMINALS].find(([name]) => which(name))
  if (!found) throw new NotInstalled("no terminal emulator found — set PONOS_TERMINAL to the one you use")
  const [name, options, joined] = found
  // Detached: the click must not keep the desktop's handler alive.
  const args = [...options(cwd), ...(joined ? [command.join(" ")] : command)]
  spawn(name, args, { detached: true, stdio: "ignore" }).unref()
}
