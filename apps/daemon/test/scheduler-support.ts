/** What the cases of the loop share: texts whose sessions a case lets go one by one. */

import type { TicketRecord } from "@ponos/db"
import { vi } from "vitest"

import { bench, type Bench, type BenchOptions } from "./bench.ts"
import { type Play, until } from "./fake-claude.ts"

// A round of the loop is half a second, a look at the board two: a case is made of several.
vi.setConfig({ testTimeout: 40_000 })

export const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

/** Each session of these titles waits for a file of its name, then answers its page. */
export const held = (...names: string[]): Play => ({
  answer: "no such ticket",
  cases: names.map((name) => ({
    when: `Do it: ${name}.`,
    until: name,
    writes: { "ANSWER.md": `${name}\n` },
    answer: "RESULT: ok — written",
  })),
})
export const writing = (at: Bench, title: string, values: Parameters<Bench["ticket"]>[1] = {}) =>
  at.ticket(title, { kind: "writing", subtype: "", ...values })
export const opened = (options: BenchOptions = {}) => bench({ ...options, runner: { max_concurrent: 2, max_concurrent_per_project: 9, ...options.runner } })
export const statusOf = (at: Bench, ticket: TicketRecord) => at.now(ticket).status
export const becomes = (at: Bench, ticket: TicketRecord, wanted: string) => until(() => statusOf(at, ticket) === wanted)
/** How many sessions each ticket had, by its title. */
export const ran = (at: Bench, ...tickets: TicketRecord[]) =>
  tickets.map(({ title }) => at.claude.seen().filter(({ prompt }) => prompt.includes(`Do it: ${title}.`)).length)
