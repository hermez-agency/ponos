import * as React from "react"
import { createPortal } from "react-dom"
import { ChevronDown, ChevronUp, CopyPlus, Trash2 } from "lucide-react"
import type { WorkflowExtraNodeFieldsProps, WorkflowNodeFrameProps } from "react-resource-view"

import { Button } from "@/components/ui/button"
import { useT } from "@/lib/i18n"
import { usePhone } from "@/lib/phone"
import { pressIn } from "@/lib/workflow-package"

import { SidePanel } from "./record-window"
import { WorkflowIconField } from "./workflow-icon-field"
import { WorkflowNodeSettings } from "./workflow-node-settings"

/* A node of a workflow, opened: the shell of a ticket and of a schedule (`SidePanel`), without its veil, for
 * the graph to stay in use beside it — another node clicked there takes its place in the same window.
 *
 * What is in it is mostly the package's: the title, the text and the outputs of the node, handed as `children`.
 * The package draws the application's own fields between the text and the outputs; they are put on either side
 * of them instead (`WindowSlots`), so that the window reads — and the keyboard walks — from what the node is to
 * what its ticket is told: icon, text, outputs, settings. In the list of the steps, which opens a node in
 * place, they stay where the package puts them. */

/** What the page around the graph does for a node that is opened: see `workflow-frame.tsx`. */
export interface Opened {
  /** Says which node is opened, and how to close it; returns how to take it back. */
  show: (id: string, close: () => void) => () => void
  /** On a phone, whose steps would open the node in place: has it opened in its window. */
  inWindow: () => void
  /** Opens the next node to be drawn: the copy « Duplicate » makes. */
  openCopy?: () => void
  /** Saves the workflow; absent while there is nothing to save. */
  save?: () => void
}
export const OpenedContext = React.createContext<Opened | null>(null)

const WindowSlots = React.createContext<{ top: HTMLElement | null; foot: HTMLElement | null } | null>(null)

/** Says the node is on the page for as long as the component is. */
function useShown(id: string, close: () => void, here = true) {
  const show = React.use(OpenedContext)?.show
  const latest = React.useRef(close)
  React.useLayoutEffect(() => {
    latest.current = close
  })
  React.useLayoutEffect(() => (here ? show?.(id, () => latest.current()) : undefined), [show, id, here])
}

/**
 * What a node opened in the list of the steps says of itself, on the page as the window does: its mark, to be
 * drawn in what it opens. On a phone, the window takes its place.
 */
export function useListed(id: string, here = true) {
  const phone = usePhone()
  const inWindow = React.use(OpenedContext)?.inWindow
  const mark = React.useRef<HTMLSpanElement>(null)
  useShown(id, () => mark.current?.closest("[data-step]")?.querySelector<HTMLElement>("button[aria-expanded]")?.click(), here)
  React.useLayoutEffect(() => {
    if (phone && here) inWindow?.()
  }, [phone, here, inWindow])
  return mark
}

/** What takes the arrows for itself: a field, a list, a group of choices. */
const OWN_ARROWS = "input, textarea, select, [role=combobox], [role=listbox], [role=menu], [role=tablist], [contenteditable=true]"

