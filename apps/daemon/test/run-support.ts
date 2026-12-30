/** A run that prepares and reports, on a throwaway board: what no ticket has ported yet is a list here. */

import { join } from "node:path"

import { describeEvent, Voice } from "@ponos/core"
import { type Config, consoleUrl, Http } from "@ponos/core/agent"
import {
  createTicket,
  Ledger,
  ProjectSettings,
  type Providers,
  Run,
  Spending,
  type TicketRecord,
  type TicketValues,
} from "@ponos/db"

import type { PreparationDesk } from "../src/preparation/desk.ts"
import type { OpenRun, Shown, Wait, Waits } from "../src/reports/desk.ts"
import type { Resources, RoomDesk } from "../src/reports/room.ts"
import { nowSeconds } from "../src/reports/time.ts"
import type { Outcome } from "../src/session/outcome.ts"
import { masking } from "./fake-claude.ts"
import { board, config, type Machine } from "./support.ts"

/** The waits of `credits.py`, in memory: PON-876 keeps them in `ponos.db`. */
export function waitsInMemory(): Waits & { kept: Map<Wait, { until: number; since: number }> } {
  const kept = new Map<Wait, { until: number; since: number }>()
  const held = (what: Wait) => {
    const until = kept.get(what)?.until ?? 0
    return until > nowSeconds() ? until : 0
  }
  const hold = (what: Wait, until: number) => void kept.set(what, { until, since: nowSeconds() })
  return {
    kept,
    held,
    hold,
    holdOnce: (what, until) => {
      if (held(what)) return false
      hold(what, until)
      return true
    },
    extend: (what, until) => {
      const row = kept.get(what)
      if (row) row.until = until
    },
    since: (what) => kept.get(what)?.since ?? 0,
    release: (what) => kept.delete(what),
  }
}

export interface Running extends Omit<PreparationDesk, "config">, Pick<RoomDesk, "resources" | "tidy"> {
  /** No console answers it: a case never reaches the one of the machine it runs on. */
  http: Http
  /** A case may set what no file does. */
  config: Config
  waits: ReturnType<typeof waitsInMemory>
  spending: Spending
  /** What it said in the log, showed on the screen, and sent to the phones. */
  said: string[]
  shown: Shown[]
  sent: string[]
  rung: string[]
  /** Which projects were asked for, and whether their clone could be fetched. */
  resolved: (readonly [string, boolean | undefined])[]
}

export interface Given extends Omit<Partial<PreparationDesk>, "waits" | "spending"> {
  text?: string
  /** What the vault of Ponos holds of the configuration, by its name there. */
  secrets?: Record<string, string>
  resources?: Partial<Resources>
  tidy?: RoomDesk["tidy"]
}

/** Every provider of a vault, each holding what the case says; one it does not name is locked. */
export function providersOf(held: Partial<Record<keyof Providers, Readonly<Record<string, string>>>> = {}): Providers {
  const one = (name: keyof Providers) => ({
    unavailable: () => "",
    read: (item: string) => {
      const values = held[name]
      if (!values) throw new Error("locked")
      return values[item] ?? ""
    },
  })
  return {
    env: one("env"),
    keyring: one("keyring"),
    pass: one("pass"),
    bitwarden: one("bitwarden"),
    ponos: one("ponos"),
  }
}

export function running(on: Machine, { text = "", secrets, resources, tidy, ...given }: Given = {}): Running {
  const held = given.board ?? board(on)
  const read = given.config ?? config(on, text, secrets)
  const told = { said: [] as string[], shown: [] as Shown[], sent: [] as string[], rung: [] as string[] }
  const resolved: Running["resolved"] = []
  const secret = masking()
  return {
    ...told,
    resolved,
    following: new Set(),
    board: held,
    config: read,
    settings: new ProjectSettings(held),
    voice: new Voice(read.runner.language),
    ledger: new Ledger(held, { mask: secret.mask, language: read.runner.language, console: consoleUrl(read) }),
    masking: secret,
    http: new Http({ fetch: () => Promise.reject(new Error("no console here")) }),
    dryRun: false,
    say: (message) => void told.said.push(message),
    outward: {
      ring: ({ code, verdict }) => void told.rung.push([verdict, code].filter(Boolean).join(" ")),
      screen: (shown) => void told.shown.push(shown),
      send: (message) => Promise.resolve(told.sent.push(message)),
      channels: () => [],
      settled: () => Promise.resolve(),
    },
    journals: new Map(),
    waits: waitsInMemory(),
    usage: { used: () => Promise.resolve({ percent: 0, resetsAt: 0 }), read: () => Promise.resolve(null), lastRead: () => 0, tokenExpired: () => false },
    login: () => Promise.resolve({ ok: true, said: "", endsAt: 0, answered: true }),
    spentToday: () => new Spending(held, on.state, () => {}).today(),
    spending: new Spending(held, on.state, (message) => void told.said.push(message)),
    workers: () => 2,
    granted: () => ({}),
    providers: providersOf(),
    githubEnvironment: () => Promise.resolve({}),
    browserMissing: () => "",
    resolver: {
      declares: () => true,
      resolve: (id, { fetch } = {}) => {
        resolved.push([id, fetch])
        return Promise.resolve({
          name: "Clone",
          path: join(on.root, "clone"),
          page_id: id,
          github: "",
          brief: "",
          note: "",
          cloned: "",
        })
      },
    },
    agentLabel: "ponos@here",
    takeProfiles: () => [],
    goalOf: () => ({ name: "", brief: "", criterion: "", due: "" }),
    secondAttempt: () => "",
    resources: { shortOfMemory: () => null, overloaded: () => null, shortOfDisk: () => null, ...resources },
    tidy: tidy ?? (() => Promise.resolve()),
    ...given,
  }
}

/** A ticket somebody wrote and made ready. */
export function ready(desk: Pick<Running, "board">, title: string, mission: string, values: TicketValues & { id?: string } = {}): TicketRecord {
  return createTicket(desk.board, title, { status: "ready", mission, ...values })
}

/** The run a session of that ticket opened, and what it answered. */
export function open(desk: Running, ticket: TicketRecord, answered: Partial<Outcome> = {}): OpenRun {
  const run = Run.start(desk.board, { ticket: ticket.id, title: ticket.title }, { describe: describeEvent })
  const opened = { run, answer: "", summary: "", caveats: [], ...answered }
  desk.journals.set(ticket.id, opened)
  return opened
}

export const commentsOn = ({ ledger }: Running, { id }: TicketRecord): string[] => ledger.comments(id).map(({ text }) => text)
