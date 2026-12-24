/**
 * The journal of activities: what happened in Ponos, newest first — `activity.py`.
 *
 * Nothing is written for it but a change of status (`ticket_moves`): the rest is read where
 * it was already kept, each source made into events of one shape, merged and sorted.
 *
 * **The console composes the sentence.** An event says its type, its actor and a few facts:
 * a sentence written here would be frozen in the server's language.
 *
 * **Never a value of the vault**: its lines are an entry's name, the action and who did it.
 */

import { inArray } from "drizzle-orm"

import type { Database } from "./database.ts"
import { isVaultFailure } from "./config-file.ts"
import { record } from "./json.ts"
import { tickets } from "./schema.ts"
import type { Vault } from "./vault.ts"

/** Every kind of event, in the order the filter offers them. */
export const ACTIVITY_TYPES = [
  "ticket.created",
  "ticket.status",
  "session.started",
  "session.done",
  "session.blocked",
  "session.failed",
  "pr.opened",
  "pr.merged",
  "validation.auto",
  "comment.added",
  "schedule.fired",
  "idea.proposed",
  "vault.created",
  "vault.replaced",
  "vault.revoked",
] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

export const ACTIVITY_PAGE = 30
const MAX_PAGE = 100
/** How many lines of the vault's journal are read: more than anybody scrolls to. */
const VAULT_LINES = 1000
/** What the reason of a stop is cut to: an event is one line. */
const REASON = 160

/** `runs` and `history` keep a ticket's id as the board gave it; `tickets` writes it without dashes. */
const key = (column: string) => `REPLACE(${column}, '-', '')`
const ticketOf = (column: string) => `LEFT JOIN tickets AS t ON t.id = ${key(column)}`

/**
 * Who moved a ticket: a move made from the console has its audit. The nearest is looked for
 * by a MIN in the WHERE: an ORDER BY that names `m.at` inside this union is an error in
 * SQLite 3.45.
 */
const gap = (alias: string) => `ABS(strftime('%s', ${alias}.at) - strftime('%s', m.at))`
const MOVER = `COALESCE((
  SELECT a.who FROM audit AS a
  WHERE a.ticket = m.ticket AND a.action = 'moved' AND a.who != ''
    AND ${gap("a")} <= 120
    AND ${gap("a")} = (
      SELECT MIN(${gap("b")}) FROM audit AS b
      WHERE b.ticket = m.ticket AND b.action = 'moved' AND b.who != ''
    )
  ORDER BY a.id LIMIT 1
), 'runner')`

