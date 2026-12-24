import * as React from "react"
import { CircleCheck } from "lucide-react"

import { cn } from "@/lib/utils"

/** One of a few, each a card: a radio group, with its arrows.
 *
 * One tab stop for the group — the chosen card, or the first — and the arrows
 * choose, as a native radio does. */
export function Choices<K extends string>({
  label,
  chosen,
  options,
  onChoose,
  testId,
  className,
}: {
  /** What is being chosen: the title over the cards. */
  label: string
  chosen: K | null
  options: { key: K; title: React.ReactNode; body?: React.ReactNode; above?: React.ReactNode }[]
  onChoose: (key: K) => void
  /** What each card's `data-testid` starts with. */
  testId: string
  className?: string
}) {
  const id = React.useId()
  const cards = React.useRef<(HTMLButtonElement | null)[]>([])
  const at = options.findIndex((option) => option.key === chosen)

  const move = (event: React.KeyboardEvent, index: number) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const next = (index + by + options.length) % options.length
    cards.current[next]?.focus()
    onChoose(options[next].key)
  }

  return (
    <section className="flex flex-col gap-3">
      <h3 id={id} className="text-base font-semibold">
        {label}
      </h3>
      <div role="radiogroup" aria-labelledby={id} className={cn("grid gap-4", className)}>
        {options.map((option, index) => {
          const on = option.key === chosen
          return (
            <button
              key={option.key}
              ref={(card) => {
                cards.current[index] = card
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (at < 0 && index === 0) ? 0 : -1}
              data-testid={`${testId}-${option.key}`}
              onClick={() => onChoose(option.key)}
              onKeyDown={(event) => move(event, index)}
              className={cn(
                "focus-visible:border-ring focus-visible:ring-ring/50 flex min-h-14 flex-col gap-3 rounded-xl border p-4 text-left outline-none transition-colors focus-visible:ring-3",
                on ? "border-primary bg-primary/5" : "hover:bg-muted/60"
              )}
            >
              {option.above}
              <span className="flex w-full items-center gap-3 text-base font-semibold">
                {option.title}
                {on ? <CircleCheck aria-hidden className="text-primary ml-auto size-5 shrink-0" /> : null}
              </span>
              {option.body ? (
                <span className="text-muted-foreground -mt-2 text-base leading-relaxed">{option.body}</span>
              ) : null}
            </button>
          )
        })}
      </div>
    </section>
  )
}
