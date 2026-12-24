import type * as React from "react"
import { ChatProvider, type ChatKit, type Dictation } from "@ponos/chat"
import { toast } from "sonner"

import { why } from "@/lib/api"
import { attachedLine } from "@/lib/attached-line"
import { copy } from "@/lib/copy"
import { t, useT, useWording } from "@/lib/i18n"
import { stepTitle } from "@/lib/steps"

import { AttachedFile } from "./attached-file"

/* What the console gives `@ponos/chat`: its words, in the language it is read
 * in, its toasts, its clipboard, and what the package cannot know — what a tool
 * of a session does, and the line an imported ticket names a file with. */

const kit = (): ChatKit => ({
  words: {
    conversation: { label: t("Conversation"), last: t("Last message") },
    message: { user: t("You"), assistant: t("Assistant") },
    thinking: { streaming: t("Thinking…"), done: t("Thinking") },
    tool: {
      status: {
        pending: t("Waiting"),
        running: t("Running"),
        done: t("Done"),
        error: t("Failed"),
        approval: t("Approval needed"),
        denied: t("Denied"),
      },
      unnamed: t("Uses a tool"),
      name: t("Tool"),
      argumentsOf: (name) => t("Arguments of {{name}}", { name }),
      resultOf: (name) => (name ? t("Result of {{name}}", { name }) : t("Result of the tool")),
      result: t("Result"),
      failed: t("Failed"),
      approvalOf: (name) => t("Approval of the tool {{name}}", { name }),
      asks: t("The assistant asks to use"),
      approve: t("Approve"),
      deny: t("Deny"),
    },
    markdown: { copy: t("Copy"), copyCode: t("Copy the code"), copied: t("Copied") },
    composer: {
      send: t("Send"),
      sendLater: t("Send — it waits for Ponos to finish"),
      stop: t("Stop"),
      stopping: t("Stopping…"),
      attach: t("Attach a file"),
      attachHint: t("Attach a photo, a video or a document — or drop it, or paste it"),
      commands: t("Commands"),
      command: t("command"),
      dictate: t("Dictate"),
      recording: t("Recording"),
      stopRecording: t("Stop"),
      cancelRecording: t("Cancel"),
      transcribing: t("Transcribing…"),
      dictationOff: t("Dictation is not available"),
      microphoneMissing: t("This browser gives the page no microphone"),
      microphoneBlocked: t("The microphone is blocked for this page — allow it in the browser's site settings"),
      microphoneFailed: t("The microphone could not be opened"),
      nothingHeard: t("Nothing was heard"),
      transcriptionFailed: t("The recording could not be transcribed"),
    },
    files: {
      remove: (name) => t("Remove {{name}}", { name }),
      open: (name) => t("Open {{name}}", { name }),
      close: t("Close"),
      opened: t("A file sent to the workspace"),
      failed: (name) => t("“{{name}}” could not be attached", { name }),
      refused: (name) => t("“{{name}}” is not a file the workspace can take", { name }),
      kinds: t("Images (png, jpg, webp, gif), videos (mp4, webm, mov) and documents (pdf, txt, md, csv, json, docx, xlsx)."),
      tooBig: (name, limit) => t("“{{name}}” is over {{limit}} MB", { name, limit: String(limit) }),
      limit: t("The limit is web.attachment_max_mb, in the settings."),
    },
    models: {
      label: t("Model of this conversation"),
      search: t("Search a model…"),
      reading: t("Reading the models…"),
      none: t("No such model"),
    },
    history: {
      label: t("Conversations"),
      reading: t("Reading the conversations…"),
      empty: t("No conversation yet."),
      untitled: t("Untitled conversation"),
      current: t("open"),
    },
  },
  copy,
  notify: (kind, title, description) =>
    void (kind === "error" ? toast.error(title, { description }) : toast.message(title, { description })),
  explain: why,
  describeTool: (call) => {
    const { title, subtitle } = stepTitle(call)
    return { title: t(title), subtitle }
  },
  ownLine: {
    reads: (line) => attachedLine(line) !== null,
    draw: (line) => {
      const named = attachedLine(line)
      return named ? <AttachedFile named={named} /> : null
    },
  },
})

/* One for the whole page: every message reads it, and a new object is every
 * message drawn again. Made again when the words change, and only then. */
let made: { wording: string; kit: ChatKit } | undefined

export function ConsoleChat({ children }: { children: React.ReactNode }) {
  const wording = useWording()
  if (made?.wording !== wording) made = { wording, kit: kit() }
  return <ChatProvider kit={made.kit}>{children}</ChatProvider>
}

/** Whether the server can transcribe, its reason in the page's language: it says it in English. */
export function useDictation(said: Dictation | null | undefined): Dictation {
  const t = useT()
  return { ready: false, send: false, ...said, why: said?.why ? t(said.why) : "" }
}
