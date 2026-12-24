import * as React from "react"

import { isTalkKey, micRefusal } from "../lib/composer.ts"
import { explained, useKit } from "../provider.tsx"
import { useRecorder } from "./use-recorder.ts"

/* The voice of a message bar: record, transcribe, and hand the words back.
 *
 * What becomes of the words is the bar's — `onHeard` — since only it knows
 * what is already typed and whether to send at once.
 */

export interface Dictation {
  ready: boolean
  /** Why it is not, in the reader's words; empty, the package's own sentence stands for it. */
  why: string
  /** Send as soon as the transcription is back, rather than leave it to be read. */
  send: boolean
}

export function useDictation({
  transcribe,
  dictation,
  onHeard,
}: {
  transcribe?: ((audio: Blob) => Promise<string>) | undefined
  dictation?: Dictation | undefined
  onHeard: (said: string) => Promise<void>
}) {
  const kit = useKit()
  const words = kit.words.composer
  const recorder = useRecorder()
  const [transcribing, setTranscribing] = React.useState(false)
  const recording = recorder.state !== "idle"

  const refusal = micRefusal(Boolean(dictation?.ready), recorder.access)
  const blocked =
    refusal === "dictation"
      ? dictation?.why || words.dictationOff
      : refusal === "unsupported"
        ? words.microphoneMissing
        : refusal === "denied"
          ? words.microphoneBlocked
          : ""

  const listen = async () => {
    if (blocked || !transcribe) return
    try {
      await recorder.start()
    } catch (error) {
      kit.notify?.("error", words.microphoneFailed, explained(kit, error))
    }
  }

  const finish = async () => {
    const audio = await recorder.stop()
    if (!audio || !transcribe) return
    setTranscribing(true)
    try {
      const said = await transcribe(audio)
      if (!said.trim()) {
        kit.notify?.("info", words.nothingHeard)
        return
      }
      await onHeard(said)
    } catch (error) {
      kit.notify?.("error", words.transcriptionFailed, explained(kit, error))
    } finally {
      setTranscribing(false)
    }
  }

  // The keyboard way to talk, and Escape to throw a recording away — caught
  // before the drawer hears it, which would close itself instead.
  const latest = React.useRef({ listen, finish, cancel: recorder.cancel, recording })
  React.useLayoutEffect(() => {
    latest.current = { listen, finish, cancel: recorder.cancel, recording }
  })
  React.useEffect(() => {
    if (!transcribe) return
    const listener = (event: KeyboardEvent) => {
      if (isTalkKey(event)) {
        event.preventDefault()
        if (latest.current.recording) void latest.current.finish()
        else void latest.current.listen()
      } else if (event.key === "Escape" && latest.current.recording) {
        event.preventDefault()
        event.stopPropagation()
        latest.current.cancel()
      }
    }
    window.addEventListener("keydown", listener, true)
    return () => window.removeEventListener("keydown", listener, true)
  }, [transcribe])

  return { recorder, recording, transcribing, blocked, listen, finish }
}
