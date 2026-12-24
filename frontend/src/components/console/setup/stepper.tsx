import { ChevronDown, Circle, CircleAlert, CircleCheck, CircleDot } from "lucide-react"
import * as React from "react"

import { Progress } from "@/components/ui/progress"
import { useT } from "@/lib/i18n"
import { NEEDS, optional, STEPS, type StepHealth, type StepKey } from "@/lib/setup"
import { cn } from "@/lib/utils"

export const TITLES: Record<StepKey, string> = {
  language: "Language and appearance",
  access: "Access",
  provider: "Claude provider",
  github: "GitHub",
  project: "First project",
  context: "Your context",
  channels: "Channels",
  demo: "First ticket",
  summary: "Summary",
}

/** What a step says of itself under its name: done, wrong, or whether it can wait. */
function standing(step: StepKey, mark: StepHealth | undefined): string {
  if (mark === "ok") return "Done"
  if (mark === "error") return "Error"
  if (step === "summary") return ""
  if (optional(step)) return "Optional"
  return NEEDS[step] ? "To do" : ""
}

interface Steps {
  current: StepKey
  /** Which steps a click may open. */
  reachable: (step: StepKey) => boolean
  marks: Partial<Record<StepKey, StepHealth>>
  onStep: (step: StepKey) => void
}

/** The steps, one under the other: their name, and where each stands.
 *
 * The account stays in the list once the console is claimed, done and with
 * nothing to press: the number of a step does not change halfway through. */
function List({ current, reachable, marks, onStep }: Steps) {
  const t = useT()
  return (
    <ol className="flex flex-col gap-1" aria-label={t("Steps")}>
      {STEPS.map((step) => {
        const here = step === current
        const mark = marks[step]
        const said = standing(step, mark)
        const wrong = mark === "error" || (mark === "missing" && !optional(step))
        const Icon = mark === "ok" ? CircleCheck : wrong ? CircleAlert : here ? CircleDot : Circle
        const row = (
          <>
            <Icon
              aria-hidden
              className={cn(
                "mt-0.5 size-5 shrink-0",
                mark === "ok"
                  ? "text-success"
                  : mark === "error"
                    ? "text-destructive"
                    : wrong
                      ? "text-warning"
                      : here
                        ? "text-primary"
                        : "text-muted-foreground"
              )}
            />
            <span className="flex min-w-0 flex-col">
              <span className={cn("text-base", here ? "font-semibold" : "font-medium")}>{t(TITLES[step])}</span>
              {said ? <span className="text-muted-foreground text-sm">{t(said)}</span> : null}
            </span>
          </>
        )
        const shape = "flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2 text-left"
        return (
          <li key={step}>
            {here || reachable(step) ? (
              <button
                type="button"
                aria-current={here ? "step" : undefined}
                data-state={mark}
                onClick={() => (here ? undefined : onStep(step))}
                className={cn(
                  shape,
                  "focus-visible:ring-ring/50 outline-none transition-colors focus-visible:ring-3",
                  here ? "bg-muted cursor-default" : "hover:bg-muted/60"
                )}
              >
                {row}
              </button>
            ) : (
              <div data-state={mark} className={shape}>
                {row}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Where somebody is: the list at the side of a wide page, and on a phone one
 * line and a thin bar, which unfold into the same list. */
export function Stepper(steps: Steps) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  const at = STEPS.indexOf(steps.current) + 1
  const place = t("Step {{at}} of {{total}}", { at: String(at), total: String(STEPS.length) })
  return (
    <>
      <div className="hidden lg:block">
        <List {...steps} />
      </div>
      <div className="lg:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-base outline-none focus-visible:ring-3"
        >
          <span className="font-semibold">{place}</span>
          <span className="text-muted-foreground min-w-0 flex-1 truncate">{t(TITLES[steps.current])}</span>
          <ChevronDown
            aria-hidden
            className={cn("text-muted-foreground size-5 transition-transform motion-reduce:transition-none", open && "rotate-180")}
          />
        </button>
        <Progress value={(at / STEPS.length) * 100} aria-label={place} className="h-1 [&>div]:motion-reduce:transition-none" />
        <div id={id} hidden={!open} className="pt-3">
          <List
            {...steps}
            onStep={(step) => {
              setOpen(false)
              steps.onStep(step)
            }}
          />
        </div>
      </div>
    </>
  )
}
