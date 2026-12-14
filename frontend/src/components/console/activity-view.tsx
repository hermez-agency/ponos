import * as React from "react"
import { Navigate, useCurrentViewResourceContext } from "react-resource-view"
import type { InputControllerComponentInterface } from "react-data-form"

import { FilterSelect } from "@/components/console/filter-bar"
import { lasted } from "@/components/console/ticket-bits"
import { ACTIVITY_TYPES, PERIODS, familyOf, isFirstPage, sinceOf, type ActivityType } from "@/lib/activity"
import { api } from "@/lib/api"
import { subscribeBoard } from "@/lib/board-store"
import { bare } from "@/lib/idea-search"
import { t, useT } from "@/lib/i18n"
import { cents } from "@/lib/numbers"
import type { ActivityEvent } from "@/lib/types"
import { VAULT_TAB, contextHref } from "@/resources/context"
import { ideasHref } from "@/resources/ideas"
import { useProjects, projectsOnce } from "@/resources/projects"
import { boardHref, columnName, ticketHref } from "@/resources/tickets"

/* The journal's words, its filters and its live reading — the part of the page
 * that is drawn only once somebody opens it. `resources/activity.tsx` declares
 * the resource and loads this on demand: the first load of the console has a
 * budget, and a page opened now and then is not part of it. */

/** What a row of the feed holds, over what the server said. */
export interface ActivityItem extends ActivityEvent {
  "@id": string
  "@type": string
  /** What happened, in a sentence. */
  sentence: string
  /** The ticket's public id, its title and its project, on the line under the sentence. */
  summary: string
  /** Who did it, as a name a person reads. */
  who: string
}

export const PER_PAGE = 30

/* Where each event leads: the ticket, or the page of what it is about. */
export const drawn = new Map<string, ActivityEvent>()

/* -- the words -------------------------------------------------------------- */

const status = (key: string): string => columnName(key)

function took(event: ActivityEvent): string {
  const seconds = Number(event.detail.seconds ?? 0)
  const cost = Number(event.detail.cost ?? 0)
  const parts = [seconds > 0 ? lasted(Math.max(1, seconds / 60)) : "", cost > 0 ? cents(cost) : ""]
  return parts.filter(Boolean).join(" · ")
}

/** What happened, said in a few words. */
export function sentence(event: ActivityEvent): string {
  const detail = event.detail
  switch (event.type as ActivityType) {
    case "ticket.created":
      return detail.origin === "schedule"
        ? t("Ticket created by a schedule")
        : detail.origin === "idea"
          ? t("Ticket created from an idea")
          : t("Ticket created")
    case "ticket.status":
      return t("Moved from {{from}} to {{to}}", {
        from: status(String(detail.from ?? "")),
        to: status(String(detail.to ?? "")),
      })
    case "session.started":
      return t("Session started")
    case "session.done": {
      const said = took(event)
      return said ? t("Session finished · {{took}}", { took: said }) : t("Session finished")
    }
    case "session.blocked":
    case "session.failed": {
      const base = event.type === "session.blocked" ? t("Session blocked") : t("Session failed")
      const reason = String(detail.reason ?? "").trim()
      const said = took(event)
      return [base + (reason ? ` — ${reason}` : ""), said].filter(Boolean).join(" · ")
    }
    case "pr.opened":
      return t("Pull request opened")
    case "pr.merged":
      return t("Pull request merged")
    case "validation.auto":
      return t("Validated automatically")
    case "comment.added":
      return t("Comment added")
    case "schedule.fired":
      return t("Schedule fired")
    case "idea.proposed":
      return t("Idea proposed: {{title}}", { title: event.title })
    case "vault.created":
      return t("Vault entry added: {{name}}", { name: String(detail.name ?? "") })
    case "vault.replaced":
      return t("Vault entry replaced: {{name}}", { name: String(detail.name ?? "") })
    case "vault.revoked":
      return t("Vault entry revoked: {{name}}", { name: String(detail.name ?? "") })
    default:
      return event.type
  }
}

/** Who did it, as the page names them: Ponos itself is not a person's name. */
export function whoIs(event: ActivityEvent): string {
  if (event.actor === "runner" || event.actor === "ponos") return "Ponos"
  if (event.actor === "schedule") return t("Schedule")
  return event.actor
}

/** The line under the sentence: the ticket's id and title, its project. */
function summary(event: ActivityEvent, names: Map<string, string>): string {
  const project = names.get(event.project) ?? ""
  const ticket = event.type.startsWith("idea.") || event.type.startsWith("vault.") ? "" : event.title
  return [event.public_id, ticket, project].filter(Boolean).join(" · ")
}

/** The row a feed draws, from what the server said. */
export function rowOf(event: ActivityEvent, names: Map<string, string> = new Map()): ActivityItem {
  drawn.set(event.id, event)
  return {
    ...event,
    "@id": `/api/activity/${encodeURIComponent(event.id)}`,
    "@type": "activity",
    sentence: sentence(event),
    summary: summary(event, names),
    who: whoIs(event),
  }
}

/* -- the filters ----------------------------------------------------------- */

const PERIOD_WORDS = (): Record<string, string> => ({
  "": t("Any time"),
  day: t("Last 24 hours"),
  week: t("Last 7 days"),
  month: t("Last 30 days"),
})

