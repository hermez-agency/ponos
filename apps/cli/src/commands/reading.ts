/** What a ticket's sessions left: `logs` and `show` — `commands/reading.py`. */

import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs"
import { join } from "node:path"
import { StringDecoder } from "node:string_decoder"
import { setTimeout as after } from "node:timers/promises"

import { cents, head, trim } from "@ponos/core"
import { journalPath, journalTail } from "@ponos/daemon/log.js"
import { byCodePoint, DatabaseError, getTicket, isDatabaseFailure, listRuns, logsDir, resolveTicket } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { BOLD, colourOf, complain, dim, publicName, RESET, say } from "../terminal.ts"
import { findTicket } from "./acting.ts"

/**
 * Does this log belong to that ticket, however the ID was pasted? Log files are named by the
 * ticket's *last* eight characters, which is not what somebody copying an ID has in hand.
 */
function names(reference: string, file: string): boolean {
  const last = trim(reference).replace(/\/+$/, "").split("/").at(-1) ?? ""
  const probe = last.split("-").at(-1) ?? ""
  return [probe, probe.length >= 8 ? probe.slice(-8) : ""].some((form) => form !== "" && file.includes(form))
}

type Runs = ReturnType<typeof listRuns>

/** A ticket's runs, newest first — none, said, if they cannot be read. */
function runsOf(here: Here, ticket = ""): Runs {
  try {
    return listRuns(here.board(), ticket)
  } catch (error) {
    if (!(error instanceof DatabaseError || isDatabaseFailure(error))) throw error
    complain(dim(`(the run journal cannot be read: ${(error as Error).message})`))
    return []
  }
}

/** One line per run, and the log that holds all of it. */
function printRuns(here: Here, runs: Runs): number {
  if (runs.length === 0) say("No run in the journal yet.")
  for (const { cost_usd: cost, ended_at, log, reason, started_at, status, steps, ticket, title } of runs) {
    const outcome = status || (ended_at ? "?" : "running")
    const started = started_at.slice(0, 16).replace("T", " ")
    say(
      `  ${colourOf(outcome)}${outcome.padEnd(9)}${RESET} ${started}  ${publicName(here.board(), ticket)}  ${title}  ` +
        dim(`${steps} steps${cost ? ` · $${cents(cost)}` : ""}`),
    )
    if (reason) say(`            ${dim(head(reason, 90))}`)
    if (log) say(`            ${dim(join(logsDir(here.state), log))}`)
  }
  return 0
}

const TURN = 500

/** The end of ponos.log, and what is written next when it is followed. */
async function service(here: Here, follow: boolean): Promise<number> {
  const path = journalPath(here.state)
  if (!existsSync(path)) {
    say("No service log yet.")
    return 0
  }
  complain(dim(path))
  for (const line of journalTail(here.state, 200)) say(line)
  if (follow) await following(path, { from: "end", print: say })
  return 0
}

interface Following {
  from: "start" | "end"
  /** Once what is there was read. */
  until?: "end"
  print: (line: string) => void
}

/**
 * A file read line by line as it grows. Turned over by whoever wrote past a megabyte, it is the
 * new one that is read, from its start.
 */
async function following(path: string, { from, print, until }: Following): Promise<void> {
  let held = openSync(path, "r")
  let at = from === "end" ? fstatSync(held).size : 0
  let decoder = new StringDecoder("utf8")
  let rest = ""
  const piece = Buffer.alloc(65_536)
  try {
    for (;;) {
      const count = readSync(held, piece, 0, piece.length, at)
      if (count > 0) {
        at += count
        const pieces = (rest + decoder.write(piece.subarray(0, count))).split("\n")
        rest = pieces.pop() ?? ""
        for (const line of pieces) print(line)
        continue
      }
      if (until) {
        if (rest) print(rest)
        return
      }
      const now = statSync(path, { throwIfNoEntry: false })
      if (now && now.ino !== fstatSync(held).ino) {
        closeSync(held)
        held = openSync(path, "r")
        ;[at, rest, decoder] = [0, "", new StringDecoder("utf8")]
        continue
      }
      await after(TURN)
    }
  } finally {
    closeSync(held)
  }
}

