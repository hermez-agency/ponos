/**
 * What the machine has left, and whether it can still reach anybody — `resources.py`.
 *
 * A session that dies on exit code 137 says only that it was killed: with eight of them side by
 * side the likeliest killer is the kernel, short of memory, and a ticket blocked on “killed”
 * sends somebody looking for a bug that is not in the ticket. And seven sessions each believing
 * they had twenty cores is how the load reached 74, hence `share`.
 *
 * Everything answers “I do not know” rather than throwing: a guard that can itself stop the
 * runner is worse than no guard.
 */

import { existsSync, readFileSync, statfsSync } from "node:fs"
import { connect } from "node:net"
import { availableParallelism, constants, loadavg } from "node:os"
import { dirname } from "node:path"

import { lines, trim } from "@ponos/core"

import type { Resources } from "./reports/room.ts"
import { run } from "./shell.ts"

/** What a session cannot do without, and the other half of a ticket: either answering is a network. */
const HOSTS = ["api.anthropic.com", "api.github.com"]

/** The sessions that start after one take their part without taking back its own. */
const WORKERS_AT_MOST = 8
/** A worker is a test process with, in a browser suite, a Chrome of its own. */
const WORKER_MB = 1024

/** `MemAvailable`, not `MemFree`: the page cache is given back on demand. Null when unknown. */
export function availableMb(meminfo = "/proc/meminfo"): number | null {
  try {
    const found = /^MemAvailable:\s+(\d+)/m.exec(readFileSync(meminfo, "ascii"))
    return found ? Math.floor(Number(found[1]) / 1024) : null
  } catch {
    return null
  }
}

/** The disk where `folder` is, asked of the nearest directory that exists: the first ticket makes it. */
export function diskMb(folder: string): { free: number; total: number } | null {
  let probe = folder
  while (!existsSync(probe) && dirname(probe) !== probe) probe = dirname(probe)
  try {
    const { bavail, blocks, bsize } = statfsSync(probe)
    const [free, total] = [bavail, blocks].map((count) => Math.floor((count * bsize) / 1_000_000))
    return { free: free ?? 0, total: total ?? 0 }
  } catch {
    return null
  }
}

export const freeDiskMb = (folder: string): number | null => diskMb(folder)?.free ?? null

const under = (minimum: number, free: number | null) => (free !== null && free < minimum ? free : null)

/** A threshold of zero switches its guard off. */
export const RESOURCES: Resources = {
  shortOfMemory: (minimum) => (minimum > 0 ? under(minimum, availableMb()) : null),
  shortOfDisk: (minimum, folder) => (minimum > 0 ? under(minimum, freeDiskMb(folder)) : null),
  overloaded: (perCore) => {
    const [load = 0] = loadavg()
    const cores = availableParallelism()
    return perCore > 0 && load > perCore * cores ? { load, cores } : null
  },
}

/**
 * How many test workers one session may start: `workers`, or its part of the cores — divided
 * among those `running`, this one included, and one more that may start next.
 */
export function share(
  workers: number,
  running: number,
  concurrent: number,
  machine = { cores: availableParallelism(), free: availableMb() },
): number {
  if (workers > 0) return workers
  const mine = Math.max(1, running)
  const sharing = Math.max(mine, Math.min(mine + 1, concurrent))
  const most = Math.min(WORKERS_AT_MOST, machine.free === null ? WORKERS_AT_MOST : Math.floor(machine.free / WORKER_MB))
  return Math.max(1, Math.min(Math.floor(machine.cores / sharing), most))
}

function opens(host: string, timeout: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port: 443 })
    const answer = (open: boolean) => {
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(timeout * 1000, () => answer(false))
    socket.once("connect", () => answer(true))
    socket.once("error", () => answer(false))
  })
}

/** Does a connection to either open at all? No token, no rate limit: only the name and the route. */
export async function reachable(timeout = 3): Promise<boolean> {
  for (const host of HOSTS) if (await opens(host, timeout)) return true
  return false
}

const NETWORK =
  /could not resolve host|name resolution|network is unreachable|connection (?:timed out|refused|reset)|failed to connect|unable to access|no route to host/i

/** Does what a command printed read as the network being away? */
export function isNetworkError(text: string): boolean {
  return NETWORK.test(text)
}

/** The signal that ended a process, "" for none: negative, or 128 and more as a shell says it. */
export function signalName(code: number): string {
  const number = code < 0 ? -code : code > 128 && code < 160 ? code - 128 : 0
  if (!number) return ""
  const name = Object.entries(constants.signals).find(([, value]) => value === number)?.[0]
  return name ? `${name} (signal ${number})` : `signal ${number}`
}

const OOM = /out of memory|oom-kill|oom_reaper|killed process \d+/i

/**
 * The kernel's own line about killing something for want of memory in the last `seconds`, or
 * "". `dmesg` often needs a privilege `journalctl` does not: neither is assumed.
 */
export async function oomKilled(seconds = 900): Promise<string> {
  const since = Date.now() - seconds * 1000
  const from = `@${Math.floor(since / 1000)}`
  const journal = await run(["journalctl", "-k", "--no-pager", "-q", "-o", "short-iso", "--since", from], { timeout: 10 })
  const said = journal.code === 0 ? lines(journal.out).findLast((line) => OOM.test(line)) : undefined
  if (said) return trim(said).slice(0, 300)
  const dmesg = await run(["dmesg", "--time-format", "iso"], { timeout: 10 })
  const line = (dmesg.code === 0 ? lines(dmesg.out) : []).findLast((one) => {
    return OOM.test(one) && Date.parse((one.split(" ", 1)[0] ?? "").replace(",", ".")) >= since
  })
  return line ? trim(line).slice(0, 300) : ""
}
