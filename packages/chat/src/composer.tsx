import * as React from "react"

import { AttachButton, AttachmentStrip } from "./composer/attachment-strip.tsx"
import { MicButton, RecordingButtons, SendButton, StopButton } from "./composer/buttons.tsx"
import { CommandMenu, useCommands } from "./composer/command-menu.tsx"
import { Field } from "./composer/field.tsx"
import { RecordingMeter } from "./composer/recording-meter.tsx"
import { useAttachments } from "./composer/use-attachments.ts"
import { useDictation, type Dictation } from "./composer/use-dictation.ts"
import { useGrowing } from "./composer/use-growing.ts"
import { useStopOnEscape } from "./composer/use-stop-on-escape.ts"
import { canSend, completed, inserted, isCommand, pastedFiles } from "./lib/composer.ts"
import { useWords } from "./provider.tsx"
import type { ChatFile } from "./types.ts"
import { cn } from "./ui/cn.ts"

export type { Dictation }

/* The bar a message is written in — one block, everything it can carry inside.
 *
 * It used to be a form: a field, a row of buttons under it, a line of help
 * under that. A conversation bar is one rounded block that the words, the
 * files and the voice all go into, with the gestures on its lower edge — a +
 * to attach on the left, the microphone and a round arrow on the right. Those
 * are where everybody who has used a chat application looks for them.
 *
 * What it can do depends on what it is given, which is what makes it reusable:
 * no `upload`, no +; no `transcribe`, no microphone; no `commands`, no `>` mode.
 * A short thread can take it as it is and offer only the words.
 *
 * Each of these is its own part, under `composer/`: the files
 * (`use-attachments`, `attachment-strip`), the voice (`use-dictation`,
 * `recording-meter`), the `>` mode (`command-menu`) and the buttons. What is
 * left here is the field, and what binds them to it.
 */

export interface ComposerHandle {
  /** Files handed in from outside the bar — dropped on the drawer around it. */
  add: (files: File[]) => void
  /** Back to the field — after a stop, say. */
  focus: () => void
  /** Words written into the field, not sent, with `selection` selected (the caret at the end without one). */
  fill: (words: string, selection?: [number, number]) => void
}

/** `T` is what the application's `upload` hands back: a message carries it as it came. */
export interface ComposerProps<T extends ChatFile = ChatFile> {
  ref?: React.Ref<ComposerHandle> | undefined
  /** Says whether the message was taken, so the bar is emptied only then. */
  onSend: (text: string, attachments: T[]) => Promise<boolean>
  /** Given while there is something to stop: the arrow becomes Stop, and Escape presses it. */
  onStop?: (() => void) | undefined
  /** Stop was pressed; the end of the turn is on its way. */
  stopping?: boolean | undefined
  busy: boolean
  /** A `>` command is running: the next waits for it, whatever the turn is doing. */
  commanding?: boolean | undefined
  placeholder: string
  /** What a line starting with `>` may run. Without them, `>` is a character like any other. */
  commands?: readonly string[] | undefined
  upload?: ((file: File, name: string) => Promise<T>) | undefined
  discard?: ((id: string) => void) | undefined
  limitMb?: number | undefined
  transcribe?: ((audio: Blob) => Promise<string>) | undefined
  dictation?: Dictation | undefined
  /** What else the bar holds, beside the + : a model to choose, say. */
  tools?: React.ReactNode
  className?: string | undefined
}

