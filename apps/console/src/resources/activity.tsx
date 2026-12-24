import * as React from "react"
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  GitMerge,
  GitPullRequest,
  KeyRound,
  Lightbulb,
  MessageSquare,
  Play,
  Plus,
  Repeat,
  ScrollText,
  ShieldCheck,
  XCircle,
} from "lucide-react"
import { ActionList, type FormInterface, type InputControllerComponentInterface } from "react-data-form"
import {
  createResourceCollection,
  createViewResource,
  generateLink,
  layout,
  type FeedTypeStyle,
} from "react-resource-view"

import { listFilters } from "@/components/console/filter-bar"
import type { ActivityItem } from "@/components/console/activity-view"
import type { ActivityType } from "@/lib/activity"
import { SCOPE } from "@/lib/resource-view"

/* The journal of activities: what happened in Ponos, newest first, as a page of the menu.
 *
 * Declared with the package's `feed` layout — the events gathered by day, along a
 * thread — over a list the server pages (`/api/activity`, see `activity.py`).
 * The server says what happened — a type, an actor, a few facts — and the
 * sentence is made in the language of whoever reads it.
 *
 * An event is a link: the title of a feed's event opens the record's `read`
 * view, and the read view of this resource is no page of its own but a way to
 * the ticket the event is about — or to the page that holds what it is about
 * when no ticket does: an idea, a vault entry.
 *
 * Everything but the declaration is `activity-view.tsx`, loaded when the page is
 * opened: the console's first load has a budget, and this is a page opened now
 * and then. The icons stay here, since the layout takes them as it is declared.
 */

export const ACTIVITY = "journal"

const view = () => import("@/components/console/activity-view")

const lazily = <Props extends object>(
  pick: (module: Awaited<ReturnType<typeof view>>) => React.ComponentType<Props>
) => {
  const Loaded = React.lazy(() => view().then((module) => ({ default: pick(module) })))
  return (props: Props) => (
    <React.Suspense fallback={null}>
      <Loaded {...props} />
    </React.Suspense>
  )
}

const ProjectFilter = lazily<React.ComponentProps<InputControllerComponentInterface>>(
  (module) => module.ProjectFilter
)
const TypeFilter = lazily<React.ComponentProps<InputControllerComponentInterface>>((module) => module.TypeFilter)
const PeriodFilter = lazily<React.ComponentProps<InputControllerComponentInterface>>(
  (module) => module.PeriodFilter
)
const Top = lazily<object>((module) => module.ActivityTop)
const Open = lazily<object>((module) => module.ActivityOpen)

/* The filters, in the address as `project`, `type` and `period`; "" is "all" for each. */
const formFilter: FormInterface = {
  components: { formInputs: listFilters({ lead: "project" }) },
  inputs: {
    project: { label: "Project", controller: ProjectFilter },
    type: { label: "Event", controller: TypeFilter },
    period: { label: "Period", controller: PeriodFilter },
  },
}

const types: Record<ActivityType, FeedTypeStyle> = {
  "ticket.created": { icon: Plus, color: "var(--color-primary)" },
  "ticket.status": { icon: ArrowRightLeft, color: "var(--color-muted-foreground)" },
  "session.started": { icon: Play, color: "var(--color-muted-foreground)" },
  "session.done": { icon: CheckCircle2, color: "var(--color-chart-2)" },
  "session.blocked": { icon: AlertTriangle, color: "var(--color-chart-4)" },
  "session.failed": { icon: XCircle, color: "var(--color-destructive)" },
  "pr.opened": { icon: GitPullRequest, color: "var(--color-primary)" },
  "pr.merged": { icon: GitMerge, color: "var(--color-chart-2)" },
  "validation.auto": { icon: ShieldCheck, color: "var(--color-chart-2)" },
  "comment.added": { icon: MessageSquare, color: "var(--color-muted-foreground)" },
  "schedule.fired": { icon: Repeat, color: "var(--color-primary)" },
  "idea.proposed": { icon: Lightbulb, color: "var(--color-chart-4)" },
  "vault.created": { icon: KeyRound, color: "var(--color-primary)" },
  "vault.replaced": { icon: KeyRound, color: "var(--color-chart-4)" },
  "vault.revoked": { icon: KeyRound, color: "var(--color-destructive)" },
}

const refused = async (): Promise<never> => {
  throw new Error("the journal is read, never written")
}

export const activity = createViewResource<ActivityItem>(ACTIVITY, {
  name: "Journal",
  path: "/api/activity",
  icon: ScrollText,
  permissions: ["list", "read"],
  titleField: "sentence",
  repository: {
    getCollection: async (filter) => {
      const { readActivity } = await view()
      const { items, total } = await readActivity(filter)
      return {
        data: createResourceCollection({ id: "/api/activity", items, totalItems: total }),
      } as never
    },
    getItem: async ({ id }) => {
      const { drawn, rowOf } = await view()
      const found = drawn.get(id)
      if (!found) throw new Error("this event is no longer on the page")
      return { data: rowOf(found) }
    },
    createItem: refused,
    updateItem: refused,
    removeItem: refused,
  },
  views: {
    list: {
      description: "What happened in Ponos, newest first.",
      fullWidth: true,
      pageSize: 30,
      layouts: [
        layout.feed<ActivityItem>({
          label: "Journal",
          dateField: "at",
          titleField: "sentence",
          descriptionField: "summary",
          actorField: "who",
          typeField: "type",
          types,
          fullWidth: true,
        }),
      ],
      filters: formFilter,
      components: { top: Top },
    },
    read: { title: "Journal", components: { view: Open } },
  },
})

/** Where the journal is. */
export const activityHref = () =>
  generateLink({ scope: SCOPE, resourceId: ACTIVITY, resourceAction: ActionList.list })
