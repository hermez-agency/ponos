import * as React from "react"
import { useLocation } from "@tanstack/react-router"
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

/** The address bar, as the resource it names. */
export function useRoute(): { params: ViewResourceContextParams; moved?: string } {
  const { pathname, searchStr } = useLocation()
  return React.useMemo(
    () => ({ params: parseLink(pathname + searchStr), moved: movedFrom(searchStr) }),
    [pathname, searchStr]
  )
}
