/**
 * The goal a ticket serves — `goals.py`.
 *
 * A project says *where* the work happens, an agent *who* does it, and neither says **what
 * for**. The goal is a page: its body is its brief, its row the two things a session cannot
 * guess, the criterion that says it is met and the date it is due by. It is the intent of the
 * task, never its rules, and optional all the way down.
 */

import { type Goal, said, trim } from "@ponos/core"
import { type Ledger, type Page, read } from "@ponos/db"

import { isRefusal } from "./reports/desk.ts"

const NO_GOAL: Goal = { name: "", brief: "", criterion: "", due: "" }

/** Each column by the names it is found under, the board's own first: a row is written by hand. */
const COLUMNS = {
  criterion: ["Critère", "Criterion", "critère"],
  due: ["Échéance", "Due", "échéance"],
  status: ["Statut", "Status", "statut"],
}

/** What its status says while it is still worked toward; none at all reads as active too. */
const ACTIVE = ["actif", "active", "en cours"]

function cell(page: Page, column: keyof typeof COLUMNS): string {
  return COLUMNS[column].map((name) => trim(said(read(page, name)))).find(Boolean) ?? ""
}

/**
 * The goal of that page. One that cannot be read, is in the trash, met or given up is none:
 * a session told to serve it would work toward an intent nobody holds any more.
 */
export function goalOf(ledger: Pick<Ledger, "page" | "text">, id: string): Goal {
  if (!id) return NO_GOAL
  try {
    const page = ledger.page(id)
    const name = trim(page.title)
    const status = cell(page, "status").toLowerCase()
    if (!name || (status && !ACTIVE.includes(status))) return NO_GOAL
    return { name, brief: briefOf(ledger, id), criterion: cell(page, "criterion"), due: cell(page, "due") }
  } catch (error) {
    if (!isRefusal(error)) throw error
    return NO_GOAL
  }
}

function briefOf(ledger: Pick<Ledger, "text">, id: string): string {
  try {
    return ledger.text(id)
  } catch (error) {
    if (!isRefusal(error)) throw error
    return ""
  }
}
