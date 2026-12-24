import { useFormContext, type InputControllerComponentInterface, type ValueOptionInterface } from "react-data-form"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EFFORTS, effortChoice, effortNote } from "@/lib/effort"
import { useFrench, useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/* How hard a session thinks, chosen beside its model: the same list in a new
 * ticket's form, a recurrence's and a ticket's settings.
 *
 * Every level is offered whatever the model: Claude Code settles by itself one
 * the model does not take, and no session fails for it. What it will do is said
 * under the choice (`EffortNote`) rather than by a level taken away. */

/* Its words in French, fetched once one is drawn: see `effort-french.ts`. */
export const effortWords = () => import("@/lib/effort-french").then((module) => module.EFFORT_FRENCH)

// The list takes no empty value of its own.
const DEFAULT = "default"

export function EffortSelect({
  value,
  levels,
  onChange,
  id,
  label,
  className,
  slot,
}: {
  value: string
  /** The levels offered, without the empty one, which always comes first. */
  levels: string[]
  onChange: (level: string) => void
  id?: string
  label?: string
  className?: string
  slot?: string
}) {
  const t = useT()
  useFrench(effortWords)
  return (
    <Select
      value={value || DEFAULT}
      items={["", ...levels].map((level) => ({ value: level || DEFAULT, label: t(effortChoice(level)) }))}
      onValueChange={(next) => onChange(next === DEFAULT ? "" : next)}
    >
      <SelectTrigger id={id} size="sm" className={className} aria-label={label} data-slot={slot ?? "effort-select"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {["", ...levels].map((level) => (
          <SelectItem key={level} value={level || DEFAULT} data-effort-option={level}>
            {t(effortChoice(level))}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** What becomes of this level on this model, when it is worth a line. */
export function EffortNote({ model, effort, className }: { model: string; effort: string; className?: string }) {
  const t = useT()
  useFrench(effortWords)
  const note = effortNote(model, effort)
  return note ? (
    <span data-slot="effort-note" className={cn("text-muted-foreground text-xs", className)}>
      {t(note)}
    </span>
  ) : null
}

/** The Effort field of a form, which reads the model chosen beside it: every level, unless the form names its own. */
export const EffortInputController: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const { form } = useFormContext()
  const model = String((form.data as Record<string, unknown> | undefined)?.model ?? "")
  const value = String(formInput.value ?? "")
  const own = (formInput.valueOptions ?? []).map((option: ValueOptionInterface) => String(option.value ?? ""))
  return (
    <div className="flex min-w-0 flex-col gap-1" data-slot="effort-input">
      <EffortSelect
        id={formInput.id}
        value={value}
        levels={own.length ? own : [...EFFORTS]}
        // The height of the model's field, beside or over it.
        className="w-full data-[size=sm]:h-9"
        onChange={(next) => onChange({ ...formInput, value: next, violations: [] })}
      />
      <EffortNote model={model} effort={value} />
    </div>
  )
}
