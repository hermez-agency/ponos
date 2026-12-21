import * as React from "react"
import { useChat, type UIMessage } from "@tanstack/ai-react"
import { PaperclipIcon, PencilIcon, SquarePenIcon } from "lucide-react"
import { ActionList } from "react-data-form"
import { generateLinkByResource, useNavigate } from "react-resource-view"
import { toast } from "sonner"

import { ChatConversation } from "@/components/chat/chat-conversation"
import { ChatMessage } from "@/components/chat/chat-message"
import type { ChatMessageData } from "@/components/chat/chat-types"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useConsole, type Entry } from "@/hooks/use-console"
import { useConversation } from "@/hooks/use-conversation"
import { hotkeyLabel, useHotkeys } from "@/hooks/use-hotkeys"
import { useSpeaker } from "@/hooks/use-speaker"
import { useVoiceMode } from "@/hooks/use-voice-mode"
import { connectionFor, ponosOf } from "@/lib/agui"
import { api, why } from "@/lib/api"
import { dayName, dayStarts, hourOf, momentOf } from "@/lib/days"
import { currentLanguage, useFrench, useT } from "@/lib/i18n"
import { cents, money } from "@/lib/numbers"
import { isAdmin } from "@/lib/role"
import { askedBefore, attachedTo, conversationLink, endsOf, markdownOf, ticketFrom } from "@/lib/said-actions"
import { closeTalk } from "@/lib/talk"
import { wordsOf } from "@/lib/voice-mode"
import type { Attached } from "@/lib/types"
import { cn } from "@/lib/utils"
import { clock } from "@/lib/worktime"
import { settingsHref } from "@/resources/settings"
import { tickets } from "@/resources/tickets"

import { AttachedGallery } from "./attachments"
import { ChatId } from "./chat-id"
import { Composer, type ComposerHandle } from "./composer"
import { ModelPicker } from "./model-picker"
import { ListenButton, VoiceModeButton, VoicePanel } from "./voice-mode"
import { Waiting } from "./queued"
import { Robot } from "./robot"
import { RetryButton, SAID_GROUP, SaidActions, saidWords } from "./said-actions"
import { Suggestions } from "./suggestions"
import { TouchedCards } from "./touched-cards"
import { TalkHistory } from "./talk-history"
import { Flow } from "./text"
import { Turn } from "./turn"
import { underWay, Working } from "./working"

/* A sentence talks to your workspace; a line that starts with `>` runs a
 * ponos command. Both land in the same transcript, because both are
 * things you did to the same machine — and a sentence can carry what you would
 * otherwise have had to describe: a screenshot, a PDF, a clip, your voice.
 *
 * The conversation is TanStack AI's `useChat`, on the server's AG-UI door
 * (`lib/agui.ts`), and drawn by Brand Assets' chat components: what Ponos
 * says, thinks and does arrives part by part — its words, each tool it calls
 * and what the tool answered — and is kept that way, so a conversation reopened
 * from the history reads as it was watched. The commands and the problems met
 * on the way are this page's own (`use-console`), drawn among the messages by
 * the time they were said.
 *
 * The files can arrive three ways, and the drawer takes all three: the + of the
 * bar, a paste, and a drop anywhere on the drawer — which is why the drop zone
 * is here and not in the bar, a strip too thin to aim a file at. */

/* One literal rather than two joined: it is also the key it is looked up by,
 * and a key nobody can search for is a key nobody translates. */
const WELCOME =
  "Ask me anything about your workspace — I can read your repositories, look at the board and create tickets. Type > followed by a command (>status, >list, >doctor) to use the CLI directly."

// The page's own language: what the person talking is reading, and so the
// likeliest one they are speaking. The server prefers `runner.language`.
const transcribe = async (audio: Blob) => (await api.transcribe(audio, currentLanguage())).text

const carriesFiles = (event: React.DragEvent) => event.dataTransfer.types.includes("Files")