/** The window, whatever it holds: the ways to the nodes before and after, by a button or an arrow, and the focus. */
export function NodeFrame({
  node,
  title,
  description,
  icon,
  close,
  previous,
  next,
  frameRef,
  bodyRef,
  before,
  after,
  children,
}: Omit<WorkflowNodeFrameProps, "readOnly"> & {
  bodyRef?: React.RefObject<HTMLDivElement | null>
  /** Its buttons, on either side of the two ways. */
  before?: React.ReactNode
  after?: React.ReactNode
}) {
  const t = useT()
  const own = React.useRef<HTMLDivElement>(null)
  const body = bodyRef ?? own
  useShown(node.id, close)
  // Walked to another node: from its top, and with the keyboard, unless it is already in the window.
  React.useEffect(() => {
    body.current?.scrollTo?.({ top: 0 })
    const frame = body.current?.closest<HTMLElement>("[data-workflow-window]")
    if (frame && !frame.contains(document.activeElement)) frame.focus({ preventScroll: true })
  }, [node.id, body])

  return (
    <SidePanel
      modal={false}
      // As a schedule's: the graph beside it is in use, and this is no window over the page.
      role="complementary"
      data-workflow-window
      frameRef={frameRef}
      icon={icon}
      eyebrow={description}
      title={title}
      fallbackTitle={t("Untitled")}
      onClose={close}
      bodyRef={body}
      // The package gives the focus back to the node.
      finalFocus={false}
      onKeyDown={(event) => {
        const to = event.key === "ArrowUp" ? previous : event.key === "ArrowDown" ? next : undefined
        const target = event.target as HTMLElement
        // What is drawn over the window — a list, the picker — is in its tree, not on it.
        if (!to || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
        if (!event.currentTarget.contains(target) || target.closest(OWN_ARROWS)) return
        event.preventDefault()
        to.open()
      }}
      actions={
        <>
          {before}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={previous?.open}
            disabled={!previous}
            aria-label={t("Previous node")}
            title={previous?.title ?? t("Previous node")}
          >
            <ChevronUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={next?.open}
            disabled={!next}
            aria-label={t("Next node")}
            title={next?.title ?? t("Next node")}
          >
            <ChevronDown />
          </Button>
          {after}
        </>
      }
    >
      {children}
    </SidePanel>
  )
}

/** The window of a node of a workflow, read or changed. */
export function NodeWindow({ readOnly, children, ...frame }: WorkflowNodeFrameProps) {
  const t = useT()
  const opened = React.use(OpenedContext)
  const body = React.useRef<HTMLDivElement>(null)
  const [top, setTop] = React.useState<HTMLElement | null>(null)
  const [foot, setFoot] = React.useState<HTMLElement | null>(null)
  const slots = React.useMemo(() => ({ top, foot }), [top, foot])

  return (
    <NodeFrame
      {...frame}
      bodyRef={body}
      before={
        opened?.save ? (
          <Button size="sm" onClick={opened.save} data-slot="workflow-window-save" className="max-sm:hidden">
            {t("Save")}
          </Button>
        ) : null
      }
      after={
        readOnly ? null : (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                opened?.openCopy?.()
                pressIn(body.current, "duplicate")
              }}
              aria-label={t("Duplicate the node")}
              title={t("Duplicate the node")}
            >
              <CopyPlus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="hover:text-destructive"
              onClick={() => pressIn(body.current, "remove")}
              aria-label={t("Delete this node")}
              title={t("Delete this node")}
            >
              <Trash2 />
            </Button>
          </>
        )
      }
    >
      <WindowSlots value={slots}>
        <div className="flex flex-col gap-5">
          <div ref={setTop} className="empty:hidden" />
          {/* The text is what the node is for: room for it. The package's own two buttons are in the header. */}
          <div className="[&_div:has(>button>.lucide-copy-plus)]:hidden [&_textarea]:min-h-56 [&_textarea]:leading-relaxed">{children}</div>
          <div ref={setFoot} className="border-t pt-5 empty:hidden" />
        </div>
      </WindowSlots>
    </NodeFrame>
  )
}

/** The fields the package knows nothing of, drawn under the node it opens: `extraNodeFields`. */
export function NodeExtras(props: WorkflowExtraNodeFieldsProps) {
  const { node, readOnly, onChange } = props
  const slots = React.use(WindowSlots)
  const phone = usePhone()
  // In its window, the window says it.
  const mark = useListed(node.id, !slots)

  // A node with nothing in it has just been added: it is to be written. A phone's keyboard would hide it.
  const blank = !readOnly && !phone && !node.title && !node.text
  const isBlank = React.useRef(blank)
  React.useEffect(() => {
    if (isBlank.current) mark.current?.closest("[data-workflow-window]")?.querySelector<HTMLElement>("input, textarea")?.focus()
  }, [mark])

  const look = readOnly ? null : <WorkflowIconField node={node} onChange={onChange} />
  return (
    <>
      <span ref={mark} hidden />
      {slots ? slots.top && createPortal(look, slots.top) : look}
      {slots ? slots.foot && createPortal(<WorkflowNodeSettings {...props} />, slots.foot) : <WorkflowNodeSettings {...props} />}
    </>
  )
}
