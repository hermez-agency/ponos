/**
 * Ending a session's whole process group: by the group's id, which is its leader's pid and
 * outlives it — a command the session started is still in it once the CLI has exited, and is
 * the one that has to go.
 */

import { readdirSync, readFileSync } from "node:fs"

import { seconds } from "../shell.ts"
import { processState } from "./handle.ts"

/** How long a group is given to end on SIGTERM before it is killed, in seconds. */
export const GRACE = 5

/** Whether there was anybody of ours to be told. */
function tell(group: number, sign: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(-group, sign)
  } catch {
    return false
  }
}

/** Whether a process of the group still runs: a zombie left by an earlier image does not. */
function hasRunning(group: number): boolean {
  if (!tell(group, 0)) return false
  if (processState(group) !== "Z") return true
  return readdirSync("/proc").some((name) => {
    if (!/^\d+$/.test(name)) return false
    try {
      const [state, , owner] = readFileSync(`/proc/${name}/stat`, "utf8").split(") ").at(-1)?.split(" ") ?? []
      return Number(owner) === group && state !== "Z"
    } catch {
      return false
    }
  })
}

/** Asked first, then made to. Costs nothing when the group is empty. */
export async function endGroup(group: number, grace = GRACE): Promise<void> {
  if (!tell(group, "SIGTERM")) return
  for (const until = Date.now() + grace * 1000; Date.now() < until; await seconds(0.1)) {
    if (!hasRunning(group)) return
  }
  tell(group, "SIGKILL")
}
