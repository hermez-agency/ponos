import * as React from "react"

import {
  ChatConversation,
  ChatMessage,
  ChatProvider,
  Composer,
  History,
  ModelPicker,
  type ChatFile,
  type ChatKit,
  type ChatMessageData,
  type HistoryItem,
} from "../src/index.ts"
import { Button } from "../src/ui/button.tsx"
import { WORDS, type Language } from "./words.ts"

/* The package alone: no server, no model, nothing of a product.
 *
 * It opens empty, and a sentence sent is answered by a canned turn that holds
 * every shape a message has — a thought, a step, Markdown, a code block — so
 * that each can be looked at in either language. */

/** What this page says itself; the rest is the package's, in `words.ts`. */
const PAGE = {
  en: {
    empty: "Nothing here yet. Write something.",
    placeholder: "Write a message",
    model: "Default model",
    step: "Reads a file",
    thought: "The example has no model: this turn was written in advance.",
    answer: "Here is **what a message holds**:\n\n- a list,\n- a [link](https://the-ponos.app),\n- some code.",
    other: "Another conversation",
  },
  fr: {
    empty: "Rien ici pour l'instant. Écrivez quelque chose.",
    placeholder: "Écrire un message",
    model: "Modèle par défaut",
    step: "Lit un fichier",
    thought: "L'exemple n'a pas de modèle : ce tour est écrit d'avance.",
    answer: "Voici **ce que contient un message** :\n\n- une liste,\n- un [lien](https://the-ponos.app),\n- du code.",
    other: "Une autre conversation",
  },
} satisfies Record<Language, Record<string, string>>

const CODE = '\n\n```ts\nconst hello = (name: string) => `Hello ${name}`\n```'
const MODELS = ["Small", "Large"].map((name) => ({ id: name.toLowerCase(), name }))

function answerTo(text: string, number: number, page: (typeof PAGE)[Language]): ChatMessageData[] {
  return [
    { id: `user-${number}`, role: "user", parts: [{ type: "text", content: text }] },
    {
      id: `assistant-${number}`,
      role: "assistant",
      parts: [
        { type: "thinking", content: page.thought },
        {
          type: "tool-call",
          id: `call-${number}`,
          name: "Read",
          arguments: '{"path":"README.md"}',
          state: "input-complete",
        },
        { type: "tool-result", toolCallId: `call-${number}`, content: "# Example", state: "complete" },
        { type: "text", content: page.answer + CODE },
      ],
    },
  ]
}

export function App({ initial = "en" }: { initial?: Language }) {
  const [language, setLanguage] = React.useState(initial)
  const [messages, setMessages] = React.useState<ChatMessageData[]>([])
  const [model, setModel] = React.useState("")
  const [choosing, setChoosing] = React.useState(false)
  const [notice, setNotice] = React.useState("")
  const page = PAGE[language]
  const kit = React.useMemo<ChatKit>(
    () => ({
      words: WORDS[language],
      copy: (text) =>
        navigator.clipboard.writeText(text).then(
          () => true,
          () => false
        ),
      notify: (_kind, title, detail) => setNotice([title, detail].filter(Boolean).join(" — ")),
      describeTool: () => ({ title: PAGE[language].step, subtitle: "README.md" }),
    }),
    [language]
  )
  const conversations: HistoryItem[] = [
    { id: "here", title: "" },
    { id: "other", title: page.other },
  ]

  return (
    <ChatProvider kit={kit}>
      <main lang={language} className="bg-background text-foreground flex h-dvh flex-col">
        <header className="flex items-center gap-2 border-b px-4 py-2">
          <h1 className="flex-1 text-sm font-medium">@ponos/chat</h1>
          {(["en", "fr"] as const).map((code) => (
            <Button
              key={code}
              size="sm"
              variant={code === language ? "secondary" : "ghost"}
              aria-pressed={code === language}
              onClick={() => setLanguage(code)}
            >
              {code}
            </Button>
          ))}
          <ModelPicker
            label={MODELS.find((one) => one.id === model)?.name ?? page.model}
            open={choosing}
            onOpenChange={setChoosing}
            value={model}
            reading={false}
            groups={[{ key: "all", heading: "Example", models: [{ id: "", name: page.model }, ...MODELS] }]}
            onPick={(id) => {
              setModel(id)
              setChoosing(false)
            }}
          />
          <History conversations={conversations} current="here" when={() => ""} onPick={() => setMessages([])} />
        </header>
        <ChatConversation empty={<p className="text-muted-foreground m-auto">{page.empty}</p>}>
          {messages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
        </ChatConversation>
        <footer className="px-3 pb-3">
          <p role="status" className="text-destructive px-2 text-xs">
            {notice}
          </p>
          <Composer
            busy={false}
            placeholder={page.placeholder}
            upload={async (file, name): Promise<ChatFile> => ({ id: name, name, kind: "document", size: file.size })}
            onSend={async (text) => {
              setNotice("")
              setMessages((said) => [...said, ...answerTo(text, said.length, page)])
              return true
            }}
          />
        </footer>
      </main>
    </ChatProvider>
  )
}
