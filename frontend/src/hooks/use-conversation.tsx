import * as React from "react"

import { api, why } from "@/lib/api"
import { t } from "@/lib/i18n"
import { optimistic } from "@/lib/optimistic"
import type { Attached, ChatState, Queued, Role } from "@/lib/types"

import { useConsole } from "./use-console"
import { hearChats, nextId, type Entry, type Transcript } from "./use-transcript"

/* A conversation followed by something other than the tab.
 *
 * `ConsolePane` draws the conversation this tab follows: the drawer's, chosen
 * from the history and kept in `sessionStorage`. The panels of the Conversations
 * page each draw one of their own, side by side — so the same pane reads where
 * its conversation stands from here when it is inside a `ConversationScope`, and
 * from the console otherwise. Nothing of the pane is written twice: only the
 * state under it, which is the console's own (`use-transcript.ts`) narrowed to
 * one conversation that never changes — a panel showing another conversation
 * is another scope.
 *
 * What the stream says about this conversation moves this state; what it says
 * about the others moves nothing here. A `>` command typed in a panel is drawn
 * in that panel: the stream does not say who ran it, so the panel takes the
 * next one that starts after it asked. */

interface Scoped extends Transcript {
  /** Inside a panel: the pane leaves the conversation's choice to the page. */
  inPanel: boolean
}

const Context = React.createContext<Scoped | null>(null)

/** What `ConsolePane` draws: its panel's conversation, or the tab's. */
export function useConversation(): Scoped {
  const scoped = React.useContext(Context)
  const tab = useConsole()
  return scoped ?? { ...tab, inPanel: false }
}

/** Gives what it holds the conversation `id`, whatever the tab follows. */
export function ConversationScope({
  id,
  onDeleted,
  children,
}: {
  id: string
  /** The conversation is gone — here, in another tab, or by the assistant. */
  onDeleted: () => void
  children: React.ReactNode
}) {
  const value = useScopedConversation(id, onDeleted)
  return <Context.Provider value={value}>{children}</Context.Provider>
}

function useScopedConversation(id: string, onDeleted: () => void): Scoped {
  const { elsewhere, activity, commanding, runCommand, reloadState } = useConsole()
  const [chat, setChat] = React.useState<ChatState | null>(null)
  const [transcript, setTranscript] = React.useState<Entry[]>([])
  const [busy, setBusy] = React.useState(false)
  const [stopping, setStopping] = React.useState(false)
  const [queue, setQueue] = React.useState<Queued[]>([])
  const [held, setHeld] = React.useState(false)
  const [limited, setLimited] = React.useState(false)
  // A command asked from this panel, whose start has not been heard yet.
  const asked = React.useRef(false)
  // The command this panel draws, while it runs.
  const running = React.useRef<number | null>(null)
  const deleted = React.useRef(onDeleted)
  React.useLayoutEffect(() => {
    deleted.current = onDeleted
  })

  const say = React.useCallback((role: Role, text: string) => {
    setTranscript((entries) => [...entries, { id: nextId(), at: Date.now(), kind: "turn", role, text }])
  }, [])

  const read = React.useCallback(
    async (whole: boolean) => {
      try {
        const payload = await api.chat(id)
        setChat(payload)
        if (!whole) return
        setBusy(Boolean(payload.busy))
        setStopping(Boolean(payload.stopping))
        setQueue(payload.queue ?? [])
        setHeld(Boolean(payload.held))
        setLimited(Boolean(payload.limited))
        if (payload.unread) void api.readChat(id).catch(() => {})
      } catch (error) {
        if (whole) say("error", why(error))
      }
    },
    [id, say]
  )

  React.useEffect(() => {
    void read(true)
  }, [read])

  React.useEffect(
    () =>
      hearChats((heard) => {
        if ("command" in heard) {
          const event = heard.command
          if (event.stage === "started") {
            if (!asked.current) return
            asked.current = false
            const entry = nextId()
            running.current = entry
            setTranscript((entries) => [
              ...entries,
              { id: entry, at: Date.now(), kind: "command", argv: event.argv, lines: [], code: null },
            ])
            return
          }
          const entry = running.current
          if (entry === null) return
          if (event.stage === "ended") running.current = null
          setTranscript((entries) =>
            entries.map((one) =>
              one.id !== entry || one.kind !== "command"
                ? one
                : event.stage === "line"
                  ? { ...one, lines: [...one.lines, event.text] }
                  : { ...one, code: event.code }
            )
          )
          return
        }
        const event = heard.chat
        if (event.id !== id) return
        switch (event.stage) {
          case "deleted":
            deleted.current()
            return
          case "renamed":
          case "model":
            void read(false)
            return
          case "queue":
            setQueue(event.queue)
            setHeld(event.held)
            setLimited(event.limited)
            return
          case "sent":
            setBusy(true)
            setStopping(false)
            setLimited(false)
            return
          case "stopping":
            setStopping(true)
            return
          case "read":
          case "step":
            return
          default:
            // "answer", "failed" or "stopped": the turn is over, and this panel saw it.
            setBusy(false)
            setStopping(false)
            void api.readChat(id).catch(() => {})
            void reloadState()
            void read(false)
        }
      }),
    [id, read, reloadState]
  )

  const submit = React.useCallback(
    async (text: string, attachments: Attached[] = []) => {
      const line = text.trim()
      if (!line && !attachments.length) return false
      const command = line.startsWith(">")
      if (command) asked.current = true
      void optimistic({
        apply: () => {},
        request: async () => {
          if (command) await api.command(line.replace(/^\s*>/, ""))
          else await api.send(id, line, attachments.map((attachment) => attachment.id))
        },
        rollback: (error) => {
          asked.current = false
          say("error", why(error))
        },
        failure: command ? t("The command was not run") : t("The message was not sent"),
      })
      return true
    },
    [id, say]
  )

  const stopChat = React.useCallback(async () => {
    try {
      await api.stopChat(id)
    } catch (error) {
      say("error", why(error))
    }
  }, [id, say])

  // A panel shows one conversation: a new one is the page's, opened in a panel of its own.
  const newChat = React.useCallback(async () => {}, [])

  return React.useMemo<Scoped>(
    () => ({
      inPanel: true,
      chat,
      transcript,
      busy,
      commanding,
      stopping,
      queue,
      held,
      limited,
      elsewhere,
      activity,
      submit,
      newChat,
      stopChat,
      runCommand,
      say,
    }),
    [
      chat,
      transcript,
      busy,
      commanding,
      stopping,
      queue,
      held,
      limited,
      elsewhere,
      activity,
      submit,
      newChat,
      stopChat,
      runCommand,
      say,
    ]
  )
}
