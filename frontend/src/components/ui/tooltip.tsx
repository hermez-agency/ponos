import * as React from "react"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

import { cn } from "@/lib/utils"

/* Brand Assets has no tooltip: shadcn's, on Base UI, in the console's skin.
 *
 * Base UI draws the bubble and says nothing of it to a screen reader. The
 * console's say more than the name of their button — a shortcut, the reason of
 * a score — so the bubble keeps its role, and describes its button while it is
 * open. */
const TooltipContext = React.createContext<{ id: string; open: boolean }>({ id: "", open: false })

function TooltipProvider({ delay = 0, ...props }: TooltipPrimitive.Provider.Props) {
  return <TooltipPrimitive.Provider delay={delay} {...props} />
}

function Tooltip({ onOpenChange, ...props }: TooltipPrimitive.Root.Props) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const described = React.useMemo(() => ({ id, open }), [id, open])
  return (
    <TooltipContext value={described}>
      <TooltipProvider>
        <TooltipPrimitive.Root
          onOpenChange={(next, details) => {
            setOpen(next)
            onOpenChange?.(next, details)
          }}
          {...props}
        />
      </TooltipProvider>
    </TooltipContext>
  )
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  const { id, open } = React.use(TooltipContext)
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" aria-describedby={open ? id : undefined} {...props} />
}

function TooltipContent({
  className,
  align = "center",
  side = "top",
  sideOffset = 0,
  ...props
}: TooltipPrimitive.Popup.Props & Pick<TooltipPrimitive.Positioner.Props, "align" | "side" | "sideOffset">) {
  const { id } = React.use(TooltipContext)
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={0}
        className="isolate z-50"
      >
        <TooltipPrimitive.Popup
          id={id}
          role="tooltip"
          data-slot="tooltip-content"
          className={cn(
            "bg-popover text-popover-foreground border data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 w-fit origin-(--transform-origin) rounded-md px-3 py-1.5 text-xs text-balance shadow-md",
            className
          )}
          {...props}
        />
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
