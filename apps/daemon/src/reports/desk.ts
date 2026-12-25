/**
 * What writing on a ticket asks of a run — the half of `base.py` that `reports.py` leans on.
 *
 * What a run says goes to three places, and only the ticket is written from here. The bell,
 * the screen and the phones are `Outward` (`outside.ts` answers it, a test with lists), the
 * waits for credit are `CreditDesk`.
 */

import type { Verdict } from "@ponos/core"
import { isDatabaseFailure, type Ledger, type Masking, type Run, StoreError, type TicketRecord } from "@ponos/db"

import type { Channel } from "../channels/channel.ts"
import type { Desk } from "../desk.ts"
import type { LoginCheck } from "../provider.ts"
import type { Outcome } from "../session/outcome.ts"
import type { Reading } from "../usage.ts"

/** Where a moment of a run is told besides the ticket. Never asked in a dry run. */
export interface Outward {
  /** The console's bell, and the phones subscribed to it; it knows which moments ring. */
  ring: (rung: { verdict: Verdict; code: string; ticket: TicketRecord; title: string; text: string; name: string }) => void
  /** The screen of this machine, when the file wants it. */
  screen: (shown: Shown) => void
  /** Telegram and Slack, and how many took it; about a ticket, the thread an answer comes back by. */
  send: (text: string, about?: { ticket: string; title: string; ask: boolean }) => Promise<number>
  /** Where answers are read. */
  channels: () => Channel[]
  /** Once everything said so far has left, or was given up on. */
  settled: () => Promise<void>
}

export interface Shown {
  title: string
  text: string
  /** It stays on screen: something waits for you. */
  urgent?: boolean
  warning?: boolean
  link?: string
  pullRequest?: string
}

/** The run a ticket's session opened in the journal, and what it answered. */
export interface OpenRun extends Pick<Outcome, "answer" | "summary" | "caveats"> {
  run: Pick<Run, "end" | "event">
}

export interface ReportsDesk extends Pick<Desk, "board" | "config" | "voice" | "dryRun" | "say"> {
  readonly ledger: Ledger
  /** What is written on the board holds no key of the vault. */
  readonly masking: Pick<Masking, "mask">
  readonly outward: Outward
  /** The run open for each ticket in hand, by its id. */
  readonly journals: Map<string, OpenRun>
}

/** What a wait is about: each has its own moment. */
export type Wait =
  | "spent"
  | "reserve"
  | "budget"
  | "budget-near"
  | "usage-unknown"
  | "login"
  | "login-reminded"
  | "login-ending"
  | "unblock"
  | `unblock:${string}`

/**
 * The moments waited for, on disk so that the process after this one knows them — the notes of
 * `credits.py`. Every moment is in seconds since the epoch, 0 for none.
 */
export interface Waits {
  hold: (what: Wait, until: number) => void
  /** The same, unless it is already held; whether it was not. */
  holdOnce: (what: Wait, until: number) => boolean
  /** Until when, 0 once it has passed. */
  held: (what: Wait) => number
  /** Push a wait back, its beginning untouched. */
  extend: (what: Wait, until: number) => void
  since: (what: Wait) => number
  /** Lift it; whether there was one to lift. */
  release: (what: Wait) => boolean
}

/** What is left of the subscription, as Claude Code last read it. */
export interface Usage {
  /** The share of the window spent, in percent, and when it opens again; null when nobody could say. */
  used: () => Promise<{ percent: number; resetsAt: number } | null>
  /** Every window the reserve looks at; null when nobody could say. */
  read: () => Promise<Reading | null>
  /** When it last was read, 0 for never. */
  lastRead: () => number
  /** Did the sign-in's token run out? Stale is not lost: the CLI renews it when it is used. */
  tokenExpired: () => boolean
}

export interface CreditDesk extends ReportsDesk {
  readonly waits: Waits
  readonly usage: Usage
  /** What `claude auth status` says. */
  login: () => Promise<LoginCheck>
  /** What the sessions have cost since midnight, in dollars. */
  spentToday: () => number
}

/** A refusal of the board, as opposed to a mistake of ours. */
export function isRefusal(error: unknown): error is Error {
  return error instanceof StoreError || (error instanceof Error && isDatabaseFailure(error))
}
