import * as React from "react"
import type { WorkflowNodeData } from "react-resource-view"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useT } from "@/lib/i18n"
import type { WorkflowColor } from "@/lib/types"
import { cn } from "@/lib/utils"

import { COLORS, nodeAccent, NodeIcon } from "./workflow-look"

/* What a node is recognised by, at the top of its window: its icon, which opens the picker, and its colour.
 * Pressed again, a colour lets go, and the node takes back the one of its type. */

const Picker = React.lazy(() => import("./workflow-icon-picker"))

export function WorkflowIconField({
  node,
  onChange,
}: {
  node: WorkflowNodeData
  onChange: (patch: { icon?: string; color?: string }) => void
}) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  const color = String(node.color ?? "")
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
          <PopoverContent align="start" className="w-84 max-w-[calc(100vw-1rem)] rounded-xl p-3">
            <React.Suspense fallback={<div className="h-86" />}>
              <Picker
                value={String(node.icon ?? "")}
                onChoose={(icon) => {
                  onChange({ icon })
                  setOpen(false)
                }}
              />
            </React.Suspense>
          </PopoverContent>
        </Popover>
        <div role="group" aria-label={t("Color")} className="flex flex-wrap gap-0.5">
          {(Object.keys(COLORS) as WorkflowColor[]).map((name) => {
            const chosen = name === color
            return (
              <button
                key={name}
                type="button"
                aria-label={t(COLORS[name].name)}
                aria-pressed={chosen}
                title={t(COLORS[name].name)}
                onClick={() => onChange({ color: chosen ? "" : name })}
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
      </div>
    </fieldset>
  )
}
