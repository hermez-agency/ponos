/**
 * The board: `ponos.db` read, and what the runner does with a discussion — `health/board.py`.
 *
 * Its shape is the code's own, so there is no column to look for: what can still go wrong is
 * the file not answering, and a schedule that cannot make its ticket or has stopped making it.
 */

import { runnerNames } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import { isDatabaseFailure, readSchedule, RUNNER_NAME, StoreError } from "@ponos/db"

import { declaredPath, declaredRepository } from "../projects.ts"
import { check, firstLineOf, type HealthCheck, type HealthDesk, minuteOf, reason } from "./check.ts"

const isUnread = (error: unknown): boolean => error instanceof StoreError || isDatabaseFailure(error)

type Asked = Pick<HealthDesk, "config" | "ledger">

export function boardChecks({ config, ledger }: Asked): HealthCheck[] {
  let count: number
  try {
    count = ledger.query("tickets").length
  } catch (error) {
    if (!isUnread(error)) throw error
    return [
      check("board.tickets", "error", "Board", "The board cannot be read.", {
        steps: ["Run `ponos doctor` again; if it says the same, see ponos.log."],
        evidence: reason(error).trim(),
      }),
    ]
  }
  return [
    check("board.tickets", "ok", "Board", "The board is ponos.db: {{count}} ticket(s).", { params: { count: String(count) } }),
    ...schedules(ledger),
    ...discussions(config),
  ]
}

const DAY = 86_400_000

/** What would keep a schedule's ticket from being born, and a runner that stopped making them. */
export function schedules(ledger: Pick<Asked["ledger"], "query">, now = new Date()): HealthCheck[] {
  let rows: ReturnType<typeof readSchedule>[]
  try {
    rows = ledger.query("schedules").map(readSchedule)
  } catch (error) {
    if (!isUnread(error)) throw error
    const evidence = firstLineOf(reason(error))
    return [check("board.schedules", "warn", "Schedules", "The schedules could not be read.", { evidence })]
  }
  if (rows.length === 0) return [check("board.schedules", "info", "Schedules", "No schedule written yet.")]
  return rows.map(({ active, cadence, name, next, problem }) => {
    const params = { schedule: name }
    const title = "Schedule “{{schedule}}”"
    if (problem) return check("board.schedule", "error", title, "This schedule cannot make a ticket.", { params, evidence: problem })
    if (!active) return check("board.schedule", "info", title, "Unticked.", { params })
    if (!next) {
      return check("board.schedule", "ok", title, "{{cadence}}, next on the next pass.", { params: { ...params, cadence } })
    }
    const when = minuteOf(next)
    // A `Next` a day behind is not a schedule running late: it is a runner that has stopped,
    // and this is the only place that would say so.
    if (now.getTime() - next.getTime() > DAY) {
      return check("board.schedule", "error", title, "Due since {{since}} and never born: the runner is not passing.", {
        params: { ...params, since: when },
        steps: ["Check that the runner runs: `ponos status`."],
      })
    }
    return check("board.schedule", "ok", title, "{{cadence}}, next on {{when}}.", { params: { ...params, cadence, when } })
  })
}

/** What the runner does with a discussion: answer it, and look at the blocked tickets again. */
export function discussions({ runner }: Pick<Config, "runner">): HealthCheck[] {
  const replies = runner.reply
    ? check(
        "settings.reply",
        "ok",
        "Replies",
        "It answers when you write to it: {{names}}. Per ticket in 24 h, at most: {{cap}}.",
        { params: { names: runnerNames("", RUNNER_NAME).join(", "), cap: String(runner.reply_max_per_day || "∞") } },
      )
    : check("settings.reply", "info", "Replies", "runner.reply = false: a comment can wake a ticket, not start a talk.")
  if (!runner.unblock) {
    const said = "runner.unblock = false: a blocked ticket stays blocked until you move it."
    return [replies, check("settings.unblock", "info", "Unblocking", said)]
  }
  const every = { every: String(runner.unblock_interval_seconds), mode: runner.reply_permission_mode }
  return [
    replies,
    check(
      "settings.unblock",
      "ok",
      "Unblocking",
      "Blocked tickets are looked at again: the ones whose cause is gone go back to ready.",
    ),
    check("settings.unblock", "info", "Unblocking", "Each ticket every {{every}}s, permission_mode = {{mode}}.", {
      params: every,
    }),
  ]
}

/** A project that has a repository or a path, as the board declares it. */
export interface DeclaredProject {
  id: string
  name: string
  repository: string
  path: string
}

export function declaredProjects(ledger: Pick<Asked["ledger"], "query">): DeclaredProject[] {
  try {
    return ledger
      .query("projects")
      .map((page) => ({
        id: page.id.replaceAll("-", ""),
        name: page.title || "(untitled project)",
        repository: declaredRepository(page),
        path: declaredPath(page),
      }))
      .filter(({ path, repository }) => repository || path)
  } catch (error) {
    if (!isUnread(error)) throw error
    return []
  }
}
