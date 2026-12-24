/**
 * The role a ticket is handled by — `agents.py`.
 *
 * A project says where the work happens; "fix this regression" and "write this announcement"
 * are still not the same craft. So a ticket may point at a page whose body is the role, and
 * which can name a model. It never loosens the frame: the guardrails are in the template.
 */

import { type Agent, PROPERTIES, trim } from "@ponos/core"

import type { Ledger } from "./ledger.ts"
import { read, StoreError } from "./page.ts"

const NOBODY: Agent = { name: "", brief: "", model: "" }

function otherwise<T>(fallback: T, reading: () => T): T {
  try {
    return reading()
  } catch (error) {
    if (error instanceof StoreError) return fallback
    throw error
  }
}

/** The agent of that page; one that cannot be read is none at all: a tone is not worth a run. */
export function agentOf(ledger: Pick<Ledger, "page" | "text">, id: string): Agent {
  return otherwise(NOBODY, () => {
    const page = ledger.page(id)
    const name = trim(page.title)
    if (!name) return NOBODY
    const model = trim(String(read(page, PROPERTIES.model) ?? ""))
    return { name, brief: otherwise("", () => ledger.text(id)), model }
  })
}
