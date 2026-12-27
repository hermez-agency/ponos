import * as React from "react"
import { useRouter } from "@tanstack/react-router"

/* A conversation of the Conversations page over the whole window.
 *
 * The panel is not moved nor drawn again elsewhere: that would start its
 * conversation over, and lose what is being typed, recorded or attached. The
 * package's own panel (`[data-tile]`) is given an attribute, `index.css` lays it
 * over the page, and taking the attribute back puts it where it was. Not the
 * browser's Fullscreen API: an iPhone has none for a part of a page.
 *
 * Being in full screen is an entry of the history, at the same address, so that
 * a phone's back button leaves it and stays on the conversation. */

const MARK = "chatFull"
/** What says so on the panel, and on the page under it. */
const PANEL = "data-chat-full"
const PAGE = "data-chat-full-page"

const marked = (): unknown => (window.history.state as Record<string, unknown> | null)?.[MARK]

/** What Escape closes before the full screen: a window, a menu, a list, the edit of a waiting message. */
const OPEN = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]"

/** Everything beside the panel, out of the keyboard's and the screen readers' reach; gives back what undoes it. */
function setAside(panel: Element): () => void {
  const aside: Element[] = []
  for (let at = panel; at.parentElement && at.parentElement !== document.body; at = at.parentElement)
    for (const other of at.parentElement.children) {
      // What is said to the person — the toasts — is still said.
      if (other === at || other.hasAttribute("inert") || other.matches("section[aria-live]")) continue
      other.setAttribute("inert", "")
      aside.push(other)
    }
  return () => aside.forEach((other) => other.removeAttribute("inert"))
}

/* The panel is as tall as what is seen of the window: a phone's keyboard covers
 * the page without making it shorter, and the message field would be under it.
 * Left alone while the page is zoomed, where what is seen is a part of it. */
function followTheKeyboard(panel: HTMLElement): () => void {
  const seen = window.visualViewport
  if (!seen) return () => {}
  const fit = () => {
    if (seen.scale > 1.01) return
    panel.style.setProperty("--chat-top", `${seen.offsetTop}px`)
    panel.style.setProperty("--chat-height", `${seen.height}px`)
  }
  fit()
  seen.addEventListener("resize", fit)
  seen.addEventListener("scroll", fit)
  return () => {
    seen.removeEventListener("resize", fit)
    seen.removeEventListener("scroll", fit)
    panel.style.removeProperty("--chat-top")
    panel.style.removeProperty("--chat-height")
  }
}

/* The message being read, and how far into it: lines wrap elsewhere at another
 * width, so the distance scrolled says nothing. At the end of the conversation
 * there is nothing to hold, the list follows its end by itself. */
function heldPlace(panel: Element): () => void {
  const log = panel.querySelector("[role=log]")
  if (!log || log.scrollHeight - log.scrollTop - log.clientHeight <= 48) return () => {}
  const top = log.getBoundingClientRect().top
  const read = [...(log.firstElementChild?.children ?? [])].find((one) => one.getBoundingClientRect().bottom > top)
  if (!read) return () => {}
  const box = read.getBoundingClientRect()
  const into = box.top < top ? (top - box.top) / box.height : 0
  const under = Math.max(0, box.top - top)
  return () => {
    const now = read.getBoundingClientRect()
    log.scrollTop += now.top + into * now.height - under - log.getBoundingClientRect().top
  }
}

/** Whether the panel `inside` is in is over the whole window, and the button's gesture. */
export function useFullChat(inside: React.RefObject<HTMLElement | null>): { full: boolean; toggle: () => void } {
  const id = React.useId()
  const router = useRouter()
  const [full, setFull] = React.useState(false)

  const leave = React.useCallback(() => {
    setFull(false)
    // Its entry goes with it, unless something else was opened since.
    if (marked() === id) window.history.back()
  }, [id])
  const toggle = () => {
    if (full) return leave()
    setFull(true)
    router.history.push(router.history.location.href, { [MARK]: id })
  }

  React.useEffect(() => {
    const moved = () => setFull(marked() === id)
    window.addEventListener("popstate", moved)
    return () => window.removeEventListener("popstate", moved)
  }, [id])

  /* Escape leaves, before the message bar hears it: there it stops the answer or
   * throws a recording away, and leaving loses neither. The bar listens on the
   * window too, and the first to listen is the first to hear — hence a listener
   * there from the start, set before the bar's (a layout effect), not once full. */
  const latest = React.useRef({ full, leave })
  React.useLayoutEffect(() => {
    latest.current = { full, leave }
  })
  React.useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || !latest.current.full) return
      if (document.querySelector(OPEN)) return
      if (event.target instanceof Element && event.target.closest("[data-slot=queued]")) return
      event.preventDefault()
      event.stopImmediatePropagation()
      latest.current.leave()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])

  React.useLayoutEffect(() => {
    const panel = inside.current?.closest<HTMLElement>("[data-tile]")
    if (!full || !panel) return
    let frame = 0
    /* Twice: a message out of sight is laid out as it comes near, a frame later. */
    const change = (apply: () => void) => {
      cancelAnimationFrame(frame)
      const back = heldPlace(panel)
      apply()
      back()
      frame = requestAnimationFrame(back)
    }
    let undo: (() => void)[] = []
    change(() => {
      panel.setAttribute(PANEL, "")
      document.documentElement.setAttribute(PAGE, "")
      undo = [setAside(panel), followTheKeyboard(panel)]
    })
    return () =>
      change(() => {
        panel.removeAttribute(PANEL)
        document.documentElement.removeAttribute(PAGE)
        undo.forEach((one) => one())
      })
  }, [full, inside])

  // The panel closed while full — its conversation deleted: its entry goes too.
  React.useEffect(
    () => () => {
      if (latest.current.full && marked() === id) window.history.back()
    },
    [id]
  )

  return { full, toggle }
}