export function ConsolePane() {
  const { reloadState } = useConsole()
  // The tab's conversation, or the one of the panel it is drawn in (`use-conversation.tsx`).
  const { newChat, chat, inPanel } = useConversation()
  const t = useT()
  const composer = React.useRef<ComposerHandle>(null)
  // A turn in flight is not interrupted by a new conversation: it goes on
  // answering in the one this tab leaves, and the list says so.
  const startOver = React.useCallback(async () => {
    await newChat()
    composer.current?.focus()
  }, [newChat])
  // In a panel the page chooses the conversations, and the shortcut stays the drawer's.
  useHotkeys(inPanel ? {} : { newChat: () => void startOver() })
  const shortcut = hotkeyLabel("newChat")
  const [dragging, setDragging] = React.useState(false)

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={(event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = "copy"
      }}
      onDragLeave={(event) => {
        // Leaving for a child is not leaving the drawer.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        setDragging(false)
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        setDragging(false)
        composer.current?.add(Array.from(event.dataTransfer.files))
      }}
    >
      {/* Only what can be done from here: the drawer already says where it
          is. Room at the right for the drawer's own close and its full-screen
          switch, which float over this corner. Creating a ticket is the
          board's job; here Ponos makes one when asked. */}
      <div className={cn("flex items-center gap-2 border-b py-2 pl-3.5", inPanel ? "pr-2" : "pr-12 sm:pr-20")}>
        {/* A panel says its conversation's title in its own header. */}
        <span
          className="text-muted-foreground min-w-0 flex-1 truncate text-sm font-medium"
          title={chat?.title || undefined}
        >
          {inPanel ? null : chat?.title || "Ponos"}
        </span>
        {chat?.session_id ? <ChatId id={chat.id ?? ""} label /> : null}
        <ModelPicker
          chat={chat?.id ?? ""}
          model={chat?.model_in_use ?? ""}
          onChosen={() => void reloadState()}
          settingsTo={settingsHref("models")}
        />
        {inPanel ? null : (
          <>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="opacity-70 hover:opacity-100"
              aria-label={t("Start a new conversation")}
              aria-keyshortcuts={shortcut.aria}
              onClick={() => void startOver()}
              data-new-chat
            >
              <SquarePenIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{`${t("Start a new conversation")} · ${shortcut.label}`}</TooltipContent>
        </Tooltip>
        <TalkHistory />
          </>
        )}
      </div>

      {/* One `useChat` per conversation: opening another one from the history,
          or starting a new one, hydrates a fresh one from the server. */}
      {chat?.id ? <Talk key={chat.id} threadId={chat.id} composer={composer} /> : <div className="flex-1" />}

      {dragging ? (
        <div className="bg-background/80 pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-2xl border-2 border-dashed border-primary backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-center">
            <PaperclipIcon className="text-primary size-8" />
            <p className="text-sm font-semibold">{t("Drop to attach to your message")}</p>
            <p className="text-muted-foreground text-xs">
              {t("Photos, videos and documents, up to {{limit}} MB each", {
                limit: String(chat?.attachments?.max_mb ?? 25),
              })}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/* The conversation and its message bar: `useChat`, and what is drawn of it. */
function Talk({
  threadId,
  composer,
}: {
  threadId: string
  composer: React.RefObject<ComposerHandle | null>
}) {
  const {
    transcript,
    chat,
    busy,
    commanding,
    stopping,
    queue,
    held,
    limited,
    elsewhere,
    submit,
    stopChat,
    say,
  } = useConversation()
  const { runner, projects } = useConsole()
  const t = useT()
  // The editing line and the ticket's link back say words fetched with the conversation.
  useFrench(saidWords)
  const navigate = useNavigate()
  const connection = React.useMemo(() => connectionFor(threadId), [threadId])
  const upload = React.useCallback((file: File, name: string) => api.attach(threadId, file, name), [threadId])
  const discard = React.useCallback((id: string) => void api.detach(threadId, id).catch(() => {}), [threadId])
  const { messages, sendMessage } = useChat({
    connection,
    threadId,
    persistence: true,
    live: true,
    onError: (error) => say("error", why(error)),
  })

  /* Back to the field once a stop has landed — in the tab that pressed it:
   * whoever pressed Stop was about to say what they meant instead. */
  const stoppedHere = React.useRef(false)
  const stop = React.useCallback(() => {
    stoppedHere.current = true
    void stopChat()
  }, [stopChat])
  React.useEffect(() => {
    if (busy || !stoppedHere.current) return
    stoppedHere.current = false
    composer.current?.focus()
  }, [busy, composer])

  /* Said now, through `useChat`, when nothing else is: its message appears at
   * once and the turn streams under it. A command, a message while Ponos is
   * still answering, and files without words go the way they always went —
   * the server's queue is where a message waits, so every tab sees it wait. */
  const full = elsewhere.running >= (chat?.limit ?? runner?.chat?.limit ?? 3)
  /* Your last message, back in the field to be said again: sent, it replaces
   * itself and what answered it (`Chat._rewind`), the files it carried with it. */
  const [editing, setEditing] = React.useState<{ id: string; attachments: string[] } | null>(null)
  const send = React.useCallback(
    async (text: string, attachments: Attached[] = []) => {
      const line = text.trim()
      if (editing && line && !line.startsWith(">")) {
        setEditing(null)
        const carried = [...editing.attachments, ...attachments.map((item) => item.id)]
        sendMessage(line, { body: { attachments: carried, replaces: editing.id } }).catch(() => {})
        return true
      }
      // Behind a turn, or with every place taken: the server's queue, which
      // every tab sees, rather than a message drawn here that would not start.
      if (!line || line.startsWith(">") || busy || queue.length || full) return submit(text, attachments)
      // Not waited for: it settles when the turn ends, and the field is free
      // as soon as the message has left. A refusal is said by `onError`.
      sendMessage(line, { body: { attachments: attachments.map((item) => item.id) } }).catch(
        () => {}
      )
      return true
    },
    [busy, queue.length, full, submit, sendMessage, editing]
  )

  /* The voice. One speaker for both ways in: the voice mode, and the Listen
   * button of an answer, which the mode takes over when it starts. */
  const speaker = useSpeaker({
    onError: (error) => toast.error(t("The voice could not speak"), { description: why(error) }),
  })
  const installVoice = async () => {
    const id = toast.loading(t("Installing the voice…"))
    try {
      await api.installExtra("voice")
      toast.success(t("The voice is installed"), { id })
    } catch (error) {
      toast.error(t("The voice could not be installed"), { id, description: why(error) })
    }
  }
  const voiceReady = Boolean(chat?.speech?.ready && chat?.dictation?.ready)
  const voice = useVoiceMode({
    ready: voiceReady,
    reason: (!chat?.speech?.ready ? chat?.speech?.why : chat?.dictation?.why) ?? "",
    speaker,
    transcribe,
    send: (text) => send(text),
    messages,
    busy,
  })
  const [readAloud, setReadAloud] = React.useState<string | null>(null)
  const wasSpeaking = React.useRef(false)
  React.useEffect(() => {
    if (wasSpeaking.current && !speaker.speaking) setReadAloud(null)
    wasSpeaking.current = speaker.speaking
  }, [speaker.speaking])
  /* One callback for the conversation's whole life, reading what it needs when
   * pressed: handed to every answer, a new one at each render — each streamed
   * chunk, each change of the console's state — would draw every message again. */
  const heard = React.useRef({ readAloud, speaker, t })
  React.useLayoutEffect(() => {
    heard.current = { readAloud, speaker, t }
  })
  const listen = React.useCallback(async (message: UIMessage) => {
    const { readAloud, speaker, t } = heard.current
    if (readAloud === message.id) {
      speaker.stop()
      setReadAloud(null)
      return
    }
    speaker.unlock()
    speaker.stop()
    void api.speakPlan("", currentLanguage(), false).catch(() => {})
    setReadAloud(message.id)
    try {
      const plan = await api.speakPlan(wordsOf(message.parts), currentLanguage(), true)
      if (!plan.sentences.length) setReadAloud(null)
      for (const sentence of plan.sentences) speaker.say(sentence, plan.language)
    } catch (error) {
      setReadAloud(null)
      toast.error(t("The answer could not be read aloud"), { description: why(error) })
    }
  }, [])
  const canListen = Boolean(chat?.speech?.ready) && voice.mode === "off"

  /* What a message offers besides Copy, its own: one callback each for the
   * conversation's whole life, like `listen`, reading what it needs when
   * pressed — and handed only to the message it is about, so that the end of
   * the conversation moving draws the two messages it moved past, not the rest. */
  const acting = React.useRef({ messages, sendMessage, chat, projects, navigate, t })
  React.useLayoutEffect(() => {
    acting.current = { messages, sendMessage, chat, projects, navigate, t }
  })
  const edit = React.useCallback(
    (message: UIMessage) => {
      setEditing({ id: message.id, attachments: attachedTo(message) })
      composer.current?.fill(markdownOf(message))
    },
    [composer]
  )
  const retry = React.useCallback((answer: UIMessage) => {
    const { messages, sendMessage } = acting.current
    const asked = askedBefore(messages, answer.id)
    if (!asked) return
    setEditing(null)
    sendMessage(markdownOf(asked), { body: { attachments: attachedTo(asked), replaces: asked.id } }).catch(
      () => {}
    )
  }, [])
  const makeTicket = React.useCallback(
    (answer: UIMessage) => {
      const { chat, projects, navigate, t } = acting.current
      const project = projects.find((one) => one.name === chat?.project)
      const label = chat?.title
        ? t("From the conversation “{{title}}”", { title: chat.title })
        : t("Open the conversation")
      const { title, body } = ticketFrom(markdownOf(answer), conversationLink(window.location.origin, threadId), label)
      closeTalk()
      void navigate({
        to: generateLinkByResource({
          resource: tickets,
          resourceAction: ActionList.create,
          defaultData: { title, body, ...(project?.id ? { project: project.id } : {}) },
        }),
      })
    },
    [threadId]
  )
  const ends = React.useMemo(() => endsOf(messages), [messages])
  const settled = !busy && !queue.length

  const said = React.useMemo(() => interleaved(messages, transcript), [messages, transcript])
  const opensDay = React.useMemo(() => dayStarts(said.map((one) => one.at)), [said])
  const last = messages[messages.length - 1]
  const answering = busy
  const { drawn, earlier, showEarlier, start } = useLatest(said)
  const { since, step } = React.useMemo(() => underWay(messages), [messages])

  return (
    <>
      <ChatConversation
        empty={
          <>
            <Turn role="workspace" text={t(WELCOME)} />
            <Suggestions
              onFill={(words, selection) => composer.current?.fill(words, selection)}
              onRun={(line) => void send(line)}
            />
          </>
        }
      >
        {earlier ? (
          <Button variant="ghost" size="sm" className="text-muted-foreground self-center" onClick={showEarlier} data-show-earlier>
            {t("Show earlier messages")}
          </Button>
        ) : null}
        {drawn.map(({ at, item }, index) => (
          <React.Fragment key={"parts" in item ? item.id : `local-${item.id}`}>
            {opensDay[start + index] ? <DayLine at={at} /> : null}
            {"parts" in item ? (
              <Said
                message={item}
                at={at}
                streaming={answering && item === last && item.role === "assistant"}
                onListen={canListen ? listen : undefined}
                listening={readAloud === item.id}
                onEdit={settled && ends.editable === item.id ? edit : undefined}
                onRetry={settled && ends.retryable === item.id ? retry : undefined}
                onTicket={makeTicket}
              />
            ) : (
              <Local entry={item} />
            )}
          </React.Fragment>
        ))}
        {answering ? <Working stopping={stopping} since={since} step={step} /> : null}
        {queue.length ? <Waiting chat={threadId} queue={queue} held={held} limited={limited} /> : null}
      </ChatConversation>

      <div className="px-3 pt-1 pb-3">
        {editing ? (
          <div data-slot="editing" className="text-muted-foreground mb-1 flex items-center gap-2 px-1 text-xs">
            <PencilIcon className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{t("Editing your last message: its answer will be replaced.")}</span>
            <Button type="button" variant="ghost" size="xs" onClick={() => setEditing(null)}>
              {t("Cancel")}
            </Button>
          </div>
        ) : null}
        {voice.mode !== "off" ? (
          <VoicePanel
            mode={voice.mode}
            levels={voice.levels}
            onInterrupt={voice.interrupt}
            onLeave={voice.leave}
          />
        ) : null}
        <Composer
          className={voice.mode !== "off" ? "mt-2" : undefined}
          ref={composer}
          busy={busy}
          commanding={commanding}
          onSend={send}
          onStop={answering ? stop : undefined}
          stopping={stopping}
          placeholder={t("Ask the workspace, or type >status")}
          commands={runner?.commands ?? []}
          upload={upload}
          discard={discard}
          limitMb={chat?.attachments?.max_mb ?? 25}
          transcribe={transcribe}
          dictation={
            chat?.dictation ?? { ready: false, why: t("Dictation is not available"), send: false }
          }
          tools={<VoiceModeButton
              on={voice.mode !== "off"}
              blocked={voice.blocked}
              onToggle={voice.toggle}
              onInstall={chat?.speech?.installable && isAdmin() ? () => void installVoice() : undefined}
            />}
        />
      </div>
    </>
  )
}

/* The messages and this page's own entries, in the order they were said, each
 * with that time — the one its hour and its line of day are drawn from.
 *
 * A message carries the time it was said (the server's, or the page's for one
 * just sent); an entry the time this page saw it. A message without one takes
 * the time of the one before it, so the conversation is never reordered. */
type Timed = { at: number; item: UIMessage | Entry }

function interleaved(messages: ReadonlyArray<UIMessage>, entries: Entry[]): Timed[] {
  let previous = 0
  const timed = messages.map((message): Timed => {
    const at = message.createdAt ? new Date(message.createdAt).getTime() : NaN
    previous = Number.isFinite(at) ? Math.max(at, previous) : previous
    return { at: previous, item: message }
  })
  const merged = [...timed]
  for (const entry of entries) {
    const index = merged.findIndex((other) => other.at > entry.at)
    merged.splice(index < 0 ? merged.length : index, 0, { at: entry.at, item: entry })
  }
  return merged
}

/* The last messages of a conversation, and the earlier ones when asked for.
 *
 * Five hundred messages are ten thousand nodes: out of sight they are not laid
 * out (`DRAWN_WHEN_SEEN`), but they are still styled, and in the page at every
 * keystroke. So a conversation opens on its last `PAGE` messages, and the button
 * over them draws `PAGE` more — where you were reading stays where it was on the
 * screen: the message that was first is held in place, whatever grew above it.
 * The window is counted from the end, so a message arriving at the bottom, the
 * one being followed, is always drawn. Ctrl+F finds what is drawn. */
const PAGE = 60

function useLatest<T>(said: T[]) {
  const [count, setCount] = React.useState(PAGE)
  const held = React.useRef<{ element: Element; top: number } | null>(null)
  React.useLayoutEffect(() => {
    const kept = held.current
    held.current = null
    if (!kept) return
    const scroller = kept.element.closest("[role=log]")
    if (scroller) scroller.scrollTop += kept.element.getBoundingClientRect().top - kept.top
  }, [count])
  const showEarlier = React.useCallback((event: React.MouseEvent<HTMLElement>) => {
    // The button's next sibling is the first message drawn.
    const element = event.currentTarget.nextElementSibling
    if (element) held.current = { element, top: element.getBoundingClientRect().top }
    setCount((count) => count + PAGE)
  }, [])
  const start = Math.max(0, said.length - count)
  return { drawn: start ? said.slice(start) : said, earlier: start > 0, showEarlier, start }
}

/* A message out of sight is neither laid out nor painted: a long conversation
 * costs what its visible part does at each keystroke. `auto` in the size keeps
 * the height it last had, so the scrollbar does not jump once it has been
 * seen; it stays in the page for Ctrl+F, which draws it when it finds it. */
const DRAWN_WHEN_SEEN = "[content-visibility:auto] [contain-intrinsic-size:auto_160px]"

/* One message of the conversation: Brand Assets' `ChatMessage`, with what
 * Ponos adds around it — its name and face over what it says, the files over
 * what you said, and under a turn how long it took and what it cost, or that
 * it was stopped, or what went wrong. */
const Said = React.memo(function Said({
  message,
  at,
  streaming,
  onListen,
  listening = false,
  onEdit,
  onRetry,
  onTicket,
}: {
  message: UIMessage
  /** When it was said, in ms; 0 when nobody knows. */
  at: number
  streaming: boolean
  /** Given when the voice can read this answer; not while the voice mode holds the conversation. */
  onListen?: (message: UIMessage) => void
  listening?: boolean
  /** Given to your last message, between two turns: back to the field, to be sent again. */
  onEdit?: (message: UIMessage) => void
  /** Given to a last turn that failed or was stopped: the message it answered, sent again. */
  onRetry?: (message: UIMessage) => void
  /** A ticket made of this answer. */
  onTicket?: (message: UIMessage) => void
}) {
  const t = useT()
  const ponos = ponosOf(message)
  if (message.role !== "user" && message.role !== "assistant") return null
  const drawn = message as unknown as ChatMessageData
  const words = message.parts.length > 0
  const markdown = markdownOf(message)

  // What you said wears its hour under it, shown on the hover — the answer, which
  // follows within the minute, wears it for good.
  if (message.role === "user")
    return (
      <div
        data-slot="said"
        data-role="you"
        className={cn("flex flex-col items-end gap-1.5", SAID_GROUP, DRAWN_WHEN_SEEN)}
      >
        {ponos.attachments?.length ? (
          <AttachedGallery items={ponos.attachments as Attached[]} align="end" />
        ) : null}
        {words ? <ChatMessage message={drawn} /> : null}
        {at > 0 ? (
          <SaidAt
            at={at}
            className="-mt-1 opacity-0 group-focus-within/said:opacity-100 group-hover/said:opacity-100 motion-safe:transition-opacity"
          />
        ) : null}
        <SaidActions text={markdown} align="end" onEdit={onEdit ? () => onEdit(message) : undefined} />
      </div>
    )

  // A span says what it measures — a bare « 8:34 » reads as the time of day —
  // and the cost stops at the cent, the exact figure a hover away.
  const stopped = ponos.role === "stopped"
  const took = ponos.seconds !== undefined ? clock(ponos.seconds) : undefined
  const footer = [
    stopped ? t("stopped by you") : "",
    took ? t(stopped ? "after {{time}}" : "answered in {{time}}", { time: t(took.key, took.params) }) : "",
  ].filter(Boolean)
  const cost = ponos.cost ? (
    <span title={money(ponos.cost, 4)} className="tabular-nums">
      {cents(ponos.cost)}
    </span>
  ) : null

  return (
    <div
      data-slot="said"
      data-role={ponos.role ?? "workspace"}
      className={cn("flex flex-col gap-2", SAID_GROUP, DRAWN_WHEN_SEEN)}
    >
      <div className="text-muted-foreground flex items-center gap-1.5 font-mono text-[0.65rem] font-semibold">
        <span className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-full">
          <Robot state="idle" size={18} still />
        </span>
        Ponos
      </div>
      {words ? <ChatMessage message={drawn} streaming={streaming} /> : null}
      {!streaming && ponos.touches?.length ? <TouchedCards touches={ponos.touches} /> : null}
      {words && !streaming && onListen ? (
        <ListenButton active={listening} onClick={() => onListen(message)} />
      ) : null}
      {ponos.error ? (
        <p role="alert" className="border-destructive/40 bg-destructive/10 text-destructive rounded-xl border px-3 py-2 text-sm">
          {ponos.error}
        </p>
      ) : null}
      {onRetry ? <RetryButton onClick={() => onRetry(message)} /> : null}
      {!streaming ? (
        <SaidActions text={markdown} onTicket={onTicket && markdown ? () => onTicket(message) : undefined} />
      ) : null}
      {footer.length || cost || (at > 0 && !streaming) ? (
        <p data-slot="said-footer" className="text-muted-foreground font-mono text-xs">
          {footer.join(" · ")}
          {footer.length && cost ? " · " : ""}
          {cost}
          {at > 0 && !streaming ? (
            <>
              {footer.length || cost ? " · " : ""}
              <SaidAt at={at} />
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  )
})

/** The hour a message was said, the full date and hour a hover away. */
function SaidAt({ at, className }: { at: number; className?: string }) {
  useT() // drawn again when the language changes
  const locale = currentLanguage() === "fr" ? "fr-FR" : "en-GB"
  return (
    <time
      data-slot="said-at"
      dateTime={new Date(at).toISOString()}
      title={momentOf(at, locale)}
      className={cn("text-muted-foreground font-mono text-xs tabular-nums", className)}
    >
      {hourOf(at, locale)}
    </time>
  )
}

/** Where a day of the conversation starts: « Today », « Yesterday » or the date. */
function DayLine({ at }: { at: number }) {
  const t = useT()
  const locale = currentLanguage() === "fr" ? "fr-FR" : "en-GB"
  const name = dayName(at, Date.now(), locale)
  return (
    <div data-slot="day-line" role="separator" className="text-muted-foreground flex items-center gap-3 text-xs font-medium">
      <span className="bg-border h-px flex-1" aria-hidden />
      <time dateTime={new Date(at).toISOString()} title={momentOf(at, locale)}>
        {"key" in name ? t(name.key) : name.date}
      </time>
      <span className="bg-border h-px flex-1" aria-hidden />
    </div>
  )
}

/* A command run from the bar, or a problem the page met: this page's own, and
 * never part of the conversation the server keeps. */
const Local = React.memo(function Local({ entry }: { entry: Entry }) {
  const t = useT()
  if (entry.kind === "turn") return <Turn role={entry.role} text={entry.text} />
  return (
    <div className="bg-card rounded-lg border px-3 py-2">
      <div className="text-muted-foreground mb-1 font-mono text-[0.7rem]">
        ponos {entry.argv.join(" ")}
      </div>
      <pre className="max-h-96 overflow-auto font-mono text-xs leading-relaxed whitespace-pre-wrap">
        {entry.lines.map((line, index) => (
          <React.Fragment key={index}>
            <Flow text={line} />
            {"\n"}
          </React.Fragment>
        ))}
        {entry.code ? `\n[${t("exit {{code}}", { code: String(entry.code) })}]` : ""}
      </pre>
    </div>
  )
})
