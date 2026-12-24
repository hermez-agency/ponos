/**
 * The incoming triggers: an address a tool calls, and a ticket that is born — `triggers.py`.
 *
 * **The key is in the address because the tools cannot say anything else.** So it is kept as
 * its SHA-256 only, shown once when it is made, and `maskedPath` keeps it out of the journal.
 */

import { createHash, randomBytes } from "node:crypto"

import { flat, givenPriority, head, Invalid, type Kind, KINDS, lines, said, subtype, trim, trimEnd } from "@ponos/core"
import { and, count, desc, eq, gt, isNotNull, isNull, lt, min, ne, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { spelled } from "./json.ts"
import { hookEvents, hooks } from "./schema.ts"

/** Where a trigger is called: `POST /api/hooks/<key>`. */
export const HOOK_ROUTE = "/api/hooks"

/** The tickets a key may create in an hour, when it does not say. */
export const HOOK_PER_HOUR = 10
const HOOK_MOST = 1000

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

/** What the page is told of a trigger: neither its digest nor where its events are named. */
function shown({ digest: _digest, event: _event, revoked_at, ...hook }: typeof hooks.$inferSelect) {
  return { ...hook, revoked: Boolean(revoked_at), last_at: "", count: 0 }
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
    const called = new Map(calls.map(({ hook, ...last }) => [hook, last]))
    const rows = orm.select().from(hooks).orderBy(isNotNull(hooks.revoked_at), desc(hooks.created_at)).all()
    return rows.map((row) => ({ ...shown(row), ...called.get(row.id) }))
  })
}

export type Trigger = ReturnType<typeof listTriggers>[number]

// -- managing them -----------------------------------------------------------

/** A form's cap: a whole number, as the page or a script writes it. */
function capOf(value: unknown): number {
  const cap = value ? Math.trunc(Number(typeof value === "string" ? trim(value) || Number.NaN : value)) : HOOK_PER_HOUR
  if (Number.isNaN(cap)) throw new Invalid("Le plafond est un nombre de tickets par heure.", "per_hour")
  if (cap < 1 || cap > HOOK_MOST) {
    throw new Invalid(`Le plafond va de 1 à ${HOOK_MOST} tickets par heure.`, "per_hour")
  }
  return cap
}

function scoreOf(value: unknown): number {
  try {
    return givenPriority(value)
  } catch {
    throw new Invalid("La priorité est un nombre de 0 à 100.", "priority")
  }
}

/** What the form says, checked — or the refusal that names the field. */
function cleaned(values: Readonly<Record<string, unknown>>) {
  const name = head(flat(said(values["name"])), 80)
  if (!name) throw new Invalid("Un déclencheur a besoin d'un nom.", "name")
  const preset = said(values["preset"]) || "generic"
  const chosen = TRIGGER_PRESETS.find((one) => one.key === preset)
  if (!chosen) throw new Invalid(`Préréglage inconnu : « ${preset} ».`, "preset")
  const kind = trim(said(values["kind"]) || chosen.kind)
  if (kind && !KINDS.some((known) => known === kind)) throw new Invalid(`Type inconnu : « ${kind} ».`, "kind")
  const under = trim(said(values["subtype"] ?? chosen.subtype))
  if (under && !subtype(under)) throw new Invalid(`Sous-type inconnu : « ${under} ».`, "subtype")
  const status = said(values["status"]) || "draft"
  if (status !== "draft" && status !== "ready") {
    throw new Invalid("Le statut d'arrivée est Brouillon ou Prêt.", "status")
  }
  const priority = scoreOf(values["priority"])
  return {
    name,
    preset,
    project: said(values["project"]).replaceAll("-", ""),
    kind,
    subtype: kind === "" || kind === "code" ? under : "",
    priority,
    status,
    title: trim(said(values["title"])) || chosen.title,
    brief: trim(said(values["brief"])) || chosen.brief,
    event: trim(said(values["event"])),
    per_hour: capOf(values["per_hour"]),
  }
}

function digestOf(key: string): string {
  return createHash("sha256").update(key).digest("hex")
}

/** One more trigger, and its key — the only time it is said. */
export function createTrigger(board: Database, values: Readonly<Record<string, unknown>>) {
  const kept = cleaned(values)
  const key = randomBytes(24).toString("base64url")
  const row = { id: randomBytes(6).toString("hex"), digest: digestOf(key), ...kept, created_at: stamp() }
  return { hook: shown(board.write((orm) => orm.insert(hooks).values(row).returning().get())), key }
}

/** The key answers no more. True when the trigger was there, and still living. */
export function revokeTrigger(board: Database, id: string): boolean {
  const living = and(eq(hooks.id, id), isNull(hooks.revoked_at))
  return board.write((orm) => Number(orm.update(hooks).set({ revoked_at: stamp() }).where(living).run().changes) > 0)
}

export type Hook = typeof hooks.$inferSelect

/** The living trigger of that key — null for an unknown key and for a revoked one alike. */
export function hookOf(board: Database, key: string): Hook | null {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(key)) return null
  const living = and(eq(hooks.digest, digestOf(key)), isNull(hooks.revoked_at))
  return board.read((orm) => orm.select().from(hooks).where(living).get()) ?? null
}

// -- an event, made a ticket ---------------------------------------------------

const TITLE_MOST = 200
const VALUE_MOST = 2000
const BRIEF_MOST = 20_000

function fields(value: unknown): Readonly<Record<string, unknown>> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? { ...value } : null
}

