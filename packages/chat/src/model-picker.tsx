import * as React from "react"
import { Check, ChevronsUpDown } from "lucide-react"

import { useWords } from "./provider.tsx"
import { Badge } from "./ui/badge.tsx"
import { Button } from "./ui/button.tsx"
import { cn } from "./ui/cn.ts"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "./ui/command.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover.tsx"

/* The model an answer comes from, chosen from a list that is searched.
 *
 * Which models there are, in which groups and in what order, and what one of
 * them costs or cannot do, is the application's: here they are names to pick. */

export interface ModelOption {
  /** Empty for "no model of its own", for the places where that is an answer. */
  id: string
  name: string
  /** Said after its id, on the second line — a price — with what it means on the hover. */
  detail?: { text: string; title?: string | undefined } | undefined
  /** What it cannot do, as a badge. */
  warning?: { text: string; title?: string | undefined } | undefined
}

export interface ModelGroup {
  key: string
  heading: string
  /** A model may be in two groups: the recent ones, and its provider's. */
  models: readonly ModelOption[]
}

/** The list, for a picker of its own as for the field of a form. */
export function ModelList({
  value,
  groups,
  reading,
  onPick,
  footer,
}: {
  value: string
  groups: readonly ModelGroup[]
  /** The list is on its way. */
  reading: boolean
  onPick: (id: string) => void
  /** Under the list: where to set up more of them, what went wrong reading them. */
  footer?: React.ReactNode
}) {
  const words = useWords().models
  return (
    <Command>
      <CommandInput placeholder={words.search} />
      <CommandList>
        <CommandEmpty>{reading ? words.reading : words.none}</CommandEmpty>
        {groups.map((group) =>
          group.models.length ? (
            <CommandGroup key={group.key} heading={group.heading}>
              {group.models.map((model) => (
                <Choice key={model.id} model={model} chosen={model.id === value} onPick={onPick} />
              ))}
            </CommandGroup>
          ) : null
        )}
      </CommandList>
      {footer}
    </Command>
  )
}

/** The button that names the model, and the list it opens. */
export function ModelPicker({
  label,
  open,
  onOpenChange,
  className,
  ...list
}: React.ComponentProps<typeof ModelList> & {
  /** The model chosen, as the button says it. */
  label: string
  open: boolean
  onOpenChange: (open: boolean) => void
  className?: string | undefined
}) {
  const words = useWords().models
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            role="combobox"
            aria-expanded={open}
            aria-label={words.label}
            data-model-picker
            className={cn("text-muted-foreground max-w-48 gap-1 px-2 font-mono text-xs", className)}
          >
            <span className="truncate">{label}</span>
            <ChevronsUpDown className="size-3 shrink-0 opacity-60" />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-0" data-model-list>
        <ModelList {...list} />
      </PopoverContent>
    </Popover>
  )
}

/* A model on two lines: its name whole, then its id and what the application
 * says of it. The id is the one that is cut, and carries itself in full. */
function Choice({
  model: { id, name, detail, warning },
  chosen,
  onPick,
}: {
  model: ModelOption
  chosen: boolean
  onPick: (id: string) => void
}) {
  const named = id !== "" && name !== id
  return (
    <CommandItem value={id ? `${id} ${name}` : "default"} onSelect={() => onPick(id)} data-model-option={id}>
      <Check className={cn("size-4", chosen ? "opacity-100" : "opacity-0")} />
      {id ? (
        <span data-model-text="" className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="leading-snug break-words">{name}</span>
          {named || detail ? (
            <span className="text-muted-foreground flex items-baseline gap-2 font-mono text-[0.65rem] leading-tight">
              {named ? (
                <span className="min-w-0 flex-1 truncate" title={id}>
                  {id}
                </span>
              ) : null}
              {detail ? (
                <span className="shrink-0" title={detail.title}>
                  {detail.text}
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
      ) : (
        name
      )}
      {warning ? (
        <Badge
          variant="outline"
          className="border-destructive/40 text-destructive shrink-0 px-1 text-[0.6rem]"
          title={warning.title}
        >
          {warning.text}
        </Badge>
      ) : null}
    </CommandItem>
  )
}
