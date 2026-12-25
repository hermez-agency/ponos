import * as React from "react"
import {
  FormElement,
  InputControllerProvider,
  getFormInputsFromForm,
  useForm,
  useFormContext,
  type FormContextOutput,
  type FormDecoratorPropsInterface,
  type FormGroupProviderPropsInterface,
  type FormInputInterface,
  type FormInputsInterface,
  type InputControllerComponentInterface,
  type ValueOptionInterface,
  type ViolationInterface,
} from "react-data-form"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/* A form of react-data-form that the page lays out itself.
 *
 * The package holds what is typed, says when it is being sent and puts a
 * refusal under its field; left to draw as well, it makes a column of labels
 * and a button the width of the page. The console's small forms are not that:
 * a note and its button share a line, a memory has its type, its scope and its
 * count under it. So the fields are declared, and the page writes where each
 * one goes — `<Held name="text" />` — in the JSX that gives the form its look.
 *
 * What a field says around itself is the declaration's too: a `label` is drawn
 * over it, `label: null` leaves the control to name itself (`said`).
 */

/** What the layout of a form reads of it, and what a submission may do to it. */
export interface Holding<D extends object> {
  data: D
  /** Whether it is on its way. */
  busy: boolean
  /** Fields changed by the page rather than typed: emptied once sent, or moved by another. */
  set: (patch: Partial<D>) => void
}

const LayoutContext = React.createContext<{
  children: (held: Holding<object>) => React.ReactNode
  form: React.ComponentProps<"form">
} | null>(null)

/* The package draws a field anew when its value is written for it: emptied once
 * sent, the one being typed in would lose the keyboard, and the next note with
 * it. Given back to the field that took its place, unless somebody moved on.
 * The package's to do: https://github.com/hermez-agency/react-data-form/issues/104 */
function refocus(field: Element | null) {
  if (!field?.id) return
  window.setTimeout(() => {
    if (!field.isConnected && document.activeElement === document.body) document.getElementById(field.id)?.focus()
  }, 0)
}

const holding = <D extends object>(context: Pick<FormContextOutput, "form" | "isLoading" | "updateData">) => ({
  data: context.form.data as D,
  busy: context.isLoading.value,
  set: (patch: Partial<D>) => {
    const field = document.activeElement
    context.updateData(patch)
    refocus(field)
  },
})

function Laid() {
  const context = useFormContext() as unknown as FormContextOutput
  return <>{React.use(LayoutContext)?.children(holding<object>(context))}</>
}

/* The element itself, with what the page puts on it. The package keeps a line
 * for "saved" under the fields: it is empty here, and takes no room. */
function Element({ children }: FormDecoratorPropsInterface) {
  const { onSubmit } = useFormContext()
  const { className, ...props } = React.use(LayoutContext)?.form ?? {}
  return (
    <form
      noValidate
      {...props}
      className={cn("[&>[role=status]:empty]:hidden", className)}
      onSubmit={(event) => {
        event.preventDefault()
        // A form drawn inside another part of the page is not that part's submission.
        event.stopPropagation()
        void onSubmit()
      }}
    >
      {children}
    </form>
  )
}

/** A label over its field when it has one, and what is wrong with it under it. */
function Around({ formInput, onChange, formInputComponent: Control }: FormGroupProviderPropsInterface) {
  const t = useT()
  const problem = formInput.violations?.map((one: ViolationInterface) => one.message).join(" ")
  const control = (
    <>
      <Control formInput={formInput} onChange={(next) => onChange({ ...next, violations: [] })} />
      {problem ? (
        <p id={`${formInput.id}-problem`} role="alert" className="text-destructive text-xs">
          {problem}
        </p>
      ) : null}
    </>
  )
  if (!formInput.label) return control
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <Label htmlFor={formInput.id} className="leading-normal">
        {typeof formInput.label === "string" ? t(formInput.label) : formInput.label}
      </Label>
      {control}
    </div>
  )
}

const Nothing = () => null

/**
 * A form: its fields, what it starts with, what sending it does — and, as its
 * children, how it is laid out.
 *
 * `inputs` is read once, as the package reads any declaration: what changes
 * while the form is open is given to the field where it is placed.
 */
export function HeldForm<D extends object>({
  inputs,
  data,
  onSubmit,
  onChange,
  children,
  ...form
}: {
  inputs: FormInputsInterface<D>
  data: D
  onSubmit: (data: D, held: Holding<D>) => unknown
  onChange?: (data: D) => void
  children: (held: Holding<D>) => React.ReactNode
} & Omit<React.ComponentProps<"form">, "onSubmit" | "onChange" | "children" | "data">) {
  const latest = React.useRef<FormContextOutput<D> | null>(null)
  const context = useForm<D>({
    form: {
      showSuccess: false,
      components: {
        formDecorator: Element,
        formInputs: Laid,
        formGroupProvider: Around,
        formErrors: Nothing,
        formSubmitAction: Nothing,
      },
      inputs,
    },
    data,
    onChange,
    onSubmit: async (typed) => {
      if (latest.current) await onSubmit(typed, holding<D>(latest.current))
    },
  })
  latest.current = context
  return (
    <LayoutContext value={{ children: children as unknown as (held: Holding<object>) => React.ReactNode, form }}>
      <FormElement {...context} />
    </LayoutContext>
  )
}

