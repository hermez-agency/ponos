import * as React from "react"
import type { UIMessage } from "@tanstack/ai-react"

import { stepTitle } from "@/components/chat/chat-parts"
import type { ChatPart } from "@/components/chat/chat-types"
import { useT } from "@/lib/i18n"
import { brief, stopwatch } from "@/lib/worktime"

import { Robot } from "./robot"

/* Ponos at work, while a turn runs: what streams is above it — and here how
 * long it has been at it, and the step it is on.
 *
 * The clock is this component's own state: its tick draws this line and
 * nothing else, never the conversation over it. It counts from the message
 * that started the turn when the page knows it (a conversation reopened
 * mid-turn), else from when this line appeared. Under `prefers-reduced-motion`
 * it does not run second by second: it says the minutes, a few times a minute. */
export const Working = React.memo(function Working({
  stopping,
  since,
  step,
}: {
  stopping: boolean
  since?: number
  step?: string
}) {
  const t = useT()
  const [shown] = React.useState(() => Date.now())
  const from = since !== undefined && since <= shown ? since : shown
  const still = useReducedMotion()
  const now = useNow(still ? 15_000 : 1_000)
  const seconds = Math.max(0, (now - from) / 1000)
  const spent = still ? brief(seconds) : null
  return (
    <div data-slot="working" className="text-muted-foreground flex items-center gap-2 text-sm">
      <Robot state="thinking" size={36} className="shrink-0" />
      <span role="status" className="flex min-w-0 items-baseline gap-1.5">
        <span className="shrink-0">{stopping ? t("stopping…") : t("Ponos is working…")}</span>
        {step && !stopping ? (
          <span data-slot="working-step" className="truncate">
            · {t(step)}
          </span>
        ) : null}
      </span>
      {/* Out of what a screen reader announces: it would say it every second. */}
      <span data-slot="working-clock" aria-hidden className="ml-auto shrink-0 font-mono text-xs tabular-nums">
        {spent ? t(spent.key, spent.params) : stopwatch(seconds)}
      </span>
    </div>
  )
})

/** The time now, read again every `every` ms — by the component that asks, and only it. */
function useNow(every: number): number {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), every)
    return () => window.clearInterval(timer)
  }, [every])
  return now
}

/** Whether the reader asked for less motion, kept up to date if they change it. */
function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)"
  return React.useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(query)
      media.addEventListener?.("change", changed)
      return () => media.removeEventListener?.("change", changed)
    },
    () => window.matchMedia(query).matches,
    () => false
  )
}

/* Where the turn under way is: since when it runs — the message that started
 * it, when that is the last one asked — and the step it is on, in the plain
 * words its folded line wears. A tool called and not yet answered is the step;
 * a thought still arriving is thinking. Nothing when the answer is words. */
export function underWay(messages: ReadonlyArray<UIMessage>): { since?: number; step?: string } {
  const last = messages[messages.length - 1]
  const asked = last?.role === "user" ? last : messages[messages.length - 2]
  const at = asked?.role === "user" && asked.createdAt ? new Date(asked.createdAt).getTime() : NaN
  const since = Number.isFinite(at) ? at : undefined
  if (last?.role !== "assistant") return { since }
  const parts = last.parts as unknown as ReadonlyArray<ChatPart>
  const answered = new Set(parts.flatMap((part) => (part.type === "tool-result" ? [part.toolCallId] : [])))
  const final = parts[parts.length - 1]
  if (final?.type === "thinking") return { since, step: "Thinking…" }
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index]
    if (part.type === "text" && part.content.trim()) break
    if (part.type === "tool-call" && !answered.has(part.id)) return { since, step: stepTitle(part).title }
  }
  return { since }
}
