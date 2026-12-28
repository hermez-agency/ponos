import * as React from "react"
import { useRouter } from "@tanstack/react-router"
import { ActionList } from "react-data-form"
import {
  ScopeProvider,
  ViewResourceContextProvider,
  findResource,
  useNavigate,
  useResolvedViewParams,
  useScopeContext,
  type ViewResourceContextParams,
} from "react-resource-view"

import { UpdateNotice } from "@/components/console/install-app"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ConsoleProvider, useConsole } from "@/hooks/use-console"
import { useBoardWith } from "@/lib/board-store"
import { useLanguage } from "@/lib/i18n"
import { ticketNamed } from "@/lib/ticket-reference"
import { SCOPE } from "@/lib/resource-view"
import { ShownPage, useRoute, useShownPage } from "@/lib/router"
import { canAct } from "@/lib/role"
import { scopes } from "@/resources/scope"
import { CONTEXT, contextHref, VAULT_TAB } from "@/resources/context"
import { PROJECTS, projectsHeld } from "@/resources/projects"
import { SESSIONS, sessionsHref } from "@/resources/sessions"
import { SETTINGS, settingsHref } from "@/resources/settings"
import { TICKETS, boardHref, ticketHref, ticketsHeld } from "@/resources/tickets"
import { WORKFLOW_RUNS, workflowsHref } from "@/resources/workflows"

/* The shape of the page.
 *
 * react-resource-view's admin layout: a menu down the left built from the
 * scope, a bar over the page, a bottom navigation on a phone. Every page is a
 * resource of that scope — the board, a ticket, the projects, the
 * schedules, the settings — so what the address names is handed to the
 * package, which draws the matching view inside the layout the scope declares.
 *
 * One thing stays outside it: the conversation, a drawer opened by the bubble
 * in the bottom corner at every width. The page keeps its width until you ask
 * for it, and a trip through the menu does not close it.
 */

/** Leads elsewhere, once: the page it stands for stays until the one it leads to is made. */
function Redirect({ to }: { to: string }) {
  const navigate = useNavigate()
  const latest = React.useRef(navigate)
  latest.current = navigate
  React.useLayoutEffect(() => void latest.current({ to, replace: true }), [to])
  return null
}

const ACTIONS = new Set<string>(Object.values(ActionList))

/** The page the address names, drawn in the scope's layout. */
function Page({ params }: { params: ViewResourceContextParams }) {
  const language = useLanguage()
  const scope = useScopeContext()?.scope
  const action =
    params.resourceAction && ACTIONS.has(params.resourceAction)
      ? params.resourceAction
      : ActionList.list
  const resourceId = params.resourceId ?? TICKETS
  const resource = findResource({ scope: SCOPE, resourceId })
  const resolved = useResolvedViewParams({ ...params, resource, resourceAction: action })
  // The two lists gone to and fro between open on what the console already holds,
  // rather than on an empty page first: read once, as the page's context is born.
  const held =
    action !== ActionList.list ? undefined : resourceId === TICKETS ? ticketsHeld : resourceId === PROJECTS ? projectsHeld : undefined
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = React.useMemo(() => held?.(resolved.filter), [held, language])
  // An address naming a page this console does not have lands on the board,
  // rather than on an error thrown from inside the package — the live page's
  // `/?view=console/live/list` among them, now that sessions are read on their
  // tickets, and the statistics' `/?view=console/statistics/list`, now that
  // they are drawn at the top of the dashboard.
  if (!resource) return <Redirect to={boardHref()} />
  // The settings are one file, so they have no list: the package still links
  // to one — the breadcrumb in the bar does — and a list asked for is the file.
  if (resourceId === SETTINGS && action === ActionList.list)
    return <Redirect to={settingsHref()} />
  // The vault was a tab of the settings: it is a tab of the context now, and an
  // address written before leads there. The context is one page too, so its
  // list is the page.
  if (resourceId === SETTINGS && params.subResource === VAULT_TAB)
    return <Redirect to={contextHref(VAULT_TAB)} />
  if (resourceId === CONTEXT && action === ActionList.list)
    return <Redirect to={contextHref()} />
  // An execution is read from its workflow: they have no list of their own.
  if (resourceId === WORKFLOW_RUNS && action !== ActionList.read)
    return <Redirect to={workflowsHref()} />
  // The sessions the other way round: a list now, whose page draws it, and
  // the one record they used to be read as is a bookmarked address that leads
  // there.
  if (resourceId === SESSIONS && action !== ActionList.list)
    return <Redirect to={sessionsHref()} />
  return (
    // The language is part of the key: what the package draws — the view's
    // name, a column header, the words on a form — it reads from the
    // dictionary as it builds, not as it renders. The resource, the action and
    // the id are in it too, because the context resolves them once.
    <ViewResourceContextProvider
      key={`${language}:${resourceId}:${action}:${String(resolved.id ?? "")}`}
      decoratorComponent={scope?.decoratorComponent}
      {...resolved}
      data={data}
    />
  )
}

