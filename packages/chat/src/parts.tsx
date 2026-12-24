import * as React from "react"
import {
  Brain,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Loader2,
  ShieldQuestion,
  Wrench,
  XCircle,
} from "lucide-react"

import { Markdown } from "./markdown.tsx"
import { useKit, useWords } from "./provider.tsx"
import {
  toolStatus,
  type TextPart,
  type ThinkingPart,
  type ToolCallPart,
  type ToolResultPart,
  type ToolStatus,
} from "./types.ts"
import { Badge } from "./ui/badge.tsx"
import { Button } from "./ui/button.tsx"
import { cn } from "./ui/cn.ts"

/* The parts of a message, from Brand Assets' chat kit (`chat-parts` in the
 * `hermez` registry), with three differences:
 *
 * - the words are the application's, the kit says them in French only;
 * - the badges are quieter than the kit's, and the icon beside each label says
 *   what the colour used to;
 * - text is drawn by the package's `Markdown`, which reads more shapes than the
 *   kit's `ChatMarkdown`, and a step is a call and its result together.
 */

/** The caret of a text still being written. */
function Caret() {
  return (
    <span
      aria-hidden
      className="bg-primary ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 rounded-sm motion-safe:animate-pulse"
    />
  )
}

/** A part of text, in Markdown; the caret blinks while it arrives. */
function TextPartView({
  part,
  streaming,
  className,
}: {
  part: TextPart
  streaming?: boolean | undefined
  className?: string | undefined
}) {
  return (
    <div data-slot="chat-text-part" className={className}>
      <Markdown text={part.content} className="text-message font-medium" />
      {streaming && <Caret />}
    </div>
  )
}

