/**
 * “Start this ticket now”, asked of the process that holds the places — `launches.py`.
 *
 * Two files of the state directory: the request, and the answer beside it. The console's “Run
 * now” and `ponos run --ticket` write the first and wait for the second, whichever of the two
 * runners is serving the board.
 */

import { randomUUID } from "node:crypto"
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"

import { privateDir, stateDir, writeAtomic } from "@ponos/db"

import { seconds } from "./shell.ts"

/** An older one was left by a caller that gave up: nobody waits for that ticket any more. */
const STALE_SECONDS = 120

export interface Launch {
  id: string
  ticket: string
  /** Past the limits, once. */
  force: boolean
}

export type Answered = "started" | "full" | "refused"

const folder = () => join(stateDir(), "launches")

function held(path: string): Record<string, unknown> | null {
  try {
    const found: unknown = JSON.parse(readFileSync(path, "utf8"))
    return typeof found === "object" && found !== null ? { ...found } : null
  } catch {
    return null
  }
}

/** Write the request; its identifier, for `launchAnswer`. */
export function askLaunch(ticket: string, { force = false } = {}): string {
  const id = randomUUID().replaceAll("-", "")
  writeAtomic(join(privateDir(folder()), `${id}.ask`), JSON.stringify({ ticket, force, at: Date.now() / 1000 }))
  return id
}

/** The requests not answered yet, oldest first; those nobody waits for are dropped on the way. */
export function pendingLaunches(): Launch[] {
  let names: string[]
  try {
    names = readdirSync(folder()).filter((name) => name.endsWith(".ask"))
  } catch {
    return []
  }
  const found = names.flatMap((name) => {
    const path = join(folder(), name)
    const asked = held(path)
    const at = statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0
    if (!asked || Date.now() / 1000 - Number(asked["at"] ?? 0) > STALE_SECONDS) {
      rmSync(path, { force: true })
      return []
    }
    return [{ at, id: name.slice(0, -".ask".length), ticket: String(asked["ticket"] ?? ""), force: asked["force"] === true }]
  })
  return found.toSorted((one, other) => one.at - other.at).map(({ force, id, ticket }) => ({ force, id, ticket }))
}

export function answerLaunch(id: string, status: Answered, message = ""): void {
  rmSync(join(folder(), `${id}.ask`), { force: true })
  writeAtomic(join(privateDir(folder()), `${id}.answer`), JSON.stringify({ status, message }))
}

/** The answer within that many seconds; null, the request withdrawn, when there is none. */
export async function launchAnswer(id: string, within: number): Promise<{ status: string; message: string } | null> {
  const path = join(folder(), `${id}.answer`)
  for (const end = Date.now() + within * 1000; Date.now() < end; await seconds(0.1)) {
    const said = held(path)
    if (!said) continue
    rmSync(path, { force: true })
    return { status: String(said["status"] ?? ""), message: String(said["message"] ?? "") }
  }
  rmSync(join(folder(), `${id}.ask`), { force: true })
  return null
}