/** What was not typed follows what is saved: changed elsewhere while the form
 * is open, a field nobody touched says so, and the one being typed is left alone. */
export function useFollowing<D extends object>({ data, set }: Holding<D>, saved: D) {
  const before = React.useRef(saved)
  React.useEffect(() => {
    const was = before.current
    before.current = saved
    const moved = (Object.keys(saved) as (keyof D)[]).filter((key) => saved[key] !== was[key] && data[key] === was[key])
    if (moved.length) set(Object.fromEntries(moved.map((key) => [key, saved[key]])) as Partial<D>)
    // Only when what is saved moves: typing is not a reason to compare again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(saved)])
}

/** One declared field, where the page puts it — with what the page alone knows of it now.
 * `max` is a line's or a text's longest, in characters. */
export function Held({ name, ...now }: { name: string } & Pick<Partial<FormInputInterface>, "valueOptions" | "placeholder" | "label" | "max">) {
  const { form } = useFormContext()
  const formInput = getFormInputsFromForm(form).find((one) => one.name === name)
  return formInput ? <InputControllerProvider formInput={{ ...formInput, ...now }} /> : null
}

/* -- the controls ----------------------------------------------------------- */

/** The name of a control nothing on screen labels, in English: read from the dictionary as it is drawn. */
type Named = { said?: string }

const invalid = (formInput: FormInputInterface) =>
  formInput.violations?.length ? { "aria-invalid": true, "aria-errormessage": `${formInput.id}-problem` } : {}

/** A line of text, with the console's own field and whatever it takes. */
export function line({ said, ...props }: Named & React.ComponentProps<typeof Input> = {}): InputControllerComponentInterface {
  return function Line({ formInput, onChange }) {
    const t = useT()
    return (
      <Input
        id={formInput.id}
        aria-label={said ? t(said) : undefined}
        placeholder={formInput.placeholder ? t(formInput.placeholder) : undefined}
        maxLength={formInput.max}
        readOnly={formInput.readonly}
        {...props}
        value={String(formInput.value ?? "")}
        onChange={(event) => onChange({ ...formInput, value: event.target.value })}
        {...invalid(formInput)}
      />
    )
  }
}

/** Several lines of it. */
export function area({ said, ...props }: Named & React.ComponentProps<typeof Textarea> = {}): InputControllerComponentInterface {
  return function Area({ formInput, onChange }) {
    const t = useT()
    return (
      <Textarea
        id={formInput.id}
        aria-label={said ? t(said) : undefined}
        placeholder={formInput.placeholder ? t(formInput.placeholder) : undefined}
        maxLength={formInput.max}
        readOnly={formInput.readonly}
        {...props}
        value={String(formInput.value ?? "")}
        onChange={(event) => onChange({ ...formInput, value: event.target.value })}
        {...invalid(formInput)}
      />
    )
  }
}

export const SELECT =
  "border-input bg-background h-9 rounded-lg border px-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"

/** One choice among a few, by the browser's own list: a phone draws it better than a page does. */
export function choice({ said, className, ...props }: Named & React.ComponentProps<"select"> = {}): InputControllerComponentInterface {
  return function Choice({ formInput, onChange }) {
    const t = useT()
    return (
      <select
        id={formInput.id}
        aria-label={said ? t(said) : undefined}
        className={cn(SELECT, className)}
        {...props}
        value={String(formInput.value ?? "")}
        onChange={(event) => onChange({ ...formInput, value: event.target.value })}
      >
        {(formInput.valueOptions ?? []).map((option: ValueOptionInterface) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }
}

/** Told while words are typed and not asked for yet: the list they are for holds its rows meanwhile. */
export const TypingContext = React.createContext<(typing: boolean) => void>(() => {})

/** The words a list is searched by: asked a moment after the last key, not at each. */
export function searched({ said, ...props }: { said: string } & React.ComponentProps<typeof Input>): InputControllerComponentInterface {
  return function Searched({ formInput, onChange }) {
    const t = useT()
    const value = String(formInput.value ?? "")
    const [typed, setTyped] = React.useState(value)
    const latest = React.useRef({ formInput, onChange })
    latest.current = { formInput, onChange }
    const tell = React.use(TypingContext)
    React.useEffect(() => tell(typed !== value), [tell, typed, value])
    // Emptied from elsewhere ("Clear the search"): the box follows.
    React.useEffect(() => setTyped(value), [value])
    React.useEffect(() => {
      if (typed === value) return
      const timer = window.setTimeout(
        () => latest.current.onChange({ ...latest.current.formInput, value: typed }),
        250
      )
      return () => window.clearTimeout(timer)
    }, [typed, value])
    return (
      <Input
        id={formInput.id}
        type="search"
        aria-label={t(said)}
        placeholder={t(said)}
        {...props}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
    )
  }
}
