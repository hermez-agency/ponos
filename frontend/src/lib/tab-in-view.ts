import * as React from "react"

/* The page's row of tabs, scrolled to the tab that is open.
 *
 * On a phone the row is wider than the screen, and the package leaves it at its
 * start: a page opened on its sixth tab — from a link, a search, a reload —
 * showed five others and none of them lit. Only the row moves, never the page
 * (`scrollIntoView` moves both). The row may be drawn a few frames after the
 * head that asks, so it is waited for, briefly.
 */
const FRAMES = 30

export function useTabInView(tab: string) {
  React.useEffect(() => {
    let frame = 0
    let left = FRAMES
    const look = () => {
      const open = document.querySelector<HTMLElement>('main [role="tablist"] [role="tab"][aria-selected="true"]')
      const row = open?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')
      if (open && row) {
        const at = open.getBoundingClientRect()
        const seen = row.getBoundingClientRect()
        row.scrollLeft += at.left + at.width / 2 - (seen.left + seen.width / 2)
      } else if ((left -= 1) > 0) frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [tab])
}
