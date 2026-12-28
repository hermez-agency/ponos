import { z } from "zod"

export const Accepted = z.object({
  max_mb: z.number(),
  accepted: z.array(z.string()),
  ffmpeg: z.boolean(),
})

export const AguiEvent = z.object({
  event: z.record(z.string(), z.unknown()),
  thread: z.string().describe("The conversation the event is about: a page follows one."),
}).describe("One AG-UI event of a turn of the workspace, for the page's `useChat`.")

export const Attached = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["image", "video", "document"]),
  type: z.string(),
  size: z.int(),
}).describe("A file kept by the server for a message: what the transcript draws it from.")

export const Dictation = z.object({
  ready: z.boolean(),
  why: z.string(),
  send: z.boolean(),
})

export const Queued = z.object({
  id: z.string(),
  text: z.string(),
  at: z.string(),
  attachments: z.array(Attached).optional(),
}).describe("A message sent while the workspace was answering: waiting for its turn.")

export const Message = z.object({
  role: z.enum(["you", "workspace", "runner", "error", "command", "stopped"]).describe("`stopped`: a turn of the workspace you ended, and what it had said by then. `runner`: what Ponos wrote on a ticket, in its discussion."),
  text: z.string(),
  at: z.string().optional(),
  attachments: z.array(Attached).optional(),
  id: z.string().optional().describe("The id the page gave a message it sent, or the one of a turn's answer."),
  parts: z.array(z.record(z.string(), z.unknown())).optional().describe("What a turn of the workspace streamed, as TanStack AI's `UIMessage` parts."),
  seconds: z.number().optional(),
  cost: z.number().optional().describe("In dollars, what the turn cost."),
})

export const Chat = z.object({
  id: z.string().optional().describe("The console's own identifier of the open session, not Claude Code's."),
  title: z.string().optional(),
  model: z.string().optional().describe("The model the session was given; empty: the default of the settings."),
  model_in_use: z.string().optional().describe("What the next turn runs on: the session's own, else the default."),
  project: z.string().optional(),
  session_id: z.string(),
  turns: z.int(),
  resume_command: z.string(),
  stopping: z.boolean().optional().describe("Stop was pressed and the turn in flight has not ended yet."),
  attachments: Accepted.optional().describe("What a message may carry: the extensions the server keeps, and how heavy."),
  dictation: Dictation.optional().describe("Whether the microphone can be offered, and why not when it cannot."),
  queue: z.array(Queued).optional().describe("What was said while a turn ran, in order: sent one by one after it."),
  held: z.boolean().optional().describe("A turn ended before its time: the queue waits to be sent or thrown away."),
  busy: z.boolean().optional().describe("A turn of this conversation is in flight."),
  limited: z.boolean().optional().describe("Messages wait and nothing runs: every place is taken by other conversations."),
  unread: z.boolean().optional().describe("An answer nobody has read yet."),
  running: z.int().optional().describe("How many turns run now, in every conversation."),
  limit: z.int().optional().describe("How many may run at once (`Web.chat_max_turns`)."),
  messages: z.array(Message),
}).describe("The conversation as the page opens it: what was said, and where it stands.")

export const ChatDefaults = z.object({
  attachments: Accepted,
  dictation: Dictation,
  running: z.int().describe("How many turns run now, in every conversation."),
  limit: z.int().describe("How many may run at once (`Web.chat_max_turns`)."),
}).describe("What holds for every conversation: what a message may carry, the dictation, the places.")

export const Named = z.object({
  id: z.string(),
  name: z.string(),
})

export const OpenRouterModel = z.object({
  id: z.string(),
  name: z.string(),
  input: z.number().nullable().describe("Dollars per million tokens read, None when OpenRouter does not say."),
  output: z.number().nullable(),
  tools: z.boolean().describe("Whether it can use tools: Claude Code needs them to work."),
})

export const OpenRouterModels = z.object({
  configured: z.boolean(),
  models: z.array(OpenRouterModel),
  error: z.string(),
})

export const ChatModels = z.object({
  claude: z.array(Named),
  openrouter: OpenRouterModels,
  recent: z.array(z.string()).describe("Slugs and names the sessions last ran on, the latest first."),
  default: z.string(),
  in_use: z.string(),
}).describe("What the model picker offers.")

export const ChatSession = z.object({
  id: z.string(),
  title: z.string(),
  model: z.string(),
  project: z.string(),
  turns: z.int(),
  updated: z.string().describe("The last message's date, ISO."),
  busy: z.boolean().describe("A turn of it is answering now."),
  waiting: z.boolean().describe("A message waits for a place: every turn that may run is running."),
  unread: z.boolean().describe("It answered and nobody has read it."),
  matched: z.enum(["title", "content"]).optional().describe("With a search: found in the title, or deeper in the transcript."),
}).describe("One row of the Sessions page: a conversation the console has kept.")

export const ChatSessions = z.object({
  sessions: z.array(ChatSession),
})

export const ChatState = z.object({
  id: z.string().optional().describe("The console's own identifier of the open session, not Claude Code's."),
  title: z.string().optional(),
  model: z.string().optional().describe("The model the session was given; empty: the default of the settings."),
  model_in_use: z.string().optional().describe("What the next turn runs on: the session's own, else the default."),
  project: z.string().optional(),
  session_id: z.string(),
  turns: z.int(),
  resume_command: z.string(),
  stopping: z.boolean().optional().describe("Stop was pressed and the turn in flight has not ended yet."),
  attachments: Accepted.optional().describe("What a message may carry: the extensions the server keeps, and how heavy."),
  dictation: Dictation.optional().describe("Whether the microphone can be offered, and why not when it cannot."),
  queue: z.array(Queued).optional().describe("What was said while a turn ran, in order: sent one by one after it."),
  held: z.boolean().optional().describe("A turn ended before its time: the queue waits to be sent or thrown away."),
  busy: z.boolean().optional().describe("A turn of this conversation is in flight."),
  limited: z.boolean().optional().describe("Messages wait and nothing runs: every place is taken by other conversations."),
  unread: z.boolean().optional().describe("An answer nobody has read yet."),
  running: z.int().optional().describe("How many turns run now, in every conversation."),
  limit: z.int().optional().describe("How many may run at once (`Web.chat_max_turns`)."),
})

export const ChatThread = z.object({
  messages: z.array(z.record(z.string(), z.unknown())),
  activeRun: z.null().describe("Never a run to rejoin: its events come on `/api/events`."),
  interrupts: z.null(),
}).describe("A conversation as `useChat` hydrates it (TanStack AI's `ChatHydrationResult`). The messages are TanStack AI's `UIMessage`s, typed by the package and not here; what Ponos adds rides in `metadata.ponos`.")

export const CommandAccepted = z.object({
  argv: z.array(z.string()),
}).describe("A command started: what runs, as the stream's `started` says it again.")

export const Deleted = z.object({
  id: z.string(),
})

export const Detached = z.object({
  removed: z.string().describe("The file taken off the message, by its identifier."),
})

export const Talk = z.object({
  id: z.string(),
  mention: z.string(),
  messages: z.array(Message),
  waiting: z.boolean().describe("The last word on the page is a question a run asked, still unanswered."),
})

export const Transcribed = z.object({
  text: z.string(),
  language: z.string(),
}).describe("What a recording said, and the language it was heard in — empty: Whisper's guess.")
