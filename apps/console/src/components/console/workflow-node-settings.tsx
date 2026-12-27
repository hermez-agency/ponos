import * as React from "react"
import type { InputControllerComponentInterface, ValueOptionInterface } from "react-data-form"
import type { WorkflowViewOptions } from "react-resource-view"

import { EffortNote, EffortSelect, effortWords } from "@/components/console/effort-input"
import { PillsInputController } from "@/components/console/new-ticket-lazy"
import { choiceWord } from "@/components/console/ticket-bits"
import { Label } from "@/components/ui/label"
import { useBoardWith } from "@/lib/board-store"
import { effortChoice } from "@/lib/effort"
import { useFrench, useT } from "@/lib/i18n"
import { fields } from "@/resources/schedules"

/* What the ticket of a prompt is born with, under the text of its step: its type,
 * its model, its effort and its review, chosen with the controls of a recurrence's
 * form and under the same names. Each is empty until somebody chooses, and the
 * runner or the project then decides, as for a ticket.
 *
 * They are the node's own fields, which react-resource-view keeps without knowing
 * them; the slot they are drawn in is the patch of `patches/` (CONTRIBUTING.md,
 * « A patched dependency »). */

type Props = React.ComponentProps<NonNullable<WorkflowViewOptions["extraNodeFields"]>>
type Setting = "kind" | "model" | "effort" | "validation"

const NONE: { value: string; label: string }[] = []

export function WorkflowNodeSettings({ node, readOnly, onChange }: Props) {
  const t = useT()
  useFrench(effortWords)
  const id = React.useId()
  const kinds = useBoardWith((board) => board.choices?.type) ?? NONE
  if (node.type !== "prompt") return null

  const said = (setting: Setting) => String(node[setting] ?? "")
  const kindOptions = kinds.map(({ value, label }) => ({ value, label: choiceWord(label) }))
  const labelOf = (options: readonly ValueOptionInterface[], value: string) =>
    String(options.find((option) => option.value === value)?.label ?? value)

  if (readOnly) {
    const rows = [
      [fields.type.label, said("kind") && labelOf(kindOptions, said("kind"))],
      [fields.model.label, said("model")],
      [fields.effort.label, said("effort") && t(effortChoice(said("effort")))],
      [fields.validation.label, said("validation") && labelOf(fields.validation.valueOptions, said("validation"))],
    ].filter(([, value]) => value)
    return rows.length > 0 ? (
      <dl data-slot="workflow-node-settings" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-muted-foreground">{t(label)}</dt>
            <dd className="break-words">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    ) : null
  }

  /** One of the form's controls, over a field of the node. */
  const control = (
    Control: InputControllerComponentInterface,
    setting: Setting,
    input: { label: string; placeholder?: string; valueOptions?: ValueOptionInterface[] }
  ) => (
    <Control
      formInput={{ ...input, id: `${id}-${setting}`, name: setting, value: said(setting) }}
      onChange={({ value }: { value?: unknown }) => onChange({ [setting]: String(value ?? "") })}
    />
  )

  return (
    <fieldset data-slot="workflow-node-settings" className="flex flex-col gap-4">
      <legend className="mb-2 text-sm font-medium">{t("Its ticket")}</legend>
      {kindOptions.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Label>{t(fields.type.label)}</Label>
          {control(PillsInputController, "kind", { label: fields.type.label, valueOptions: kindOptions })}
          <p className="text-muted-foreground text-xs">{t("Empty, the runner deduces it. Chosen, it is never changed.")}</p>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-model`}>{t(fields.model.label)}</Label>
        {control(fields.model.controller, "model", { label: fields.model.label, placeholder: fields.model.placeholder })}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-effort`}>{t(fields.effort.label)}</Label>
        <EffortSelect
          id={`${id}-effort`}
          value={said("effort")}
          levels={fields.effort.valueOptions.map(({ value }) => value)}
          className="w-full data-[size=sm]:h-9"
          onChange={(effort) => onChange({ effort })}
        />
        <EffortNote model={said("model")} effort={said("effort")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>{t(fields.validation.label)}</Label>
        {control(fields.validation.controller, "validation", {
          label: fields.validation.label,
          valueOptions: fields.validation.valueOptions,
        })}
        <p className="text-muted-foreground text-xs">
          {t(
            "Never: the ticket is validated as soon as its session succeeds; always: it waits for your review; as the project: its setting."
          )}
        </p>
      </div>
    </fieldset>
  )
}
