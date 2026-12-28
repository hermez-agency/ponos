import * as React from "react"
import { Maximize2, XIcon } from "lucide-react"
import {
  Link,
  open,
  useChildViewRoute,
  useNavigate,
  useViewLink,
  type OpenFrame,
  type OpenFrameProps,
  type ViewResource,
} from "react-resource-view"

import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { useT } from "@/lib/i18n"
import { useMedia } from "@/lib/phone"
import { cn } from "@/lib/utils"

/* What a record is opened in over its list: the panel against the right edge —
 * a ticket's over the board, a schedule's over the schedules (`SidePanel`) —
 * or the window in the middle, where the record is a form (`RecordWindow`). One
 * header for both (`RecordHeader`), so a record is told the same way wherever
 * it is opened: what it is, the record's own page and the cross. Both are the
 * whole screen on a phone when they hold a page to read. What is inside is the
 * view itself.
 *
 * Each is a frame of react-resource-view's (`recordWindow`, `open.custom`),
 * declared as the `open` of the view it draws: the package writes the record
 * into the address under the list it was opened from
 * (`…/tickets/list/tickets/read/<id>`), so Back closes it, a reload opens it
 * again over the same list, and the stream drawing a card again in another
 * column does not close it. The package's own dialog is not this one: its title
 * is the view's name and nothing else, and a ticket is told by its short id and
 * its whole title. */

/** What the header says about the record on screen. */
export interface RecordWindowHead {
  /** What the record is recognised by, before its title: the icon of a workflow's node. */
  icon?: React.ReactNode
  /** The small line over the title: a ticket's short id. */
  eyebrow?: string
  title: string
  /** The line under the title: a sentence, or a link — a ticket's goal. */
  description?: React.ReactNode
  /** What the record can be made to do, drawn before its page button. */
  actions?: React.ReactNode
}

/* How a form inside the window closes it — its own Cancel button. Nothing on
 * the record's full page, which has no window to close. */
const CloseWindow = React.createContext<(() => void) | null>(null)

/** The window's way out, for what is drawn inside it; null on the record's own page. */
export const useCloseWindow = () => React.use(CloseWindow)

/** The window or the panel, as the `open` of a view: `useHead` is asked about the record the address names. */
export function recordWindow({
  type,
  fallbackTitle,
  useHead,
  className,
  panel,
}: {
  type: string
  /** What the title says while the record is not known (yet), as a key of the dictionary. */
  fallbackTitle: string
  useHead: (id: string) => RecordWindowHead
  /** The window's own size, where the record's form wants another. */
  className?: string
  /** A panel at the right edge rather than a window, wider where the screen has
   * room for it (`media`): a ticket's, for its rail. */
  panel?: { media: string; width: string }
}): OpenFrame {
  function Frame({ close, expandHref, children }: OpenFrameProps) {
    const t = useT()
    const id = String(useChildViewRoute()?.child?.id ?? "")
    const head = useHead(id)
    // Asked whatever the frame, so that the hooks are the same: a window never matches.
    const wide = useMedia(panel?.media ?? "not all")
    const shown = {
      onClose: close,
      eyebrow: head.eyebrow,
      title: head.title,
      description: head.description,
      fallbackTitle: t(fallbackTitle),
      href: expandHref,
      actions: head.actions,
    }
    const inside = <CloseWindow value={close}>{children}</CloseWindow>
    return panel ? (
      <SidePanel data-ticket-window width={wide ? panel.width : undefined} {...shown}>
        {inside}
      </SidePanel>
    ) : (
      <RecordWindow className={className} {...shown}>
        {inside}
      </RecordWindow>
    )
  }
  return open.custom({ type, component: Frame })
}

/**
 * What a link to a record does over its list: a plain click opens it in the
 * window its view declares, and the link stays a link to its page — a middle
 * click or Ctrl+click still opens that page in a tab of its own. `query` goes
 * along in the address, for the view to read: the tab a ticket opens on.
 * The list stays scrolled where it was: the router would otherwise put the page
 * at the top, as for a page gone to.
 */
export function useOpensOverTheList(
  resource: ViewResource,
  action: "read" | "update",
  id: string,
  query = ""
) {
  const link = useViewLink({ resource, action, id })
  const navigate = useNavigate()
  // One function for the life of the link, with the address of the last
  // render: a board's card is drawn again only when what it is handed
  // changes, and a new function at every render was a change (see `TicketCard`).
  const latest = React.useRef({ link, navigate, query })
  React.useLayoutEffect(() => {
    latest.current = { link, navigate, query }
  })
  return React.useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const { link, navigate, query } = latest.current
    // So that closing the window is Back, and the focus comes back to the link.
    link.onOpen(event)
    const to = query ? `${link.to}${link.to.includes("?") ? "&" : "?"}${query}` : link.to
    void navigate({ to, resetScroll: false })
  }, [])
}