const SOURCES = [
  // A ticket made: by hand (the audit says whose), by a schedule, by an idea.
  `SELECT 'ticket:' || t.id AS id, t.created_at AS at, 'ticket.created' AS type,
     t.id AS ticket, t.title AS title, t.project AS project,
     COALESCE((SELECT a.who FROM audit AS a
               WHERE a.ticket = t.id AND a.action = 'created' ORDER BY a.id LIMIT 1), '') AS actor,
     json_object('origin', CASE
       WHEN EXISTS (SELECT 1 FROM occurrences AS o WHERE ${key("o.ticket")} = t.id) THEN 'schedule'
       WHEN EXISTS (SELECT 1 FROM ideas AS i WHERE ${key("i.ticket")} = t.id) THEN 'idea'
       ELSE 'manual' END) AS detail
   FROM tickets AS t`,
  `SELECT 'move:' || m.id, m.at, 'ticket.status', m.ticket, t.title, t.project,
     ${MOVER}, json_object('from', m.old, 'to', m.new)
   FROM ticket_moves AS m JOIN tickets AS t ON t.id = m.ticket`,
  `SELECT 'run:' || r.id || ':start', r.started_at, 'session.started',
     ${key("r.ticket")}, COALESCE(t.title, r.title), COALESCE(t.project, ''),
     'runner', json_object('kind', r.kind, 'agent', r.agent)
   FROM runs AS r ${ticketOf("r.ticket")}`,
  // A session over, with what it took, what it cost and why it stopped.
  `SELECT 'run:' || r.id || ':end', r.ended_at,
     CASE r.status WHEN 'blocked' THEN 'session.blocked' WHEN 'failed' THEN 'session.failed' ELSE 'session.done' END,
     ${key("r.ticket")}, COALESCE(t.title, r.title), COALESCE(t.project, ''), 'runner',
     json_object('seconds', ROUND((julianday(r.ended_at) - julianday(r.started_at)) * 86400),
                 'cost', r.cost_usd,
                 'reason', CASE WHEN r.status IN ('blocked', 'failed') THEN substr(r.reason, 1, ${REASON}) ELSE '' END)
   FROM runs AS r ${ticketOf("r.ticket")}
   WHERE r.ended_at IS NOT NULL AND r.status IN ('done', 'blocked', 'failed')`,
  // A pull request opened, or merged in the same go.
  `SELECT 'history:' || h.id || ':pr', h.at,
     CASE WHEN json_extract(h.entry, '$.merged') IS NOT NULL THEN 'pr.merged' ELSE 'pr.opened' END,
     ${key("h.ticket")}, COALESCE(t.title, json_extract(h.entry, '$.ticket'), ''), COALESCE(t.project, ''), 'runner',
     json_object('url', COALESCE(json_extract(h.entry, '$.merged'), json_extract(h.entry, '$.pull_request'), ''))
   FROM history AS h ${ticketOf("h.ticket")}
   WHERE h.status = 'done' AND json_valid(h.entry)
     AND (json_extract(h.entry, '$.pull_request') IS NOT NULL OR json_extract(h.entry, '$.merged') IS NOT NULL)`,
  // A pull request validated without waiting for anybody: “Force validated”.
  `SELECT 'history:' || h.id || ':auto', h.at, 'validation.auto',
     ${key("h.ticket")}, COALESCE(t.title, json_extract(h.entry, '$.ticket'), ''), COALESCE(t.project, ''), 'runner',
     json_object('forced', json_extract(h.entry, '$.forced'))
   FROM history AS h ${ticketOf("h.ticket")}
   WHERE h.status = 'done' AND json_valid(h.entry) AND json_extract(h.entry, '$.forced') IS NOT NULL`,
  // A comment: who wrote it, never what it says.
  `SELECT 'comment:' || c.id, c.at, 'comment.added', c.ticket, t.title, t.project, c.author, '{}'
   FROM ticket_comments AS c JOIN tickets AS t ON t.id = c.ticket`,
  // A schedule that fired; one that made no ticket has nothing to say.
  `SELECT 'occurrence:' || o.id, o.at, 'schedule.fired', ${key("o.ticket")},
     COALESCE(t.title, o.title), COALESCE(t.project, ''), 'schedule', '{}'
   FROM occurrences AS o ${ticketOf("o.ticket")}
   WHERE o.ticket != ''`,
  `SELECT 'idea:' || i.id, i.created_at, 'idea.proposed', '', i.title, i.project, 'ponos',
     json_object('idea', i.id, 'kind', i.kind)
   FROM ideas AS i WHERE i.created_at != ''`,
]

const EVERY = SOURCES.map((source) => `SELECT * FROM (${source})`).join(" UNION ALL ")

export interface ActivityFilter {
  project?: string
  types?: readonly string[]
  /** Included, and ISO in UTC: the form every moment is written in. */
  since?: string
  /** Excluded. */
  until?: string
  page?: number
  perPage?: number
}

export interface ActivityEvent {
  id: string
  at: string
  type: string
  ticket: string
  title: string
  project: string
  actor: string
  detail: Record<string, unknown>
}

type Window = Required<Pick<ActivityFilter, "since" | "until">> & { types: readonly ActivityType[] }