export function Composer<T extends ChatFile = ChatFile>({
  ref,
  onSend,
  onStop,
  stopping = false,
  busy,
  commanding = false,
  placeholder,
  commands,
  upload,
  discard,
  limitMb = 25,
  transcribe,
  dictation,
  tools,
  className,
}: ComposerProps<T>) {
  const label = useWords().composer.transcribing
  const [text, setText] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const field = React.useRef<HTMLTextAreaElement>(null)
  const files = useAttachments({ upload, discard, limitMb })
  const { pending } = files
  const menu = useCommands(text, setText, commands)
  // Only a bar that was given commands reads one.
  const commandIn = (words: string) => commands !== undefined && isCommand(words)
  const ready = canSend({ text, attachments: pending, commanding, sending, command: commandIn(text) })

  const send = async (words = text) => {
    const command = commandIn(words)
    if (!canSend({ text: words, attachments: pending, commanding, sending, command })) return
    const carried = files.carriedWith(words, command)
    setSending(true)
    try {
      if (await onSend(words, carried)) {
        setText((current) => (current === words ? "" : current))
        if (!command) files.clear(pending)
      }
    } finally {
      setSending(false)
      field.current?.focus()
    }
  }

  const voice = useDictation({
    transcribe,
    dictation,
    onHeard: async (said) => {
      const next = inserted(text, said)
      setText(next)
      if (dictation?.send) await send(next)
      else field.current?.focus()
    },
  })
  const { recorder, recording, transcribing } = voice

  useStopOnEscape(field, { onStop, text, pending, busy })

  /* A filled field is focused with its selection once its words are in it: set
   * before, the selection would be on the words it held. Counted, so the same
   * words filled twice still put the caret back. */
  const selection = React.useRef<[number, number] | null>(null)
  const [filled, setFilled] = React.useState(0)
  React.useLayoutEffect(() => {
    const range = selection.current
    const element = field.current
    if (!range || !element) return
    selection.current = null
    element.focus()
    element.setSelectionRange(...range)
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the count is what says it was filled again
  }, [filled])
  const fill = React.useCallback((words: string, range?: [number, number]) => {
    selection.current = range ?? [words.length, words.length]
    setText(words)
    setFilled((count) => count + 1)
  }, [])

  React.useImperativeHandle(
    ref,
    () => ({ add: files.add, focus: () => field.current?.focus(), fill }),
    [files.add, fill]
  )

  // The field grows with what is written, up to a point.
  useGrowing(field, text, recording)

  const { command } = menu

  return (
    <div className={cn("relative mx-auto w-full max-w-3xl", className)}>
      <CommandMenu
        offered={menu.offered}
        choice={menu.choice}
        onPick={(verb) => {
          setText(completed(verb))
          field.current?.focus()
        }}
      />

      <div
        data-slot="composer"
        data-command={command || undefined}
        className={cn(
          "bg-card flex flex-col rounded-3xl border shadow-sm transition-[border-color,box-shadow]",
          "focus-within:border-ring/60 focus-within:ring-ring/20 focus-within:ring-[3px]",
          recording && "border-destructive/40"
        )}
      >
        <AttachmentStrip pending={pending} onRemove={files.remove} />

        {recording ? (
          <RecordingMeter seconds={recorder.seconds} levels={recorder.levels} />
        ) : (
          <Field
            ref={field}
            value={text}
            command={command}
            aria-label={placeholder}
            placeholder={transcribing ? label : placeholder}
            disabled={transcribing}
            onChange={(event) => {
              setText(event.target.value)
              menu.reopen()
            }}
            onPaste={(event) => {
              const pasted = pastedFiles(event.clipboardData)
              if (!pasted.length || !upload) return
              // A capture carries no text worth pasting; a copied file may
              // carry its name, which is not what was meant either.
              event.preventDefault()
              files.add(pasted, true)
            }}
            onKeyDown={(event) => {
              if (menu.onKey(event)) return
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send()
              }
            }}
          />
        )}

        <div className="flex items-center gap-1 px-2 pt-1 pb-2">
          {upload ? <AttachButton disabled={recording} onFiles={files.add} /> : null}
          {tools}
          <span className="flex-1" />

          {recording ? (
            <RecordingButtons
              canStop={recorder.state === "recording"}
              onCancel={recorder.cancel}
              onFinish={() => void voice.finish()}
            />
          ) : (
            <>
              {transcribe ? (
                <MicButton blocked={voice.blocked} transcribing={transcribing} onListen={() => void voice.listen()} />
              ) : null}
              {busy && onStop ? <StopButton stopping={stopping} onStop={onStop} /> : null}
              <SendButton busy={busy} command={command} ready={ready} sending={sending} onSend={() => void send()} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
