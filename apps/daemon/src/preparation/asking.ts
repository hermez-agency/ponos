/**
 * The short sessions around a ticket, that read one page and answer one line: its name, its
 * type, its sub-type — `preparation.py`.
 */

import { rmSync } from "node:fs"
import { join } from "node:path"

import { firstLine, shortId } from "@ponos/core"
import { logFile, privateDir, stateDir, type TicketRecord } from "@ponos/db"

import { providerEnvironment } from "../provider.ts"
import { isRefusal } from "../reports/desk.ts"
import { NotStarted, type Outcome } from "../session/outcome.ts"
import { paid } from "../session/paid.ts"
import type { PreparationDesk } from "./desk.ts"

export interface Asking {
  /** What its folder and its log are called by. */
  about: "name" | "kind" | "subtype"
  prompt: string
  model: string
  timeoutMinutes: number
  /** Said before the reason when it could not be asked. */
  failed: string
}

/** What it came to; null, and said, when it could not run. */
export async function askShortly(desk: PreparationDesk, ticket: TicketRecord, asking: Asking): Promise<Outcome | null> {
  const { about, prompt, model, timeoutMinutes, failed } = asking
  const short = shortId(ticket.id)
  const cwd = join(stateDir(), "scratch", `${about}-${short}`)
  try {
    privateDir(cwd)
    return await paid(desk, ticket.id, {
      prompt,
      cwd,
      log: logFile(stateDir(), `${short}-${about}`),
      model,
      // It reads and answers: the mode a conversation runs in is more than it needs.
      permissionMode: desk.config.runner.reply_permission_mode,
      timeoutMinutes,
      environment: providerEnvironment(desk.config),
    })
  } catch (error) {
    if (!(error instanceof NotStarted) && !(error instanceof Error && "code" in error)) throw error
    desk.say(`  ! ${failed}: ${firstLine(error)}`)
    return null
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

/** Write a column that is a comfort: a board that refuses it is a line in the log. Whether it took. */
export function writeColumn(desk: PreparationDesk, what: string, write: () => void): boolean {
  if (desk.dryRun) return false
  try {
    write()
    return true
  } catch (error) {
    if (!isRefusal(error)) throw error
    desk.say(`  ! ${what} could not be written: ${firstLine(error)}`)
    return false
  }
}
