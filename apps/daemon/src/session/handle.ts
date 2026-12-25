/**
 * A session started detached, as much of it as a later runner needs to follow it.
 *
 * Kept in `ponos.db` while the session runs (`trackSession`), under the names the Python
 * keeps it: a runner started after this one reads the same log to its end rather than killing
 * the session or starting it over.
 */

import { existsSync, readFileSync, readlinkSync } from "node:fs"

export interface Handle {
  session: string
  /** The tether's, which is also the process group the CLI runs in. */
  pid: number
  log: string
  stderr: string
  /** Where the tether writes how the CLI ended. */
  code: string
  cwd: string
  /** Seconds since the epoch. */
  started: number
  timeoutMinutes: number
  /** Its TMPDIR, "" for none. */
  tmp: string
}

export function handleRecord(handle: Handle): Record<string, unknown> {
  const { session, timeoutMinutes, ...rest } = handle
  return { session_id: session, timeout_minutes: timeoutMinutes, ...rest }
}

/** Read back; null for a record that does not say where the session is. */
export function handleOf(record: Readonly<Record<string, unknown>>): Handle | null {
  const text = (key: string) => (typeof record[key] === "string" ? record[key] : "")
  const pid = Number(record["pid"])
  const [session, log, stderr, code, cwd] = ["session_id", "log", "stderr", "code", "cwd"].map(text) as [
    string,
    string,
    string,
    string,
    string,
  ]
  if (!session || !Number.isInteger(pid) || pid <= 1 || !log || !stderr || !code || !cwd) return null
  return {
    session,
    pid,
    log,
    stderr,
    code,
    cwd,
    started: Number(record["started"]) || Date.now() / 1000,
    timeoutMinutes: Number(record["timeout_minutes"]) || 30,
    tmp: text("tmp"),
  }
}

/** The state letter `/proc` gives a process, "" when it is gone or there is no `/proc`. */
export function processState(pid: number): string {
  try {
    const [, after = ""] = /\)\s+(\S)[^)]*$/.exec(readFileSync(`/proc/${pid}/stat`, "utf8")) ?? []
    return after
  } catch {
    return ""
  }
}

function answers(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

/**
 * Whether the tether is still there, and is this session's: a pid reused by an unrelated
 * process is no session going, and one that ended under a runner that replaced itself is a
 * zombie nobody reaps, which `kill` calls alive.
 *
 * One just started has a program before it has arguments: `spawn` returns in between, one time
 * in some thousands. Taken for gone, it would be killed at birth, or its answer never read.
 */
export function isAlive({ pid, session }: Pick<Handle, "pid" | "session">): boolean {
  try {
    const line = readFileSync(`/proc/${pid}/cmdline`, "utf8")
    // Neither a zombie nor a kernel thread has a program to name.
    if (/^\0*$/.test(line)) return readlinkSync(`/proc/${pid}/exe`) !== ""
    const args = line.split("\0")
    return args.includes(session) && processState(pid) !== "Z"
  } catch {
    return !existsSync("/proc/self") && answers(pid)
  }
}

/** Whether the CLI has ended: its code written, or nobody left to write it. */
export function hasEnded(handle: Handle): boolean {
  return existsSync(handle.code) || !isAlive(handle)
}
