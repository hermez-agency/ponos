import type * as React from "react"
import type { InputControllerComponentInterface } from "react-data-form"

import { Field } from "@/components/console/setup/bits"
import { useT } from "@/lib/i18n"

/** A field of the first connection, as a form of react-data-form declares it:
 * its label over it and its hint under it, both in English, at the size of the
 * steps. Declared with `label: null`, so that the form adds none of its own. */
export function asked({
  label,
  hint,
  placeholder,
  ...props
}: { id: string; label: string; hint?: string } & Omit<
  React.ComponentProps<typeof Field>,
  "value" | "onChange"
>): { id: string; label: null; controller: InputControllerComponentInterface } {
  return {
    id: props.id,
    label: null,
    controller: function Asked({ formInput, onChange }) {
      const t = useT()
      return (
        <Field
          {...props}
          label={t(label)}
          hint={hint ? t(hint) : undefined}
          placeholder={placeholder ? t(placeholder) : undefined}
          value={String(formInput.value ?? "")}
          onChange={(event) => onChange({ ...formInput, value: event.target.value })}
        />
      )
    },
  }
}