function text(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function fromBoard(board: Database, project: string, { types, since, until }: Window, wanted: number) {
  const clauses: [string, string[]][] = [
    ["project = ?", project ? [project] : []],
    [`type IN (${types.map(() => "?").join(", ")})`, [...types]],
    ["at >= ?", since ? [since] : []],
    ["at < ?", until ? [until] : []],
  ]
  const kept = clauses.filter(([, values]) => values.length > 0)
  const where = kept.length > 0 ? `WHERE ${kept.map(([clause]) => clause).join(" AND ")}` : ""
  const values = kept.flatMap(([, given]) => given)
  return board.read(() => {
    const { client } = board
    const rows = client.prepare(`SELECT * FROM (${EVERY}) ${where} ORDER BY at DESC, id DESC LIMIT ?`).all(...values, wanted)
    const total = client.prepare(`SELECT COUNT(*) AS total FROM (${EVERY}) ${where}`).get(...values)?.["total"]
    const events = rows.map((row) => ({
      id: text(row["id"]),
      at: text(row["at"]),
      type: text(row["type"]),
      ticket: text(row["ticket"]),
      title: text(row["title"]),
      project: text(row["project"]),
      actor: text(row["actor"]),
      detail: record(text(row["detail"])) ?? {},
    }))
    return { events, total: Number(total) }
  })
}

/** The public id of each event's ticket: `PON-142`, "" for what is about none. */
function numbered(board: Database, events: readonly ActivityEvent[]) {
  const { id, prefix, number } = tickets
  const wanted = [...new Set(events.map((event) => event.ticket).filter(Boolean))]
  const found = board.read((orm) => orm.select({ id, prefix, number }).from(tickets).where(inArray(id, wanted)).all())
  const named = new Map(found.map((ticket) => [ticket.id, ticket.number ? `${ticket.prefix}-${ticket.number}` : ""]))
  return events.map((event) => ({ ...event, public_id: named.get(event.ticket) ?? "" }))
}

function fromVault(vault: Vault, { types, since, until }: Window): ActivityEvent[] {
  if (types.length > 0 && !types.some((type) => type.startsWith("vault."))) return []
  let lines: ReturnType<Vault["events"]>
  try {
    lines = vault.events(VAULT_LINES)
  } catch (error) {
    if (!isVaultFailure(error)) throw error
    return [] // a vault that will not open is not a journal that will not show
  }
  return lines
    .map(({ id, name, action, by, at }) => {
      const about = { ticket: "", title: "", project: "" }
      return { id: `vault:${id}`, at, type: `vault.${action}`, ...about, actor: by, detail: { name } }
    })
    .filter(
      ({ type, at }) =>
        (types.length === 0 || types.some((known) => known === type)) && (!since || at >= since) && (!until || at < until),
    )
}

function latestFirst(one: ActivityEvent, other: ActivityEvent): number {
  const [left, right] = [`${one.at}\n${one.id}`, `${other.at}\n${other.id}`]
  if (left === right) return 0
  return left < right ? 1 : -1
}

/**
 * One page of the journal. A type nobody knows keeps nothing rather than everything. Each
 * source gives its own `page * perPage` latest events: enough to know the page whatever the
 * others hold.
 */
export function activity(board: Database, vault: Vault, filter: ActivityFilter = {}) {
  const { project = "", types: asked = [], since = "", until = "" } = filter
  const per_page = Math.max(1, Math.min(filter.perPage ?? ACTIVITY_PAGE, MAX_PAGE))
  const page = Math.max(1, filter.page ?? 1)
  const types = ACTIVITY_TYPES.filter((type) => asked.includes(type))
  if (types.length === 0 && asked.some(Boolean)) return { events: [], total: 0, page, per_page }
  const window = { types, since, until }
  const found = fromBoard(board, project, window, page * per_page)
  const opened = project ? [] : fromVault(vault, window)
  const events = [...found.events, ...opened].toSorted(latestFirst)
  const start = (page - 1) * per_page
  const shown = numbered(board, events.slice(start, start + per_page))
  return { events: shown, total: found.total + opened.length, page, per_page }
}