/* The address says which ticket is open — its page, or the window over a list,
 * which the address names under that list; the board says what it is, so the
 * discussion loads while the page is still being read.
 *
 * A component of its own, drawing nothing: opening a ticket changes the
 * console's `ticket`, and a `Console` that read it drew the whole page again —
 * every card of the board — on opening, on closing and when the stream moved
 * the board. Here only this is drawn again. */
const ticketOf = (opened?: ViewResourceContextParams): string | null =>
  opened &&
  (opened.resourceId ?? TICKETS) === TICKETS &&
  opened.resourceAction === ActionList.read &&
  opened.id
    ? String(opened.id)
    : null

function OpenTicket({ params }: { params: ViewResourceContextParams }) {
  const { openTicket, closeTicket } = useConsole()

  const ticketId = ticketOf(params) ?? ticketOf(params.childViewResource)
  // The open ticket alone, the same object until it changes: the other moves
  // of the board are nothing to this, which used to be drawn again at each.
  // The address may name it by its public id (`PON-142`): then it is rewritten
  // with the ticket's own id, which is what the rest of the console keys it by.
  const known = useBoardWith((board) => (ticketId ? ticketNamed(board.tickets, ticketId) : undefined))
  const router = useRouter()
  React.useEffect(() => {
    if (!ticketId) {
      closeTicket()
      return
    }
    if (!known) return
    if (known.id !== ticketId) router.history.replace(ticketHref(known.id))
    else openTicket(known)
  }, [ticketId, known, openTicket, closeTicket, router])

  return null
}

/* All three wait for a key, a button or an address, so none is in the first
 * load, which has a budget: they are fetched once the page is up. */
const TalkDrawer = React.lazy(() =>
  import("@/components/console/talk-drawer").then((module) => ({ default: module.TalkDrawer }))
)
const CommandPalette = React.lazy(() =>
  import("@/components/console/command-palette").then((module) => ({ default: module.CommandPalette }))
)
const TicketSeries = React.lazy(() =>
  import("@/components/console/ticket-series").then((module) => ({ default: module.TicketSeries }))
)

/** The page the address names, and what is drawn over every one of them. Inside a router. */
export function Console() {
  const { params, moved } = useRoute()
  const { params: drawn, shown } = useShownPage()

  // The same page, not drawn again, while the address already names the next.
  const page = React.useMemo(
    () => (
      <ScopeProvider scopeName={SCOPE} configScope={scopes}>
        <ShownPage value={shown}>
          <Page params={drawn} />
        </ShownPage>
      </ScopeProvider>
    ),
    [drawn, shown]
  )

  if (moved) return <Redirect to={moved} />

  return (
    <>
      <OpenTicket params={params} />
      <React.Suspense fallback={null}>{page}</React.Suspense>

      {/* Over everything, at every width: the conversation is never a page you
          navigate to and lose your place for. */}
      <React.Suspense fallback={null}>
        {/* The conversation runs Claude on this machine: a reader is not offered it. */}
        {canAct() ? <TalkDrawer /> : null}
        {/* Ctrl+K, from every page: inside the router, which its links go through. */}
        <CommandPalette />
      </React.Suspense>
      {/* `?series=blocked`, over whatever page: the blocked tickets, one after
          another. A boundary of its own: the palette and the drawer listen for
          their keys as soon as they are there, not once this has loaded too. */}
      <React.Suspense fallback={null}>
        <TicketSeries />
      </React.Suspense>
    </>
  )
}

/** What stands around the pages, whichever router holds them. */
export default function App({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <ConsoleProvider>
        {children}
        <Toaster />
        <UpdateNotice />
      </ConsoleProvider>
    </TooltipProvider>
  )
}
