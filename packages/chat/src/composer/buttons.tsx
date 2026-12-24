import type * as React from "react"
import { ArrowUpIcon, Loader2Icon, MicIcon, MicOffIcon, SquareIcon, XIcon } from "lucide-react"

import { useWords } from "../provider.tsx"
import { Button } from "../ui/button.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip.tsx"

/* The gestures on the right of the bar's lower edge: the microphone, Stop and
 * the round arrow — or, while it records, Cancel and Stop the recording. */

export function RecordingButtons({
  canStop,
  onCancel,
  onFinish,
}: {
  canStop: boolean
  onCancel: () => void
  onFinish: () => void
}): React.JSX.Element {
  const words = useWords().composer
  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
        <XIcon />
        {words.cancelRecording}
      </Button>
      <Button type="button" size="sm" disabled={!canStop} onClick={onFinish}>
        <SquareIcon className="fill-current" />
        {words.stopRecording}
      </Button>
    </>
  )
}

export function MicButton({
  blocked,
  transcribing,
  onListen,
}: {
  /** Why it is greyed out, or nothing. */
  blocked: string
  transcribing: boolean
  onListen: () => void
}): React.JSX.Element {
  const words = useWords().composer
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          /* A span around it, because a disabled button says nothing
            on hover — and the reason is the point of greying it. */
          <span tabIndex={blocked ? 0 : -1} className="inline-flex rounded-full">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label={blocked || `${words.dictate} (Alt+Shift+M)`}
              disabled={Boolean(blocked) || transcribing}
              onClick={onListen}
            >
              {transcribing ? <Loader2Icon className="animate-spin" /> : blocked ? <MicOffIcon /> : <MicIcon />}
            </Button>
          </span>
        }
      />
      <TooltipContent side="top" className="max-w-64">
        {blocked || `${words.dictate} · Alt+Shift+M`}
      </TooltipContent>
    </Tooltip>
  )
}

/* Beside the arrow and not in its place: the assistant can be told something
 * more while it works, and Stop stays where it was pressed. Pressed twice, it was
 * pressed once: the second click lands on a button already saying it is
 * stopping. */
export function StopButton({ stopping, onStop }: { stopping: boolean; onStop: () => void }): React.JSX.Element {
  const words = useWords().composer
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            data-slot="composer-stop"
            data-stopping={stopping || undefined}
            aria-label={stopping ? words.stopping : words.stop}
            aria-keyshortcuts="Escape"
            disabled={stopping}
            onClick={onStop}
          >
            {stopping ? <Loader2Icon className="animate-spin" /> : <SquareIcon className="size-3.5 fill-current" />}
          </Button>
        }
      />
      <TooltipContent side="top">{stopping ? words.stopping : `${words.stop} · Esc`}</TooltipContent>
    </Tooltip>
  )
}

export function SendButton({
  busy,
  command,
  ready,
  sending,
  onSend,
}: {
  busy: boolean
  command: boolean
  ready: boolean
  sending: boolean
  onSend: () => void
}): React.JSX.Element {
  const words = useWords().composer
  return (
    <Button
      type="button"
      size="icon-sm"
      data-slot="composer-send"
      data-busy={busy || undefined}
      aria-label={words.send}
      title={busy && !command ? words.sendLater : words.send}
      disabled={!ready}
      onClick={onSend}
    >
      {sending ? <Loader2Icon className="animate-spin" /> : <ArrowUpIcon className="size-4.5" />}
    </Button>
  )
}
