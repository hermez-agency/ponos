import * as React from "react"
import { useRouter } from "@tanstack/react-router"

import { addressWith } from "@/lib/address"
import { useLocation } from "@/lib/router"
import { hearDrawn, nodeButton, NOTHING, readDrawn, showAs, type Drawn } from "@/lib/workflow-package"
import { OPENED_NODE } from "@/resources/workflows"

/* What stands around react-resource-view's graph on the page of a workflow and on the one of an execution: the
 * node that is opened is in the address (`&node=<id>`), pushed as a schedule's panel is — a link opens it, Back
 * closes it — and it opens in the same window whether it was clicked on the graph or in a phone's list. */

/** The canvas fills the screen under the bar; what the page says below it has its room kept. */
export const CANVAS = "h-[max(24rem,calc(100dvh-var(--workflow-top,12rem)-var(--workflow-below,1.5rem)))]"

/** On the element the graph is drawn in; under a phone's window, the graph is not what was left for it. */
export const FRAME = "[&>[role=group]]:pb-0 data-in-window:[&_[data-type]]:invisible"

const said = (search: string, parameter: string) => new URLSearchParams(search).get(parameter) ?? ""

/**
 * Keeps the opened node and the address saying the same. Whichever moved is followed by the other: a node opened
 * is pushed, one gone to from it replaces it — not a step to go back through — and closing it is Back, or takes it
 * out of an address that came with it.
 */
function useOpenedInAddress(frame: React.RefObject<HTMLElement | null>, drawn: Drawn, shown: string, close: () => void) {
  const router = useRouter()
  const { history } = router
  const page = said(useLocation().searchStr, "view")
  // The browser's address, which is there at once, not the one the router draws after it: Back pressed in between
  // would be an address that never changed, and the window would stay.
  const asked = React.useSyncExternalStore(history.subscribe, () => said(history.location.search, OPENED_NODE))
  const last = React.useRef({ shown: "", asked: "" })
  const pushed = React.useRef(false)
  /** The node our own Back takes out of the address, until the browser has: that is not somebody asking. */
  const leaving = React.useRef("")
  const closer = React.useRef(close)
  React.useLayoutEffect(() => {
    closer.current = close
  })
  const { mode, order } = drawn
  React.useEffect(() => {
    const write = (node: string) => {
      const { pathname, search } = history.location
      if (!asked) pushed.current = true
      last.current = { shown, asked: node }
      const to = addressWith(pathname, search, { [OPENED_NODE]: node })
      void router.navigate({ to, replace: asked !== "", resetScroll: false })
    }
    // Once this has settled: a copy opened as its original closes, a phone's list left for the window.
    const timer = window.setTimeout(() => {
      // Another page's address already, whose page is being fetched: nothing of it is about this one.
      if (said(history.location.search, "view") !== page) return
      if (leaving.current && leaving.current === asked) return
      leaving.current = ""
      if (!asked) pushed.current = false
      const before = last.current
      if (shown !== before.shown) {
        last.current = { shown, asked }
        if (shown === asked) return
        if (shown || !pushed.current) return write(shown)
        pushed.current = false
        leaving.current = asked
        history.back()
      } else if (asked !== before.asked) {
        // Not drawn yet: asked again when it is.
        if (asked && asked !== shown && !mode) return
        last.current = { shown, asked }
        if (asked === shown) return
        if (!asked) return closer.current()
        const button = order.includes(asked) ? nodeButton(frame.current, asked) : null
        if (button) button.click()
        else write("")
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [shown, asked, page, mode, order, frame, router, history])
}

const same = (one: Drawn, other: Drawn) => JSON.stringify(one) === JSON.stringify(other)

export function useWorkflowFrame() {
  const frame = React.useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = React.useState(NOTHING)
  React.useLayoutEffect(() => {
    if (!frame.current) return
    const { current } = frame
    const read = () => setDrawn((held) => ((next) => (same(held, next) ? held : next))(readDrawn(current)))
    read()
    return hearDrawn(current, read)
  }, [])

  const [shown, setShown] = React.useState("")
  const closer = React.useRef<() => void>(() => {})
  useOpenedInAddress(frame, drawn, shown, () => closer.current())

  /* On a phone the package lists the steps, and opens one in place: the window it draws over the graph alone is
   * what a ticket opens in there too, the whole screen. So the graph is shown for as long as the window covers it. */
  const [isInWindow, setInWindow] = React.useState(false)
  const lastShown = React.useRef("")
  React.useLayoutEffect(() => {
    if (shown) lastShown.current = shown
    else if (isInWindow) {
      setInWindow(false)
      showAs(frame.current, "steps")
      requestAnimationFrame(() => nodeButton(frame.current, lastShown.current)?.focus())
    }
  }, [shown, isInWindow])

  const show = React.useCallback((id: string, close: () => void) => {
    closer.current = close
    setShown(id)
    return () => setShown((held) => (held === id ? "" : held))
  }, [])
  const inWindow = React.useCallback(() => {
    setInWindow(true)
    showAs(frame.current, "graph")
  }, [])
  const open = React.useCallback((id: string) => nodeButton(frame.current, id)?.click(), [])
  return { frame, drawn, show, inWindow, isInWindow, open }
}