const FAMILY_WORDS = (): Record<string, string> => ({
  ticket: t("Tickets"),
  session: t("Sessions"),
  pr: t("Pull requests"),
  validation: t("Validations"),
  comment: t("Comments"),
  schedule: t("Schedules"),
  idea: t("Ideas"),
  vault: t("Vault"),
})

const TYPE_WORDS = (): Record<ActivityType, string> => ({
  "ticket.created": t("Ticket created"),
  "ticket.status": t("Status changed"),
  "session.started": t("Session started"),
  "session.done": t("Session finished"),
  "session.blocked": t("Session blocked"),
  "session.failed": t("Session failed"),
  "pr.opened": t("Pull request opened"),
  "pr.merged": t("Pull request merged"),
  "validation.auto": t("Validated automatically"),
  "comment.added": t("Comment added"),
  "schedule.fired": t("Schedule fired"),
  "idea.proposed": t("Idea proposed"),
  "vault.created": t("Vault entry added"),
  "vault.replaced": t("Vault entry replaced"),
  "vault.revoked": t("Vault entry revoked"),
})

export const ProjectFilter: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const projects = useProjects()
  React.useEffect(() => {
    void projectsOnce().catch(() => undefined)
  }, [])
  const named = (projects?.projects ?? [])
    .map((one) => ({ value: bare(one.id), label: one.name }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return (
    <FilterSelect
      label={t("Project")}
      data-slot="activity-project-filter"
      value={String(formInput.value ?? "")}
      onChange={(value) => onChange({ ...formInput, value })}
      options={[{ value: "", label: t("All projects") }, ...named]}
    />
  )
}

export const TypeFilter: InputControllerComponentInterface = ({ formInput, onChange }) => {
  useT()
  const words = TYPE_WORDS()
  const families = FAMILY_WORDS()
  return (
    <FilterSelect
      label={t("Event")}
      data-slot="activity-type-filter"
      value={String(formInput.value ?? "")}
      onChange={(value) => onChange({ ...formInput, value })}
      options={[
        { value: "", label: t("All events") },
        ...Object.keys(families).map((family) => ({ value: `${family}.*`, label: families[family] ?? family })),
        ...ACTIVITY_TYPES.map((type) => ({ value: type, label: words[type] })),
      ]}
    />
  )
}

export const PeriodFilter: InputControllerComponentInterface = ({ formInput, onChange }) => {
  useT()
  const words = PERIOD_WORDS()
  return (
    <FilterSelect
      label={t("Period")}
      data-slot="activity-period-filter"
      value={String(formInput.value ?? "")}
      onChange={(value) => onChange({ ...formInput, value })}
      options={["", ...PERIODS].map((value) => ({ value, label: words[value] ?? value }))}
    />
  )
}

/** The kinds a filter value stands for: a family (`session.*`) is every kind it holds. */
export function typesOf(value: string): string[] {
  if (!value) return []
  if (value.endsWith(".*")) return ACTIVITY_TYPES.filter((type) => familyOf(type) === value.slice(0, -2))
  return [value]
}

/* -- the live journal ------------------------------------------------------- */

/* A new event arrives with the board: the stream moves it whenever a ticket,
 * a session or a comment changes, and the journal is read again then — the
 * first page only, which is where a new event belongs; a page further back is
 * a page somebody is reading. Held back a moment, as the stream sends a board
 * every few seconds while a ticket runs. */
const LIVE = 2000

export function ActivityTop() {
  const { fetchData, filter } = useCurrentViewResourceContext()
  const first = isFirstPage(filter)
  const again = React.useRef(fetchData)
  React.useEffect(() => {
    again.current = fetchData
  }, [fetchData])
  React.useEffect(() => {
    if (!first) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = subscribeBoard(() => {
      clearTimeout(timer)
      timer = setTimeout(() => void again.current?.(), LIVE)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [first])
  return null
}

/* -- the read view: a way to what the event is about ------------------------ */

export function ActivityOpen() {
  const { id } = useCurrentViewResourceContext()
  const event = drawn.get(String(id ?? ""))
  if (event?.ticket) return <Navigate to={ticketHref(event.ticket)} replace />
  if (event?.type.startsWith("vault.")) return <Navigate to={contextHref(VAULT_TAB)} replace />
  if (event?.type.startsWith("idea.")) return <Navigate to={ideasHref()} replace />
  return <Navigate to={boardHref()} replace />
}


/** One page of events, from the filter the list carries — the names of the projects read beside. */
export async function readActivity(filter: Record<string, unknown> = {}) {
  const projects = await projectsOnce().catch(() => null)
  const names = new Map((projects?.projects ?? []).map((one) => [bare(one.id), one.name]))
  const perPage = Number(filter.itemsPerPage ?? PER_PAGE) || PER_PAGE
  const read = await api.activity({
    project: String(filter.project ?? "") || undefined,
    type: typesOf(String(filter.type ?? "")).join(",") || undefined,
    since: sinceOf(String(filter.period ?? "")) || undefined,
    page: Number(filter.page ?? 1) || 1,
    per_page: perPage,
  })
  return { items: read.events.map((event) => rowOf(event, names)), total: read.total }
}

