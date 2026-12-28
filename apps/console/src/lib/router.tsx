import * as React from "react"
import { useLocation as useAddress, useRouter } from "@tanstack/react-router"
import { ActionList } from "react-data-form"
import { parseLink, type ViewResourceContextParams } from "react-resource-view"

/* The console's addresses.
 *
 * Everything the page shows is named in the query string: `/` is the one page
 * the server draws, and any other path is an address it does not have. So the board is `/?view=console/tickets/list`, a ticket is
 * `/?view=console/tickets/read/<id>`, one section of the settings is
 * `/?view=console/settings/read/config/notify` — the shape react-resource-view
 * writes in its `query` routing mode.
 *
 * TanStack Router holds the history, and `react-resource-view/tanstack` is how
 * the views reach it. One route, the root: the package resolves the address
 * into a resource itself, and a route tree would say the same thing twice. The
 * router itself is Start's: `src/router.tsx`.
 */

/* -- what an address means ------------------------------------------------ */

/* A pane that has since become a resource, and the address it is now at.
 *
 * `/?page=projects` and `/?page=schedules` were pages of their own before those
 * two were lists you open a record from, and `/?page=live` and `/?page=context`
 * were until the console moved onto the package's admin layout (the context has
 * since become a page of its own again, with tabs, which is where it leads); a link
 * somebody bookmarked or pasted into a chat has to keep landing on them rather
 * than on the board. The live page has since gone altogether — a session is
 * followed on its ticket, and the running tickets are on the board — so
 * `/?page=live` leads to the board. Written out rather than generated: this
 * module is what the resources address themselves through, and importing one
 * from here would be a circle.
 */
const MOVED: Record<string, string> = {
  projects: "/?view=console/projects/list",
  schedules: "/?view=console/schedules/list",
  live: "/?view=console/tickets/list",
  context: "/?view=console/context/read/context",
}

/* The form a project was edited in, alone or in a drawer over the list or over
 * its page. What it changed is changed in the project's settings, and a link
 * to it leads there. */
const PROJECT_FORM = /(?:^|\/)projects\/update\/([^/]+)$/

/** Where an old address now leads, if it is one. */
export function movedFrom(searchStr: string): string | undefined {
  const search = new URLSearchParams(searchStr)
  const project = PROJECT_FORM.exec(search.get("view") ?? "")?.[1]
  if (project) return `/?view=console/projects/read/${project}&tab=settings`
  return MOVED[search.get("page") ?? ""]
}

interface Address {
  pathname: string
  searchStr: string
}

/** The page an address is on, without what it says of it: its filters, its tab, the window open over it. */
export function pageAt(href: string): string {
  const { resourceId = "", resourceAction = ActionList.list, id = "" } = parseLink(href)
  return `${resourceId}:${resourceAction}:${String(id)}`
}

const addressed = (href: string): Address => {
  const at = href.indexOf("?")
  return at < 0 ? { pathname: href, searchStr: "" } : { pathname: href.slice(0, at), searchStr: href.slice(at) }
}

/* -- the page on screen while the next one is made ------------------------- */

/* A link followed lights up at once; its page comes after.
 *
 * The router says a new address to everything at the same time, and React then
 * drew the menu and the whole page in one go: on the desktop app a click
 * showed nothing for half a second. So the next page is made aside, while the
 * one on screen stays — and that one must not read the address of the next: a
 * board would drop its search, a list write its layout back over the page
 * being opened. Each page is told which it is, and to it the address stays the
 * last that was its own. The menu is told nothing, and follows the address.
 *
 * Only from a page to another, by a link. What changes the address of the page on screen —
 * a word searched, a tab, a window — is drawn as it comes.
 */
interface Shown {
  page: string
  /** The last address that was this page's. */
  last: Address
  /** The last address looked at, its own or not. */
  seen?: Address
}

/* Read by every card of a board at each address: worked out once for all of them. */
function lastOf(shown: Shown, address: Address): Address {
  if (address !== shown.seen) {
    shown.seen = address
    if (pageAt(address.pathname + address.searchStr) === shown.page) shown.last = address
  }
  return shown.last
}

export const ShownPage = React.createContext<Shown | null>(null)

/** The address, as the page this is drawn in knows it. */
export function useLocation(): Address
export function useLocation<T>(select: (address: Address) => T): T
export function useLocation<T>(select?: (address: Address) => T) {
  const shown = React.use(ShownPage)
  return useAddress({
    select: (address: Address) => {
      const known = shown ? lastOf(shown, address) : address
      return select ? select(known) : known
    },
  })
}

/** The address, as the resource it names. */
export function useRoute(): { params: ViewResourceContextParams; moved?: string } {
  const { pathname, searchStr } = useLocation()
  return React.useMemo(
    () => ({ params: parseLink(pathname + searchStr), moved: movedFrom(searchStr) }),
    [pathname, searchStr]
  )
}

/** The page to draw, a moment behind the address when it is another one: for the console, which draws it. */
export function useShownPage(): { params: ViewResourceContextParams; shown: Shown } {
  const address = useAddress({ select: ({ pathname, searchStr }): string => pathname + searchStr })
  const late = React.useDeferredValue(address)
  const walked = useWalked()
  const here = walked.current || pageAt(address) === pageAt(late) ? address : late
  const page = pageAt(here)
  const params = React.useMemo(() => parseLink(here), [here])
  // One per page, whatever its address becomes: what reads it is drawn again for the address alone.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = React.useMemo<Shown>(() => ({ page, last: addressed(here) }), [page])
  // A page opened by a link starts at its top, and the one before it does not
  // move: the router would scroll as the address changes, before the page does
  // (see `CarryingLink`).
  const drawn = React.useRef(page)
  React.useLayoutEffect(() => {
    if (drawn.current === page) return
    drawn.current = page
    if (!walked.current) window.scrollTo({ top: 0, behavior: "instant" })
  }, [page, walked])
  return { params, shown }
}

/* Whether the address was last changed by going back or forward. That page is
 * drawn at once: the browser puts it back where it was scrolled to as the
 * address changes, and would do it on the page before, which may be shorter. */
function useWalked() {
  const { history } = useRouter()
  const walked = React.useRef(false)
  React.useLayoutEffect(
    () => history.subscribe(({ action }) => (walked.current = action.type !== "PUSH" && action.type !== "REPLACE")),
    [history]
  )
  return walked
}