function printEvent(line: string): void {
  const shown = rendered(line)
  if (shown) say(shown)
}

export async function logs(here: Here, given: Values): Promise<number> {
  const follow = given.flag("follow")
  // Ctrl-C is how somebody stops following: it is no failure.
  if (follow) process.prependOnceListener("SIGINT", () => process.exit(0))
  if (given.flag("service")) return service(here, follow)
  const asked = given.text("ticket") ?? ""
  if (given.flag("runs")) return printRuns(here, runsOf(here, asked))
  const folder = logsDir(here.state)
  const files = readdirSync(folder).filter((name) => name.endsWith(".jsonl") && !name.startsWith(".")).toSorted(byCodePoint)
  let target = files.at(-1)
  if (!target) {
    say("No log yet.")
    return 0
  }
  if (asked) {
    const ticket = resolveTicket(here.board(), asked)?.id ?? asked
    // The journal knows a ticket's runs whatever their log is called; the names of the files are
    // what is left for runs older than the journal.
    const written = runsOf(here, ticket).filter(({ log }) => log)
    target = written.find(({ log }) => existsSync(join(folder, log)))?.log ?? files.findLast((name) => names(ticket, name))
    if (!target) {
      complain(written.length > 0 ? "Log removed by the rotation" : `No log for ${ticket}`)
      return 1
    }
  }
  const path = join(folder, target)
  complain(dim(path))
  if (given.flag("raw")) {
    say(readFileSync(path, "utf8"))
    return 0
  }
  await following(path, { from: "start", print: printEvent, ...(!follow && { until: "end" }) })
  return 0
}

interface Block {
  type?: string
  text?: string
  name?: string
  input?: Record<string, unknown>
}

/** One line of the stream, reduced to what reads. */
function rendered(line: string): string {
  let event: { type?: string; message?: { content?: Block[] }; total_cost_usd?: number; num_turns?: number }
  try {
    event = JSON.parse(line)
  } catch {
    return ""
  }
  if (event.type === "result") {
    return `${BOLD}— end —${RESET} ${event.num_turns ?? 0} turns · $${(event.total_cost_usd || 0).toFixed(3)}`
  }
  if (event.type !== "assistant") return ""
  const pieces = (event.message?.content ?? []).flatMap(({ input = {}, name = "?", text = "", type }) => {
    if (type === "text") return trim(text) ? [trim(text)] : []
    if (type !== "tool_use") return []
    const hint = input["file_path"] || input["command"] || input["pattern"] || ""
    return [dim(`· ${name} ${head(String(hint), 100)}`)]
  })
  return pieces.join("\n")
}

/**
 * One ticket: its mission, its result and its journal — or, with `--result`, its result alone,
 * as it is, so that it can be piped.
 */
export function show(here: Here, given: Values): number {
  const record = findTicket(here, given.text("ticket") ?? "")
  if (!record) return 1
  const { after: awaited, id, journal, mission, result, scheduled, status, title } = record
  if (given.flag("result")) {
    if (!trim(result)) {
      complain(`No result rendered for ${title}`)
      return 1
    }
    say(trim(result))
    return 0
  }
  const board = here.board()
  say(`${BOLD}${title}${RESET}  ${dim(`#${publicName(board, id)} · ${status}`)}`)
  if (scheduled) say(`  ${dim(`not before ${scheduled}`)}`)
  if (awaited.length > 0) {
    const named = awaited.map((key) => {
      const found = getTicket(board, key)
      return found ? `${publicName(board, key)} (${found.status})` : publicName(board, key)
    })
    say(`  ${dim(`after ${named.join(", ")}`)}`)
  }
  for (const [heading, text] of [["Mission", mission], ["Result", result], ["Journal", journal]] as const) {
    if (trim(text)) say(`\n${BOLD}${heading}${RESET}\n\n${trim(text)}`)
  }
  return 0
}