/** What the model thought, folded. Open while it arrives. */
function ThinkingPartView({
  part,
  streaming,
  defaultOpen,
  className,
}: {
  part: ThinkingPart
  streaming?: boolean | undefined
  defaultOpen?: boolean | undefined
  className?: string | undefined
}) {
  const words = useWords().thinking
  const [open, setOpen] = React.useState(defaultOpen ?? false)
  const id = React.useId()

  return (
    <div
      data-slot="chat-thinking-part"
      className={cn("border-border bg-muted/40 rounded-xl border text-sm", className)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/30 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left outline-none focus-visible:ring-3"
      >
        <ChevronRight
          className={cn("size-4 shrink-0 motion-safe:transition-transform", open && "rotate-90")}
          aria-hidden
        />
        <Brain className="size-4 shrink-0" aria-hidden />
        <span className="font-medium">{streaming ? words.streaming : words.done}</span>
      </button>
      {open && (
        <div
          id={id}
          className="border-border text-muted-foreground border-t px-3 py-2 whitespace-pre-wrap"
        >
          {part.content}
          {streaming && <Caret />}
        </div>
      )}
    </div>
  )
}

const statuses: Record<
  ToolStatus,
  {
    icon: React.ReactNode
    variant: React.ComponentProps<typeof Badge>["variant"]
  }
> = {
  pending: { icon: <CircleDashed />, variant: "secondary" },
  running: {
    icon: <Loader2 className="motion-safe:animate-spin" />,
    variant: "outline",
  },
  done: { icon: <CheckCircle2 />, variant: "secondary" },
  error: { icon: <XCircle />, variant: "destructive" },
  approval: {
    icon: <ShieldQuestion />,
    variant: "default",
  },
  denied: { icon: <XCircle />, variant: "secondary" },
}

/** The state of a tool call: an icon and a label, never the colour alone. */
function ToolStatusBadge({ status }: { status: ToolStatus }) {
  const label = useWords().tool.status[status]
  const { icon, variant } = statuses[status]
  return (
    <Badge variant={variant} data-status={status}>
      {icon}
      {label}
    </Badge>
  )
}

/** A JSON laid out, or the text as it is when it is not JSON (or not yet). */
function pretty(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** What a tool answered, as text; the pieces that are not words are laid out as JSON. */
function written({ content }: ToolResultPart): string {
  if (typeof content === "string") return content
  return content.map((piece) => (piece.type === "text" ? piece.content : JSON.stringify(piece, null, 2))).join("\n")
}

/** A tool asking to be approved, with its Approve and Deny buttons. */
function ToolApproval({
  toolName,
  onRespond,
  className,
}: {
  toolName: string
  onRespond: (approved: boolean) => void
  className?: string | undefined
}) {
  const words = useWords().tool
  return (
    <div
      role="group"
      aria-label={words.approvalOf(toolName)}
      data-slot="chat-tool-approval"
      className={cn(
        "border-border bg-accent flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2",
        className
      )}
    >
      <p className="text-sm">
        {words.asks} <code className="font-mono">{toolName}</code>.
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => onRespond(false)}>
          {words.deny}
        </Button>
        <Button size="sm" onClick={() => onRespond(true)}>
          {words.approve}
        </Button>
      </div>
    </div>
  )
}

/** A step: one folded line, closed, for the call and its result together. Open, it shows the arguments then the result. */
function ToolCallPartView({
  part,
  result,
  onApprove,
  className,
}: {
  part: ToolCallPart
  /** The result of this call, once it has come: it sets the state shown, and is shown in the step. */
  result?: ToolResultPart | undefined
  /** Called with the id of the approval request, and the answer. */
  onApprove?: ((approvalId: string, approved: boolean) => void) | undefined
  className?: string | undefined
}) {
  const { words: { tool: words }, describeTool } = useKit()
  const status = toolStatus(part, result)
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  const { title, subtitle } = describeTool?.(part) ?? { title: words.unnamed, subtitle: undefined }
  const failed = result?.state === "error"

  return (
    <div
      data-slot="chat-tool-call"
      data-status={status}
      data-tool={part.name}
      className={cn(
        "bg-card overflow-hidden rounded-xl border text-sm",
        status === "error" ? "border-destructive/40" : "border-border",
        className
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="hover:bg-muted/40 focus-visible:ring-ring/30 flex w-full items-center justify-between gap-3 px-3 py-2 text-left outline-none focus-visible:ring-3"
      >
        <span className="flex min-w-0 items-center gap-2">
          <ChevronRight
            className={cn(
              "text-muted-foreground size-4 shrink-0 motion-safe:transition-transform",
              open && "rotate-90"
            )}
            aria-hidden
          />
          <Wrench className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <span className="truncate font-medium">{title}</span>
          {subtitle && <span className="text-muted-foreground truncate text-xs">{subtitle}</span>}
        </span>
        <ToolStatusBadge status={status} />
      </button>
      {open && (
        <div id={id} className="border-border flex flex-col border-t">
          <p className="text-muted-foreground px-3 pt-2 text-xs">
            {words.name} <code className="font-mono">{part.name}</code>
          </p>
          {part.arguments && (
            <pre
              tabIndex={0}
              aria-label={words.argumentsOf(part.name)}
              className="bg-muted/40 focus-visible:ring-ring/30 mt-2 max-h-48 overflow-auto px-3 py-2 font-mono text-xs leading-relaxed outline-none focus-visible:ring-3"
            >
              {pretty(part.arguments)}
            </pre>
          )}
          {result && (
            <pre
              tabIndex={0}
              aria-label={words.resultOf(part.name)}
              className={cn(
                "focus-visible:ring-ring/30 max-h-64 overflow-auto border-t px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-3",
                failed
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-border bg-muted/40"
              )}
            >
              {failed ? result.error || written(result) : pretty(written(result))}
              {result.state === "streaming" && <Caret />}
            </pre>
          )}
        </div>
      )}
      {status === "approval" && part.approval && onApprove && (
        <ToolApproval
          toolName={part.name}
          onRespond={(approved) => part.approval && onApprove(part.approval.id, approved)}
        />
      )}
    </div>
  )
}

/** What a tool answered, or its failure. */
function ToolResultPartView({
  part,
  toolName,
  className,
}: {
  part: ToolResultPart
  toolName?: string | undefined
  className?: string | undefined
}) {
  const words = useWords().tool
  const failed = part.state === "error"

  return (
    <div
      data-slot="chat-tool-result"
      data-state={part.state}
      className={cn(
        "bg-card overflow-hidden rounded-xl border text-sm",
        failed ? "border-destructive/40" : "border-border",
        className
      )}
    >
      <div className="text-muted-foreground flex items-center gap-2 px-3 py-2">
        {failed ? (
          <XCircle className="text-destructive size-4 shrink-0" aria-hidden />
        ) : part.state === "streaming" ? (
          <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden />
        ) : (
          <CheckCircle2 className="text-primary size-4 shrink-0" aria-hidden />
        )}
        <span className="text-foreground font-medium">{failed ? words.failed : words.result}</span>
        {toolName && <code className="font-mono text-xs">{toolName}</code>}
      </div>
      <pre
        tabIndex={0}
        aria-label={words.resultOf(toolName)}
        className={cn(
          "focus-visible:ring-ring/30 max-h-64 overflow-auto border-t px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-3",
          failed
            ? "border-destructive/40 bg-destructive/10 text-destructive"
            : "border-border bg-muted/40"
        )}
      >
        {failed ? part.error || written(part) : pretty(written(part))}
        {part.state === "streaming" && <Caret />}
      </pre>
    </div>
  )
}

export {
  Caret,
  TextPartView,
  ThinkingPartView,
  ToolApproval,
  ToolCallPartView,
  ToolResultPartView,
  ToolStatusBadge,
}
