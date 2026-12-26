/** An export sent to the page, and one it sends back — the two doors of `transfer.py`. */

import { MAX_ARCHIVE, type TransferDesk } from "@ponos/db"

import { bytesOf, Refusal } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

export const transferDesk = ({ board, configFile, machine, vault, version }: PonosConsole): TransferDesk => ({
  board,
  file: configFile,
  vault,
  environment: machine.environment,
  version: version.version,
})

/** The archive a request carries, whole or not at all. */
export async function archiveOf(request: Request): Promise<Buffer> {
  let sent: Buffer | null
  try {
    sent = await bytesOf(request, MAX_ARCHIVE)
  } catch {
    throw new Refusal(400, "the archive was not sent whole")
  }
  if (!sent) throw new Refusal(413, "the archive is larger than Ponos reads")
  return sent
}

/** What the open pages listen for, said the way their own writes say it. */
export function tellImported({ hub, watch }: PonosConsole): void {
  watch.nudge()
  hub.publish("projects", { saved: "" })
  hub.publish("goals")
  hub.publish("schedules", { read: true })
  hub.publish("settings", { saved: [] })
}
