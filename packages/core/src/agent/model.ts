/** The model a ticket runs on, as its page says it — what `models.py` asks of the machine. */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { modelVersionLabel } from "../models.ts"
import { trim } from "../text.ts"
import { claudeDir, installation } from "./paths.ts"

/**
 * The model Claude Code runs on when nothing is passed, "" when nothing says: it then picks by
 * plan, and only a session announces which.
 */
export function claudeDefault(): string {
  const named = trim(process.env["ANTHROPIC_MODEL"] ?? "")
  if (named) return named
  try {
    const { model } = JSON.parse(readFileSync(join(claudeDir(installation()), "settings.json"), "utf8")) as {
      model?: unknown
    }
    return typeof model === "string" ? trim(model) : ""
  } catch {
    return ""
  }
}

export interface TicketModel {
  /** With its version when the identifier names one; "" when nothing can be said yet. */
  label: string
  full: string
  /** Nobody chose it for this ticket. */
  default: boolean
  /** It is what a session ran on, and not what the next one will. */
  ran: boolean
}

/** In order of trust: what the last session announced, what the ticket names, the runner's, the CLI's. */
export function ticketModel(ticket: string, announced = "", configured = ""): TicketModel {
  const full = trim(announced) || trim(ticket) || trim(configured) || claudeDefault()
  return { label: modelVersionLabel(full), full, default: !trim(ticket), ran: trim(announced) !== "" }
}
