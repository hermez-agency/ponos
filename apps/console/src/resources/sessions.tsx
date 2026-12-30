import * as React from "react"
import { MessagesSquare } from "lucide-react"
import { ActionList, type FormInterface } from "react-data-form"
import {
  createResourceCollection,
  createViewResource,
  generateLink,
  layout,
  open,
  type OpenFrameProps,
  type RowComponentPropsInterface,
  type TileComponentProps,
} from "react-resource-view"

import { listFilters } from "@/components/console/filter-bar"
import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import { SCOPE } from "@/lib/resource-view"
import type { ChatSession } from "@/lib/types"

/* The conversations, as a page of the menu: the list on the side, and beside it
 * as many conversations as the reader lays out — react-resource-view's `tiles`.
 *
 * A row is dragged onto a panel to open it there, onto a panel's edge to split
 * it, or clicked to open it in the first free panel. What a panel shows is the
 * console's own conversation (`ConsolePane`), each panel following its own
 * (`use-conversation.tsx`): two of them answer side by side, and a message
 * typed in one is said in that one alone. The layout is kept in the browser
 * (`persist: "storage"`), so the panels are where they were after a reload.
 *
 * The list is the server's, searched by it in the titles and, failing that,
 * in what was said (`q`). A session is started, renamed and deleted from here,
 * never as a form: they are the server's own gestures — `/api/chat/new`, the
 * row's menu — and the package only reads. */

export const SESSIONS = "sessions"

/** A conversation as the list holds it: the server's row, its title for the panels, and an IRI. */
export type SessionItem = ChatSession & {
  "@id": string
  "@type": string
  /** What the panel's header and tab say: the title, or that it has none yet. */
  name: string
}

export const sessionItem = (session: ChatSession): SessionItem => ({
  ...session,
  "@id": `/api/chat/sessions/${session.id}`,
  "@type": SESSIONS,
  name: session.title || t("Untitled conversation"),
})

/* The sessions started from this page and not said in yet. The server keeps a
 * conversation from its first message on, and lists it from then; until then
 * it is this page's, at the head of the list, so that it has a row — which is
 * what the package opens a panel from. */
const started = new Map<string, SessionItem>()

/** A session just started here: listed until the server lists it itself. */
export function keepStarted(item: SessionItem) {
  started.set(item.id, item)
}

/* Everything but the declaration is `sessions-page.tsx`, loaded when the page
 * is opened: the console's first load has a budget, and this is a page opened
 * now and then. */
const page = () => import("@/components/console/sessions-page")

const lazily = <Props extends object>(
  pick: (module: Awaited<ReturnType<typeof page>>) => React.ComponentType<Props>
) => {
  const Loaded = React.lazy(() => page().then((module) => ({ default: pick(module) })))
  return (props: Props) => (
    <React.Suspense fallback={null}>
      <Loaded {...props} />
    </React.Suspense>
  )
}

const Row = lazily<RowComponentPropsInterface>((module) => module.SessionRow)
const Tile = lazily<TileComponentProps<SessionItem>>((module) => module.SessionTile)
const Live = lazily<object>((module) => module.SessionsLive)
const Empty = lazily<object>((module) => module.NoSession)
const EmptyPanel = lazily<object>((module) => module.EmptyPanel)
const Start = lazily<OpenFrameProps>((module) => module.StartSession)

/* The search, in the address as `q`. */
const formFilter: FormInterface = {
  components: { formInputs: listFilters({ lead: "q", grow: true }) },
  inputs: {
    q: {
      label: "Search",
      get placeholder() {
        return t("Search the titles and what was said")
      },
    },
  },
}

/* Nothing is written through the package: see above. */
const refused = async (): Promise<never> => {
  throw new Error("the sessions are managed from their page")
}

export const sessions = createViewResource<SessionItem>(SESSIONS, {
  name: "Conversations",
  path: "/api/chat/sessions",
  icon: MessagesSquare,
  titleField: "name",
  // `create` for the header's button, which starts a session and opens it in a panel.
  permissions: ["list", "create"],
  repository: {
    getCollection: async (filter) => {
      const query = String(filter?.q ?? "").trim()
      const { sessions: rows } = await api.sessions(query)
      for (const row of rows) started.delete(row.id)
      // A search finds what was said, and nothing was in these.
      const items = [...(query ? [] : started.values()), ...rows.map(sessionItem)]
      return {
        data: createResourceCollection({ id: "/api/chat/sessions", items, totalItems: items.length }),
      } as never
    },
    getItem: refused,
    createItem: refused,
    updateItem: refused,
    removeItem: refused,
  },
  views: {
    list: {
      description: "Every conversation with your workspace. Open one to carry on where it stopped.",
      fullWidth: true,
      // The server answers every conversation at once: one page.
      pageSize: 1000,
      layouts: [
        layout.tiles<SessionItem>({
          label: "Panels",
          fullWidth: true,
          grid: "1x2",
          persist: "storage",
          action: Tile,
          components: { row: Row },
          emptyState: EmptyPanel,
        }),
      ],
      // The row opens the session in a panel, and its own menu renames or deletes it.
      rowActions: [],
      filters: formFilter,
      components: { top: Live, empty: Empty },
    },
    create: {
      title: "New conversation",
      buttonLabel: "New conversation",
      form: { inputs: {} },
      // No form: the frame starts the session, opens it in a panel and closes.
      open: open.custom({ type: "session-new", component: Start }),
    },
  },
})

/** Where the sessions are. */
export const sessionsHref = () =>
  generateLink({
    scope: SCOPE,
    resourceId: SESSIONS,
    resourceAction: ActionList.list,
  })
