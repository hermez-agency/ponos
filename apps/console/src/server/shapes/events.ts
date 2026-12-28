import { z } from "zod"

import { Board, BoardChanges } from "./board.ts"
import { AguiEvent, Attached, Queued } from "./conversation.ts"
import { HealthReport } from "./health.ts"
import { Bell } from "./notifications.ts"
import { Running, UpgradeProgress } from "./runner.ts"

export const ChatAnswer = z.object({
  id: z.string(),
  stage: z.enum(["answer", "failed"]),
  text: z.string(),
  ok: z.boolean().optional(),
  cost_usd: z.number().optional(),
  seconds: z.number().optional(),
  session_id: z.string().optional(),
})

export const ChatDeleted = z.object({
  id: z.string(),
  stage: z.literal("deleted"),
})

export const ChatModel = z.object({
  id: z.string(),
  stage: z.literal("model"),
  model: z.string().optional(),
})

export const ChatQueue = z.object({
  id: z.string(),
  stage: z.literal("queue"),
  queue: z.array(Queued),
  held: z.boolean(),
  limited: z.boolean(),
})

export const ChatRead = z.object({
  id: z.string(),
  stage: z.literal("read"),
})

export const ChatRenamed = z.object({
  id: z.string(),
  stage: z.literal("renamed"),
})

export const ChatSent = z.object({
  id: z.string(),
  stage: z.literal("sent"),
  text: z.string(),
  attachments: z.array(Attached).optional(),
  session_id: z.string(),
})

export const ChatStep = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string(),
  said: z.boolean().optional(),
  position: z.int().optional().describe("Where the step stands in its run, and when — only on a step read from the journal."),
  at: z.string().optional(),
  forkable: z.boolean().optional().describe("Whether a new session can start from this step — see `forks.py`."),
  stage: z.literal("step"),
})

export const ChatStopped = z.object({
  id: z.string(),
  stage: z.literal("stopped"),
  text: z.string(),
  seconds: z.number().optional(),
  session_id: z.string().optional(),
})

export const ChatStopping = z.object({
  id: z.string(),
  stage: z.literal("stopping"),
})

export const CommandEnded = z.object({
  stage: z.literal("ended"),
  code: z.int(),
})

export const CommandLine = z.object({
  stage: z.literal("line"),
  text: z.string(),
})

export const CommandStarted = z.object({
  stage: z.literal("started"),
  argv: z.array(z.string()),
})

export const NoticeEvent = z.object({
  where: z.string(),
  message: z.string(),
})

export const SessionsEvent = z.object({
  sessions: z.array(Running),
}).describe("The sessions running now — a state, replayed to every tab that connects.")

export const StepEvent = z.object({
  label: z.string(),
  detail: z.string(),
  said: z.boolean().optional(),
  position: z.int().optional().describe("Where the step stands in its run, and when — only on a step read from the journal."),
  at: z.string().optional(),
  forkable: z.boolean().optional().describe("Whether a new session can start from this step — see `forks.py`."),
  source: z.string(),
  log: z.string(),
})

export const TalkEvent = z.object({
  role: z.enum(["you", "workspace", "runner", "error", "command", "stopped"]).describe("`stopped`: a turn of the workspace you ended, and what it had said by then. `runner`: what Ponos wrote on a ticket, in its discussion."),
  text: z.string(),
  at: z.string().optional(),
  attachments: z.array(Attached).optional(),
  id: z.string().optional().describe("The id the page gave a message it sent, or the one of a turn's answer."),
  parts: z.array(z.record(z.string(), z.unknown())).optional().describe("What a turn of the workspace streamed, as TanStack AI's `UIMessage` parts."),
  seconds: z.number().optional(),
  cost: z.number().optional().describe("In dollars, what the turn cost."),
  ticket: z.string(),
})

export const SyncEvent = z.object({
  synced_at: z.string(),
  reconciled_at: z.string(),
  drift: z.int().describe("Tickets the last full read found the incremental reads had wrong."),
  pending: z.int(),
  failed: z.int(),
  conflicts: z.int(),
  error: z.string().describe("Why the last read failed, empty when it did not."),
}).describe("When the console last read the whole board, and what does not agree. `board.describe`.")

export const WorkflowsEvent = z.object({
  runs: z.array(z.string()),
}).describe("The executions of workflows that moved: a step, its ticket, their beginning or their end.")

export const Stream = z.object({
  board: Board.describe("Whole: on connecting, and when the columns changed."),
  changes: BoardChanges,
  sessions: SessionsEvent,
  notifications: Bell,
  step: StepEvent,
  chat: z.union([ChatRenamed, ChatDeleted, ChatRead, ChatModel, ChatSent, ChatQueue, ChatStep, ChatStopping, ChatStopped, ChatAnswer]),
  agui: AguiEvent,
  command: z.union([CommandStarted, CommandLine, CommandEnded]),
  talk: TalkEvent,
  sync: SyncEvent,
  upgrade: UpgradeProgress,
  health: HealthReport.describe("Checked again behind an answer past its time — see `Upkeep.health`."),
  workflows: WorkflowsEvent,
  notice: NoticeEvent,
}).describe("What `/api/events` sends: each event's data, under the event's name.")
