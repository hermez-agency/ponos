import * as React from "react"

/* What closes a window on Escape and what must not, and where the keyboard goes as it opens.
 *
 * Base UI knows which layer is on top through React's tree: a menu in a dialog
 * takes Escape before the dialog does. Two windows drawn by two parts of the
 * console are strangers to it — the drawer of the conversation, or the command
 * palette, over a ticket's window — and each would answer the same key: one
 * press closed both. The one on top is the last on the page, since a window is
 * added to the end of `<body>` as it opens.
 *
 * And a key somebody already used is not the window's: Escape that stops a
 * turn, or throws a recording away, is caught before it gets here
 * (`use-stop-on-escape.ts`), and says so with `preventDefault`. */

type ChangeDetails = { reason: string; event: Event; cancel: () => void; allowPropagation: () => void }

/** Every window that would take Escape for itself. */
const WINDOWS = "[role=dialog][data-open], [role=alertdialog][data-open]"

function covered(id: string): boolean {
  const popup = document.querySelector(`[data-layer="${id}"]`)
  if (!popup) return false
  // A panel beside the page (`role="complementary"`) is under any window, whichever came first:
  // both are there at once when the address names both.
  const beside = !popup.matches(WINDOWS)
  return [...document.querySelectorAll(WINDOWS)].some(
    (other) => beside || Boolean(popup.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)
  )
}

/** What the keyboard can reach, in the order of the page. */
const REACHABLE =
  "a[href], button, input, select, textarea, summary, iframe, [contenteditable=true], [tabindex]"

type InitialFocus =
  | boolean
  | React.RefObject<HTMLElement | null>
  | ((openType: never) => boolean | HTMLElement | null | void)
  | undefined

/**
 * Base UI's `initialFocus`, given the moment the popup is there.
 *
 * Its own waits for the next frame, and a letter typed before it goes to the
 * page underneath: the palette opened with Ctrl+K and typed into lost its first
 * ones. What is asked for is the same — an element, or `true` for the first the
 * keyboard reaches, on a phone too, where Base UI would take the popup itself.
 */
export function focusAtOnce(id: string, asked: InitialFocus) {
  if (asked === false) return false
  return () => {
    const popup = document.querySelector<HTMLElement>(`[data-layer="${id}"]`)
    if (!popup || popup.contains(document.activeElement)) return false
    const wanted = typeof asked === "function" ? asked("" as never) : typeof asked === "object" ? asked.current : asked
    if (wanted === false || wanted === undefined) return false
    const target =
      wanted instanceof HTMLElement
        ? wanted
        : ([...popup.querySelectorAll<HTMLElement>(REACHABLE)].find(
            (one) => one.tabIndex >= 0 && !one.matches(":disabled") && one.checkVisibility?.() !== false
          ) ?? popup)
    target.focus({ preventScroll: target === popup })
    return false
  }
}

/**
 * An arrow pressed in a window goes on to the page, as any key does.
 *
 * Base UI stops the arrows, Home and End at the window's edge; the panel of a
 * schedule walks its list with them, from a listener on the document.
 */
export function letKeysThrough<E extends { key: string; preventBaseUIHandler: () => void }>(
  onKeyDown?: (event: E) => void
) {
  return (event: E) => {
    // Those only: Escape is the window's, which has to hear it.
    if (/^(Arrow|Home$|End$)/.test(event.key)) event.preventBaseUIHandler()
    onKeyDown?.(event)
  }
}

/** The window a popup belongs to: its `data-layer`, and whether it holds the page under it. */
export const LayerContext = React.createContext<{ id: string; modal: boolean }>({ id: "", modal: true })

/** `id` for the popup's `data-layer`, and `onOpenChange` once an Escape that is not this window's is set aside. */
export function useLayer<Details extends ChangeDetails>(
  onOpenChange: ((open: boolean, details: Details) => void) | undefined
) {
  const id = React.useId()
  const change = (open: boolean, details: Details) => {
    if (!open && details.reason === "escape-key" && (details.event.defaultPrevented || covered(id))) {
      details.cancel()
      // The window it is for listens on the document.
      details.allowPropagation()
    } else onOpenChange?.(open, details)
  }
  return { id, change }
}
