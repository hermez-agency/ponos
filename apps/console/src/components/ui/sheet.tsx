import * as React from "react"
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"

import { LayerContext, focusAtOnce, letKeysThrough, useLayer } from "@/components/ui/layer"
import { cn } from "@/lib/utils"

function Sheet({ onOpenChange, modal = true, ...props }: SheetPrimitive.Root.Props) {
  const { id, change } = useLayer(onOpenChange)
  const layer = React.useMemo(() => ({ id, modal: modal !== false }), [id, modal])
  return (
    <LayerContext value={layer}>
      <SheetPrimitive.Root onOpenChange={change} modal={modal} {...props} />
    </LayerContext>
  )
}

function SheetTrigger({
  ...props
}: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      forceRender
      data-slot="sheet-overlay"
      className={cn(
        "data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 fixed inset-0 isolate z-50 bg-black/30 duration-100 supports-backdrop-filter:backdrop-blur-sm",
        className
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  closeLabel = "Close",
  showCloseButton = true,
  initialFocus = true,
  onKeyDown,
  ...props
}: SheetPrimitive.Popup.Props & {
  /** What the cross is called, for whoever is told the page rather than shown it. */
  closeLabel?: string
  /** Off for a sheet that draws its own cross, in a header of its own. */
  showCloseButton?: boolean
}) {
  const { id, modal } = React.use(LayerContext)
  return (
    <SheetPortal>
      {/* No veil over a page left in use. */}
      {modal ? <SheetOverlay /> : null}
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-layer={id}
        initialFocus={focusAtOnce(id, initialFocus)}
        onKeyDown={letKeysThrough(onKeyDown)}
        className={cn(
          // The skin of a window (`dialog.tsx`), against the right edge of the
          // screen — the only one the console opens a sheet from: this is in the
          // first load, which is held to a budget.
          "bg-popover text-popover-foreground ring-foreground/5 dark:ring-foreground/10 data-open:animate-in data-closed:animate-out fixed z-50 flex flex-col gap-4 shadow-xl ring-1 transition ease-in-out data-closed:duration-150 data-open:duration-200",
          "data-closed:slide-out-to-right data-open:slide-in-from-right inset-y-0 right-0 h-full w-3/4 sm:max-w-sm sm:rounded-l-4xl",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <SheetPrimitive.Close className="ring-offset-background focus:ring-ring hover:bg-accent absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-lg opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none">
            <XIcon className="size-4" />
            <span className="sr-only">{closeLabel}</span>
          </SheetPrimitive.Close>
        ) : null}
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("text-foreground font-semibold", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