interface ShellProps extends RecordWindowHead {
  onClose: () => void
  fallbackTitle: string
  /** The record's full page; no button without one. */
  href?: string
  /** Said when the page button is pressed, before the page is gone to. */
  onFullPage?: () => void
  children: React.ReactNode
}

/* The record's page a render after what it is opened in, not in the same one.
 * Opening it is already a task's worth of work at 2,000 nodes — the page under
 * it held still, restyled, the focus moved — and a ticket's page drawn in the
 * same commit took the click past 50 ms. Deferred, React draws the page in a
 * transition, a few milliseconds at a time, while the frame comes in. */
const useDrawn = () => React.useDeferredValue(true, false)

function RecordHeader({
  icon,
  eyebrow,
  title,
  description,
  fallbackTitle,
  href,
  onFullPage,
  actions,
}: Omit<ShellProps, "onClose" | "children">) {
  const t = useT()
  return (
    <DialogHeader className="flex-row items-start gap-2 border-b px-5 py-3 text-left sm:text-left">
      {icon}
      <div className="min-w-0 flex-1">
        {eyebrow ? <p className="text-muted-foreground font-mono text-xs">{eyebrow}</p> : null}
        <DialogTitle className="line-clamp-2 text-base leading-snug break-words" title={title}>
          {title || fallbackTitle}
        </DialogTitle>
        {description ? (
          <DialogDescription className="mt-0.5 text-sm">{description}</DialogDescription>
        ) : null}
      </div>
      {actions}
      {href ? (
        <Link
          to={href}
          onClick={onFullPage}
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          title={t("Open the full page")}
          aria-label={t("Open the full page")}
        >
          <Maximize2 />
        </Link>
      ) : null}
      <DialogClose
        render={
          <Button variant="ghost" size="icon-sm" title={t("Close")} aria-label={t("Close")}>
            <XIcon />
          </Button>
        }
      />
    </DialogHeader>
  )
}

function RecordWindow({ onClose, className, children, ...head }: ShellProps & { className?: string }) {
  const drawn = useDrawn()
  const frame = React.useRef<HTMLDivElement>(null)
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        data-record-window
        showCloseButton={false}
        // Said out loud, though the page behind is already hidden from a screen
        // reader while it is open: some read the attribute and nothing else.
        aria-modal="true"
        ref={frame}
        // The frame itself takes the focus, not the first thing in it that can:
        // that was the goal's choice, under the title, ringed as if it were what
        // the frame is for. Tab goes on from the top all the same.
        initialFocus={frame}
        className={cn("gap-0 p-0 outline-none sm:max-w-3xl", className)}
      >
        <RecordHeader {...head} />
        <div className="min-h-0 overflow-y-auto px-5 py-4">{drawn ? children : null}</div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The panel: a sheet at the right edge, the header, and a body that scrolls
 * under it. Modal unless said otherwise; one that leaves its list in use
 * (`modal={false}`) draws no veil over it, and is the caller's to close on a
 * click beside it.
 */
export function SidePanel({
  onClose,
  icon,
  eyebrow,
  title,
  description,
  fallbackTitle,
  href,
  onFullPage,
  actions,
  width,
  modal = true,
  bodyRef,
  frameRef,
  children,
  ...content
}: ShellProps &
  Omit<React.ComponentProps<typeof SheetContent>, "title" | "children" | "ref"> & {
    /** How wide, where the screen has the room; 48rem without. */
    width?: string
    modal?: boolean
    /** What scrolls, under the header. */
    bodyRef?: React.Ref<HTMLDivElement>
    /** The panel itself, for a page that makes room beside it. */
    frameRef?: React.RefCallback<HTMLElement>
  }) {
  const drawn = useDrawn()
  const frame = React.useRef<HTMLDivElement>(null)
  const held = React.useCallback(
    (panel: HTMLDivElement | null) => {
      frame.current = panel
      frameRef?.(panel)
    },
    [frameRef]
  )
  return (
    <Sheet
      open
      modal={modal}
      disablePointerDismissal={!modal}
      onOpenChange={(next) => (next ? undefined : onClose())}
    >
      <SheetContent
        showCloseButton={false}
        aria-modal={modal ? "true" : undefined}
        ref={held}
        // As the window's: the focus is the frame's.
        initialFocus={frame}
        {...content}
        className="w-full gap-0 text-sm outline-none sm:w-[min(48rem,calc(100vw-3rem))] sm:max-w-none"
        // An inline width rather than a breakpoint class: the first load's stylesheet is held to a budget.
        style={width ? { width: `min(${width}, calc(100vw - 3rem))` } : undefined}
      >
        <RecordHeader
          icon={icon}
          eyebrow={eyebrow}
          title={title}
          description={description}
          fallbackTitle={fallbackTitle}
          href={href}
          onFullPage={onFullPage}
          actions={actions}
        />
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {drawn ? children : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
