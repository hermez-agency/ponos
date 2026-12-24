import * as React from "react"
import { useCurrentViewResourceContext } from "react-resource-view"

/* The layout somebody picked on purpose for a project's tickets, kept with the
 * browser.
 *
 * `layoutOf` (`resource-view.ts`) remembers the one a list was last drawn in,
 * which includes the one it opened on by itself. A default that depends on the
 * screen — a phone opens a project's tickets as a list — must give way to a
 * choice and only to a choice: this is the one written when a tab is clicked.
 * Read and written from the project's page and its head, both behind a
 * `lazy()`, so none of it is in the first load. With storage off, there is no
 * choice to keep, and the default stays. */
const PICKED = "ponos-layout-picked:"

/** The layout somebody picked on purpose for this list, if anybody did. */
export function pickedLayout(resourceId: string): string | undefined {
  try {
    return localStorage.getItem(PICKED + resourceId) || undefined
  } catch {
    return undefined
  }
}

/** Keep, as a choice, any layout other than the one the list opened on. */
export function useKeepPickedLayout(resourceId: string): void {
  const { viewVariant } = useCurrentViewResourceContext()
  const opened = React.useRef(viewVariant)
  React.useEffect(() => {
    opened.current ??= viewVariant
    if (!viewVariant || viewVariant === opened.current) return
    try {
      localStorage.setItem(PICKED + resourceId, viewVariant)
    } catch {
      // Storage off: nothing is kept.
    }
  }, [resourceId, viewVariant])
}
