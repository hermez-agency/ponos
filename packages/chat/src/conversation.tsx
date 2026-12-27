import * as React from "react"
import { ArrowDown } from "lucide-react"

import { useWords } from "./provider.tsx"
import { Button } from "./ui/button.tsx"
import { cn } from "./ui/cn.ts"

/** Under this many pixels from the bottom of the list, it is being followed. */
const STICK_THRESHOLD = 48

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/* The messages of a conversation — Brand Assets' `chat-conversation`, its words
 * the application's. It follows the bottom as long as you have not scrolled up (a
 * stream makes it grow), and offers a way back to the last message otherwise.
 * The messages are its children; the message bar goes under it.
 *
 * The list is a world apart (`contain: strict`): what changes in it is laid out
 * and painted there, and what changes elsewhere — the bar under it — never
 * lays it out again. Its height is its flex share, never its contents'. A
 * screen reader hears what is added, not each word of a streamed answer. */
function ChatConversation({
  children,
  empty,
  className,
}: {
  children?: React.ReactNode
  /** What is shown when there is no message. */
  empty?: React.ReactNode
  className?: string | undefined
}) {
  const words = useWords().conversation
  const scroller = React.useRef<HTMLDivElement>(null)
  const content = React.useRef<HTMLDivElement>(null)
  const stuck = React.useRef(true)
  const [atBottom, setAtBottom] = React.useState(true)

  const toBottom = React.useCallback((smooth: boolean) => {
    const element = scroller.current
    if (element)
      element.scrollTo({
        top: element.scrollHeight,
        behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
      })
  }, [])

  React.useEffect(() => {
    const list = scroller.current
    const element = content.current
    if (!list || !element || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      if (stuck.current) toBottom(false)
    })
    observer.observe(element)
    // The list itself, too: made shorter — a keyboard, a panel put back — its end would go out of sight.
    observer.observe(list)
    return () => observer.disconnect()
  }, [toBottom])

  /* Only the way up lets go of the bottom. A message out of sight is not laid
   * out, so what it grew by while you read above is only known once it comes
   * into view — halfway down the smooth scroll of « Last message », which would
   * otherwise stop short and stop following. */
  const lastTop = React.useRef(0)
  function onScroll() {
    const element = scroller.current
    if (!element) return
    const near = element.scrollHeight - element.scrollTop - element.clientHeight <= STICK_THRESHOLD
    if (near || element.scrollTop < lastTop.current) stuck.current = near
    lastTop.current = element.scrollTop
    setAtBottom(near)
  }

  const hasMessages = React.Children.toArray(children).length > 0

  return (
    <div data-slot="chat-conversation" className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
      <div
        ref={scroller}
        role="log"
        tabIndex={0}
        aria-label={words.label}
        aria-live="polite"
        aria-relevant="additions"
        onScroll={onScroll}
        className="focus-visible:ring-ring/30 flex-1 overflow-y-auto outline-none contain-strict focus-visible:ring-3"
      >
        <div ref={content} className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6 px-4 py-6">
          {hasMessages ? children : empty}
        </div>
      </div>
      {!atBottom && (
        <Button
          variant="outline"
          size="sm"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-md"
          onClick={() => {
            stuck.current = true
            toBottom(true)
          }}
        >
          <ArrowDown />
          {words.last}
        </Button>
      )}
    </div>
  )
}

export { ChatConversation }
