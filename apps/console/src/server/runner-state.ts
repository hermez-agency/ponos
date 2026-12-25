/**
 * What the header says: the daemon, its places, the version, the spending — the `state` of
 * `web/overview.py`. Drawn again at every reconnection, so nothing here asks a remote.
 */

import { ACCEPTED, localStamp, round } from "@ponos/core"
import { type Config, which } from "@ponos/core/agent"
import { currentPause, followedSessions, historyTotals, lastPlaces, scheduler, Spending, waitedUntil } from "@ponos/db"

import type { PonosConsole } from "./console.ts"
import { OFFERED } from "./commands.ts"
import { daemonLabel } from "./machine/state.ts"

type Fields = Readonly<Record<string, unknown>>

const cents = (dollars: number) => round(dollars * 100) / 100
const word = (value: unknown): string => String(value ?? "")
const records = (value: unknown): Fields[] => (Array.isArray(value) ? value : [])

/** What the daemon last wrote of its places; the configured ones, all free, when it is not there. */
function placesOf(written: Fields, { runner }: Config) {
  const width = Number(written["width"]) || runner.max_concurrent
  const counted = Object.entries((written["projects"] ?? {}) as Record<string, Fields>)
  return {
    width,
    per_project: Number(written["per_project"]) || runner.max_concurrent_per_project,
    free: Number(written["free"] ?? width),
    busy: records(written["busy"]).map(({ ticket, title, project, kind, since }) => {
      return { ticket: word(ticket), title: word(title), project: word(project), kind: word(kind), since: Number(since) || 0 }
    }),
    projects: counted
      .toSorted(([one], [other]) => (one < other ? -1 : Number(one > other)))
      .map(([name, { busy, limit }]) => ({ name, busy: Number(busy ?? 0), limit: Number(limit ?? 0) })),
    queue: records(written["queue"]).map(({ ticket, title, project, why, detail }) => {
      return { ticket: word(ticket), title: word(title), project: word(project), why: word(why), detail: word(detail) }
    }),
  }
}

/** What holds for every conversation: what a message may carry, the dictation, the places. */
function chatDefaults({ web, openrouter }: Config, path: string | undefined) {
  const ready = openrouter.key !== ""
  return {
    attachments: { max_mb: web.attachment_max_mb, accepted: Object.keys(ACCEPTED).toSorted(), ffmpeg: which("ffmpeg", path) !== "" },
    dictation: {
      ready,
      why: ready ? "" : "Dictation is transcribed by OpenRouter: add an OpenRouter key in the settings",
      send: web.send_after_transcription,
    },
    // The conversations are not here yet (PON-890): none is ever answering.
    running: 0,
    limit: Math.max(1, web.chat_max_turns),
  }
}

/** `local`: the page asking is on this machine, where alone an update is started. */
export async function runnerState(console: PonosConsole, local: boolean) {
  const { board, commands, config, machine, state, upgrade } = console
  const { runner } = config
  const holder = scheduler(state)
  const written = holder ? lastPlaces(board) : null
  // Another daemon's, which it left when it died.
  const places: Fields = written && written["pid"] === holder?.pid ? written : {}
  const { handled, spend } = historyTotals(board)
  // The reserve counts as being out of credit: nothing starts, and here is when that changes.
  const credits = runner.wait_for_credits ? waitedUntil(board, "spent") || waitedUntil(board, "reserve") : 0
  const limit = config.budget.daily_usd
  const spent = limit > 0 ? new Spending(board, state, (line) => console.journal(line)).today() : 0
  const { version, ...commit } = console.version
  const offer = upgrade.offer(local)
  return {
    daemon: await daemonLabel(console),
    running: records(places["busy"]).length > 0 || followedSessions(board).length > 0,
    places: placesOf(places, config),
    sessions: console.sessionsNow(),
    credits,
    credits_at: credits ? localStamp(new Date(credits * 1000)).slice(11, 16) : "",
    // Asked of the history rather than of the note a run writes: said the moment it is reached.
    budget: limit > 0 && spent >= limit ? limit : 0,
    budget_spent: cents(spent),
    pause: currentPause(state),
    workspace_root: runner.workspace_root,
    interval_seconds: runner.interval_seconds,
    model: runner.model || "default",
    permission_mode: runner.permission_mode,
    claude: which("claude", machine.environment["PATH"]) !== "",
    version,
    commit,
    update: offer.available ? offer.latest : "",
    upgrade: offer,
    spend: cents(spend),
    handled,
    chat: chatDefaults(config, machine.environment["PATH"]),
    commands: OFFERED,
    busy: commands.busy,
  }
}
