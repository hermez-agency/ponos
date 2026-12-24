import type { ToolStatus } from "./types.ts"

/**
 * Every word the package says, given by the application in the reader's
 * language: none has a default, so a sentence nobody translated is a type
 * error rather than a word of English in a French page.
 *
 * A sentence that holds a name is a function, so that the application's own
 * i18n writes it. Whatever only one product says — a price, a ticket — is not
 * here: it comes in through a slot of the component.
 */
export interface ChatWords {
  conversation: {
    /** What the list of messages is called, for whoever hears the page rather than sees it. */
    label: string
    /** The way back to the last message. */
    last: string
  }
  message: { user: string; assistant: string }
  thinking: {
    /** Over a thought still arriving. */
    streaming: string
    done: string
  }
  tool: {
    status: Record<ToolStatus, string>
    /** The title of a step nothing better is known of. */
    unnamed: string
    /** Before a tool's technical name, once its step is open. */
    name: string
    argumentsOf: (name: string) => string
    /** Without a name when the call is not in the message. */
    resultOf: (name?: string) => string
    result: string
    failed: string
    approvalOf: (name: string) => string
    /** Followed by the tool's name. */
    asks: string
    approve: string
    deny: string
  }
  markdown: { copy: string; copyCode: string; copied: string }
  composer: {
    send: string
    /** Over the arrow while an answer is on its way: the message will wait. */
    sendLater: string
    stop: string
    stopping: string
    attach: string
    /** What can be attached, and how. */
    attachHint: string
    commands: string
    /** The mark of a bar holding a command rather than a sentence. */
    command: string
    dictate: string
    recording: string
    stopRecording: string
    cancelRecording: string
    transcribing: string
    dictationOff: string
    microphoneMissing: string
    microphoneBlocked: string
    microphoneFailed: string
    nothingHeard: string
    transcriptionFailed: string
  }
  files: {
    remove: (name: string) => string
    open: (name: string) => string
    close: string
    /** What a file opened in full is, for whoever is told the page rather than shown it. */
    opened: string
    failed: (name: string) => string
    refused: (name: string) => string
    /** The kinds that are taken, said under a refusal. */
    kinds: string
    tooBig: (name: string, limitMb: number) => string
    /** Where the limit comes from, said under a refusal. */
    limit: string
  }
  models: {
    /** What the button that opens the list is called. */
    label: string
    search: string
    reading: string
    none: string
  }
  history: {
    label: string
    reading: string
    empty: string
    untitled: string
    /** Beside the conversation on the screen. */
    current: string
  }
}
