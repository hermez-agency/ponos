/**
 * The incoming triggers, as they are listed: an address a tool calls, and a ticket that is
 * born — `triggers.py`.
 *
 * **The key is in the address because the tools cannot say anything else.** So it is kept as
 * its SHA-256 only, shown once when it is made, and `maskedPath` keeps it out of the journal.
 */

import type { Kind } from "@ponos/core"
import { desc, isNotNull, ne, sql } from "drizzle-orm"

import type { Database } from "./database.ts"
import { hookEvents, hooks } from "./schema.ts"

/** Where a trigger is called: `POST /api/hooks/<key>`. */
export const HOOK_ROUTE = "/api/hooks"

/** The tickets a key may create in an hour, when it does not say. */
export const HOOK_PER_HOUR = 10

/** What a known tool sends, and the templates that make a ticket of it. */
export interface TriggerPreset {
  key: string
  name: string
  title: string
  brief: string
  /** Where the event's identifier is read in its JSON. */
  event: string
  kind: Kind
  subtype: string
}

export const TRIGGER_PRESETS: readonly TriggerPreset[] = [
  {
    key: "sentry",
    name: "Sentry — issue créée",
    title: "[Sentry] {{ event.data.issue.title }}",
    brief:
      "Sentry a ouvert une issue.\n\n" +
      "- Projet : {{ event.data.issue.project.slug | event.project_name }}\n" +
      "- Erreur : {{ event.data.issue.title | event.message }}\n" +
      "- Où : {{ event.data.issue.culprit | event.culprit }}\n" +
      "- Niveau : {{ event.data.issue.level | event.level }}\n" +
      "- Lien : {{ event.data.issue.web_url | event.data.issue.permalink | event.url }}\n\n" +
      "Retrouve la cause dans le code, corrige-la et ajoute le test qui l'aurait vue.",
    event: "event.data.issue.id | event.id",
    kind: "code",
    subtype: "bug",
  },
  {
    key: "github",
    name: "GitHub — workflow en échec sur la branche par défaut",
    title: "[CI] {{ event.workflow_run.name }} en échec sur {{ event.workflow_run.head_branch }}",
    brief:
      "Le workflow « {{ event.workflow_run.name }} » a échoué sur " +
      "{{ event.repository.full_name }} " +
      "({{ event.workflow_run.head_branch }}, {{ event.workflow_run.head_sha }}).\n\n" +
      "- Exécution : {{ event.workflow_run.html_url }}\n" +
      "- Commit : {{ event.workflow_run.head_commit.message }}\n\n" +
      "Lis le journal de l'exécution, trouve pourquoi elle échoue et corrige-le.",
    event: "event.workflow_run.id",
    kind: "code",
    subtype: "bug",
  },
  {
    key: "generic",
    name: "Webhook quelconque",
    title: "{{ event.title | event.message | event.name }}",
    brief:
      "{{ event.body | event.description | event.message }}\n\n" +
      "- Lien : {{ event.url | event.link | event.html_url }}",
    event: "event.id | event.event_id",
    kind: "code",
    subtype: "",
  },
]

/** A path without the key it carries, for the journal and the messages. */
export function maskedPath(path: string): string {
  return path === HOOK_ROUTE || path.startsWith(`${HOOK_ROUTE}/`) ? `${HOOK_ROUTE}/…` : path
}

/** Every trigger, the living ones first, with its last call and the tickets it made. */
export function listTriggers(board: Database) {
  return board.read((orm) => {
    const calls = orm
      .select({
        hook: hookEvents.hook,
        last_at: sql`MAX(${hookEvents.at})`.mapWith(String).as("last_at"),
        count: sql`COUNT(*)`.mapWith(Number).as("count"),
      })
      .from(hookEvents)
      .where(ne(hookEvents.ticket, ""))
      .groupBy(hookEvents.hook)
      .all()
    const called = new Map(calls.map(({ hook, ...said }) => [hook, said]))
    const rows = orm.select().from(hooks).orderBy(isNotNull(hooks.revoked_at), desc(hooks.created_at)).all()
    return rows.map(({ digest: _digest, event: _event, revoked_at, ...hook }) => ({
      ...hook,
      revoked: Boolean(revoked_at),
      ...(called.get(hook.id) ?? { last_at: "", count: 0 }),
    }))
  })
}

export type Trigger = ReturnType<typeof listTriggers>[number]
