import * as React from "react"
import type { WorkflowNodeData } from "react-resource-view"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useT } from "@/lib/i18n"
import type { WorkflowColor } from "@/lib/types"
import { cn } from "@/lib/utils"

import { COLORS, nodeAccent, NodeIcon, WorkflowBadge } from "./workflow-look"

/* What a node is recognised by, at the top of its window: its icon, which opens the picker, and its colour.
 * Pressed again, a colour lets go, and the node takes back the one of its type. A workflow has the same two, in
 * its bar, where there is room for one button: the colours are in what it opens. */

const Picker = React.lazy(() => import("./workflow-icon-picker"))

const PickerContent = ({ children, ...props }: { children?: React.ReactNode; value: string; onChoose: (icon: string) => void }) => (
  <PopoverContent align="start" className="flex w-84 max-w-[calc(100vw-1rem)] flex-col gap-3 rounded-xl p-3">
    {children}
    <React.Suspense fallback={<div className="h-86" />}>
      <Picker {...props} />
    </React.Suspense>
  </PopoverContent>
)

function Colors({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const t = useT()
  return (
    <div role="group" aria-label={t("Color")} className="flex flex-wrap gap-0.5">
      {(Object.keys(COLORS) as WorkflowColor[]).map((name) => {
        const chosen = name === value
        return (
          <button
            key={name}
            type="button"
            aria-label={t(COLORS[name].name)}
            aria-pressed={chosen}
            title={t(COLORS[name].name)}
            onClick={() => onChange(chosen ? "" : name)}
            className="focus-visible:ring-ring/50 grid size-8 place-items-center rounded-full outline-none focus-visible:ring-[3px]"
          >
            <span
              style={{ background: COLORS[name].token }}
              className={cn("ring-foreground/60 ring-offset-background size-5 rounded-full", chosen && "ring-2 ring-offset-2")}
            />
          </button>
        )
      })}
    </div>
  )
}

/** The badge of a workflow, which opens its colours and the picker of the nodes. */
export function WorkflowLookButton({
  icon,
  color,
  onChange,
}: {
  icon: string
  color: string
  onChange: (patch: { icon?: string; color?: string }) => void
}) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t("Icon and color")}
            title={t("Icon and color")}
            data-slot="workflow-look"
            className="focus-visible:ring-ring/50 rounded-lg outline-none hover:brightness-95 focus-visible:ring-[3px] dark:hover:brightness-125"
          >
            <WorkflowBadge of={{ icon, color: color as WorkflowColor }} className="size-9" />
          </button>
        }
      />
      <PickerContent
        value={icon}
        onChoose={(chosen) => {
          onChange({ icon: chosen })
          setOpen(false)
        }}
      >
        <Colors value={color} onChange={(chosen) => onChange({ color: chosen })} />
      </PickerContent>
    </Popover>
  )
}

export function WorkflowIconField({
  node,
  onChange,
}: {
  node: WorkflowNodeData
  onChange: (patch: { icon?: string; color?: string }) => void
}) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  return (
    <fieldset data-slot="workflow-icon-field">
      <legend className="mb-2 text-sm font-medium">{t("Icon and color")}</legend>
      <div className="flex items-center gap-3">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                aria-label={t("Choose an icon")}
                title={t("Choose an icon")}
                style={{ color: nodeAccent(node) }}
                className="size-11 shrink-0 p-0 [&_svg]:size-5"
              >
                <NodeIcon node={node} />
              </Button>
            }
          />
          <PickerContent
            value={String(node.icon ?? "")}
            onChoose={(icon) => {
              onChange({ icon })
              setOpen(false)
            }}
          />
        </Popover>
        <Colors value={String(node.color ?? "")} onChange={(color) => onChange({ color })} />
      </div>
    </fieldset>
  )
}
