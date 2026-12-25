/**
 * The pages of a project photographed from the project running — `preview.py`.
 *
 * Judging an interface ticket means starting the project and looking at it, which a phone
 * cannot do. The installed Chrome is enough for one page at a time: without it nothing is
 * taken, and the ticket goes to review as before.
 *
 * **Nothing is left after it.** The server leads a process group and the whole group is
 * killed, whether the captures worked or not: `npm run dev` leaves grandchildren.
 *
 * **An address that already answers is never photographed**: what replies there before the
 * launch, somebody's own dev server, is not the branch.
 */

import { type ChildProcess, spawn } from "node:child_process"
import { closeSync, mkdtempSync, rmSync, statSync, writeSync } from "node:fs"
import { connect } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { PreviewSetting } from "@ponos/core"
import { openPrivate, privateDir, type Side, tighten } from "@ponos/db"

import { seconds, which } from "./shell.ts"

const CHROMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"]

/** In seconds: how long the server has to answer, a page to draw itself, a group to leave. */
const READY = 90
const PAGE = 45
const LEAVING = 5

export interface Shooting {
  workdir: string
  folder: string
  side: Side
  log: string
  secrets?: Readonly<Record<string, string>>
}

/** What a pass brought back, and what kept it from going to the end: "" when all went well. */
export interface Taken {
  files: string[]
  skipped: string
}

const nothing = (skipped: string): Taken => ({ files: [], skipped })

/** Start the project in `workdir`, photograph each page as `<side>-<n>.png`, kill everything. */
export async function shoot({ command, pages, url }: PreviewSetting, { folder, log, secrets, side, workdir }: Shooting): Promise<Taken> {
  const chrome = CHROMES.map((name) => which(name)).find(Boolean)
  if (!chrome) return nothing("no Chrome found")
  if (await answers(url)) return nothing(`${url} already answers before the project is started`)
  privateDir(folder)
  const output = openPrivate(log, "w")
  try {
    writeSync(output, `$ ${command}\n`)
    const server = spawn("sh", ["-c", command], {
      cwd: workdir,
      env: { ...process.env, ...secrets, CI: "true", BROWSER: "none" },
      stdio: ["ignore", output, output],
      detached: true,
    })
    const failed = new Promise<string>((said) => server.once("error", (error) => said(error.message)))
    if (server.pid === undefined) return nothing(await failed)
    try {
      const refused = await ready(server, command, url)
      if (refused) return nothing(refused)
      const files: string[] = []
      for (const [number, page] of pages.entries()) {
        const target = join(folder, `${side}-${number}.png`)
        if (await photographed(chrome, `${url}/${page.replace(/^\/+/, "")}`, target)) files.push(target)
      }
      return files.length > 0 ? { files, skipped: "" } : nothing("Chrome took no capture")
    } finally {
      await ended(server.pid)
    }
  } finally {
    closeSync(output)
  }
}

async function ready(server: ChildProcess, command: string, url: string): Promise<string> {
  const deadline = performance.now() + READY * 1000
  while (!(await answers(url))) {
    const { exitCode, signalCode } = server
    if (exitCode !== null || signalCode !== null) return `\`${command}\` stopped with exit ${exitCode ?? signalCode}`
    if (performance.now() > deadline) return `${url} did not answer within ${READY}s`
    await seconds(0.5)
  }
  return ""
}

/** Whether something listens there. */
export function answers(url: string): Promise<boolean> {
  const { hostname, port, protocol } = new URL(url)
  const where = { host: hostname.replace(/^\[|\]$/g, ""), port: Number(port) || (protocol === "https:" ? 443 : 80) }
  return new Promise((said) => {
    const socket = connect({ ...where, timeout: 1000 })
    const settle = (found: boolean) => {
      socket.destroy()
      said(found)
    }
    socket.once("connect", () => settle(true))
    socket.once("timeout", () => settle(false))
    socket.once("error", () => settle(false))
  })
}

/** Written by Chrome, on a profile of its own that goes with it. */
async function photographed(chrome: string, url: string, target: string): Promise<boolean> {
  const profile = mkdtempSync(join(tmpdir(), "ponos-chrome-"))
  const args = [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    `--user-data-dir=${profile}`,
    "--window-size=1280,800",
    "--virtual-time-budget=8000",
    `--screenshot=${target}`,
    url,
  ]
  try {
    const browser = spawn(chrome, args, { stdio: "ignore", detached: true })
    await new Promise<void>((over) => {
      const late = setTimeout(over, PAGE * 1000)
      const settle = () => {
        clearTimeout(late)
        over()
      }
      browser.once("exit", settle)
      browser.once("error", settle)
    })
    if (browser.pid !== undefined) await ended(browser.pid, ["SIGKILL"])
    tighten(target) // written by Chrome, with the umask
    return (statSync(target, { throwIfNoEntry: false })?.size ?? 0) > 0
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

/**
 * The whole group gone, politely then by force. The group and not its leader: the shell can be
 * gone while the server it started ignores SIGTERM and keeps the port.
 */
async function ended(leader: number, signals: NodeJS.Signals[] = ["SIGTERM", "SIGKILL"]): Promise<void> {
  for (const signal of signals) {
    if (!told(leader, signal)) return
    const deadline = performance.now() + LEAVING * 1000
    while (performance.now() < deadline) {
      if (!told(leader, 0)) return
      await seconds(0.1)
    }
  }
}

/** Whether there was still somebody in the group to hear it. */
function told(leader: number, signal: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(-leader, signal)
  } catch {
    return false
  }
}