/** The value at the end of `a.b.0.c`, undefined when the path stops on its way. */
function dig(event: unknown, path: string): unknown {
  let found = event
  for (const part of trim(path).split(".")) {
    if (Array.isArray(found)) found = /^\d+$/.test(part) ? found[Number(part)] : undefined
    else {
      const held = fields(found)
      found = held && Object.hasOwn(held, part) ? held[part] : undefined
    }
  }
  return found
}

function worded(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return trim(value)
  if (typeof value === "boolean") return value ? "oui" : "non"
  return typeof value === "number" ? String(value) : spelled(value)
}

/**
 * The template filled with the JSON received; what is missing gives an empty text. Nothing
 * but a path is read: a template evaluates nothing, and what the JSON holds is not read as
 * a template again.
 */
export function renderTemplate(template: string, event: unknown, limit = VALUE_MOST): string {
  return template.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (_, slot: string) => {
    for (const path of slot.split("|").map((one) => trim(one))) {
      // `event.x` and `x` say the same thing: the JSON received is called « event ».
      const value = path === "event" ? "" : worded(dig(event, path.replace(/^event\./, "")))
      if (value) return head(value, limit)
    }
    return ""
  })
}

/** The brief filled, without the lines that empty values left hanging. */
export function tidyBrief(text: string): string {
  const kept = lines(text)
    .map((line) => trimEnd(line))
    .filter((line) => !/^\s*[-*]\s*[^:]{0,40}:\s*$/u.test(line))
  return trim(kept.join("\n").replace(/\n{3,}/g, "\n\n"))
}

/**
 * Whether the JSON received is an event that preset makes a ticket of. What it does not
 * want is no error: given a 4xx, the tool would send it again, then switch its hook off.
 */
export function acceptsEvent(preset: string, event: unknown): boolean {
  const sent = fields(event)
  if (!sent) return false
  if (preset === "sentry") return sent["action"] === "created" && Boolean(dig(event, "data.issue"))
  if (preset !== "github") return true
  const run = fields(sent["workflow_run"])
  const trunk = dig(event, "repository.default_branch")
  return sent["action"] === "completed" && run?.["conclusion"] === "failure" && Boolean(trunk) && run["head_branch"] === trunk
}

/** What says that two deliveries are the same event. */
export function eventName({ preset, event: template }: Hook, event: unknown, raw: string | Uint8Array): string {
  const paths = template || (TRIGGER_PRESETS.find((one) => one.key === preset)?.event ?? "event.id | event.event_id")
  const found = renderTemplate(`{{ ${paths} }}`, event, 200)
  if (!found) return `sha256:${createHash("sha256").update(raw).digest("hex")}`
  // With GitHub's attempt: a workflow played again is another failure.
  const attempt = preset === "github" ? worded(dig(event, "workflow_run.run_attempt")) : ""
  return attempt ? `${found}#${attempt}` : found
}

/** The title and the brief of the ticket an event is worth. */
export function ticketOfEvent(hook: Hook, event: unknown): { title: string; brief: string } {
  const title = flat(renderTemplate(hook.title, event, TITLE_MOST)) || hook.name
  const brief = tidyBrief(renderTemplate(hook.brief, event))
  const signed = trim(`${brief}\n\n_Créé par le déclencheur « ${hook.name} »._`)
  return { title: head(title, TITLE_MOST), brief: head(signed, BRIEF_MOST) }
}

/** What a delivery is given: its place, the ticket of the one before it, or seconds to wait. */
export type Claim = { state: "new" } | { state: "duplicate"; ticket: string } | { state: "limited"; wait: number }

/** Write the event down before its ticket is made — or say why not. */
export function claimEvent(board: Database, hook: Hook, event: string, now = new Date()): Claim {
  const hour = 3_600_000
  return board.write((orm): Claim => {
    const same = and(eq(hookEvents.hook, hook.id), eq(hookEvents.event, event))
    const seen = orm.select({ ticket: hookEvents.ticket }).from(hookEvents).where(same).get()
    if (seen) return { state: "duplicate", ticket: seen.ticket }
    const recent = orm
      .select({ made: count(), oldest: min(hookEvents.at) })
      .from(hookEvents)
      .where(and(eq(hookEvents.hook, hook.id), gt(hookEvents.at, stamp(new Date(now.getTime() - hour)))))
      .get()
    if (recent?.oldest && recent.made >= hook.per_hour) {
      const left = (new Date(recent.oldest).getTime() + hour - now.getTime()) / 1000
      return { state: "limited", wait: Math.max(Math.trunc(left) + 1, 1) }
    }
    orm.insert(hookEvents).values({ hook: hook.id, event, at: stamp(now) }).run()
    return { state: "new" }
  })
}

/** The ticket the event made; with none, the event is taken back: nothing was born. */
export function settleEvent(board: Database, hook: Hook, event: string, ticket: string): void {
  const same = and(eq(hookEvents.hook, hook.id), eq(hookEvents.event, event))
  board.write((orm) => {
    if (ticket) orm.update(hookEvents).set({ ticket }).where(same).run()
    else orm.delete(hookEvents).where(same).run()
  })
}

/** Forget the events of more than a month ago: a repeat that late is not one. */
export function purgeEvents(board: Database, now = new Date()): void {
  const cutoff = stamp(new Date(now.getTime() - 30 * 86_400_000))
  board.write((orm) => orm.delete(hookEvents).where(lt(hookEvents.at, cutoff)).run())
}
