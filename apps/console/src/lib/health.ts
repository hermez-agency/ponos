/* The installation's health, without a DOM.
 *
 * How the band over the dashboard groups what the server found wrong
 * (`GET /api/health`, from `health.py`): the shapes are the schema's, in
 * `types.ts`. Imports only types, which `node --test` strips, so it reads it
 * as it stands (see health.test.ts).
 *
 * The sentences arrive as English templates with `{{name}}` holes and the
 * params that fill them: the page hands each to `t()`, and `health-french.ts`
 * holds the other language, fetched when the band is drawn. What a tool printed (`evidence`) is quoted, not translated.
 * The names the server quotes in a param come between “…”: a French sentence
 * gets them between « … » instead (`quoted`).
 *
 * `info` is a setting said rather than judged — what `ponos doctor` prints in
 * grey. The band lists what is to be fixed, so it leaves it out with the greens.
 *
 * Not every error stops a ticket: a messaging channel that does not answer
 * (`machine.notify`) leaves the runner taking tickets, only its notifications
 * are lost. The band says so, in amber, rather than "before tickets can run" in
 * red — a red band over tickets that run is a band one learns to ignore.
 */

import type { HealthCheck, HealthGroup } from "./types.ts"

/** The groups, in the order the band lists them. */
export const HEALTH_GROUPS: readonly HealthGroup[] = ["board", "github", "claude", "projects", "machine", "settings"]

/** The checks that are not green, errors before warnings, each group in its place. */
export function failing(checks: HealthCheck[]): HealthCheck[] {
  const rank = (check: HealthCheck) => HEALTH_GROUPS.indexOf(check.group)
  return checks
    .filter((check) => check.state === "warn" || check.state === "error")
    .map((check, index) => ({ check, index }))
    .sort(
      (a, b) =>
        rank(a.check) - rank(b.check) ||
        Number(b.check.state === "error") - Number(a.check.state === "error") ||
        a.index - b.index
    )
    .map(({ check }) => check)
}

/** The errors that stop the runner from taking tickets: these keep the band at the top of the dashboard.
 *
 * Chosen among the doctor's checks (`health/`): the board cannot be read
 * (`board.tickets`), `claude` is missing or signed out, the OpenRouter key the sessions
 * run on is refused or spent (`claude.openrouter`), `git` or the database
 * or the version's environment is unusable, the disk is too full to start a
 * ticket (`machine.disk`), the daemon is off (`machine.runner`), a project's
 * repository or the workspace folder is not found. What only loses an output —
 * a pull request that cannot open (`github.*`, `projects.remote`), a
 * notification channel, a setting — is a thing to fix, not a stop: it goes to
 * the pill of the runner's line. The runner's own stops (credit, spending
 * limit, `claude` absent) are drawn by `RunnerStrip`, from the runner's state. */
const STOPPING = new Set([
  "board.tickets",
  "claude.installed",
  "claude.login",
  "claude.openrouter",
  "machine.git",
  "machine.database",
  "machine.environment",
  "machine.disk",
  "machine.runner",
  "projects.path",
  "projects.workspace",
])

/** Whether a check is one of those that stop tickets: only an error can be. */
export function stopping(check: HealthCheck): boolean {
  return check.state === "error" && STOPPING.has(check.code)
}

/** Whether a check asks for something to be done — an error, or a warning Ponos has a fix for — rather than only informing: the pill is amber for it, grey otherwise. */
export function asks(check: HealthCheck): boolean {
  return check.state === "error" || Boolean(check.fix)
}

/** The checks that report a channel the notifications go through. */
const CHANNEL = "machine.notify"

/** Whether a check stops the runner from taking tickets: an error, but not a channel's. */
export function blocking(check: HealthCheck): boolean {
  return check.state === "error" && check.code !== CHANNEL
}

/** The channels whose notifications do not arrive — "Slack" — each named once. */
export function silent(checks: HealthCheck[]): string[] {
  const named = checks.filter((check) => check.state === "error" && check.code === CHANNEL)
  return [...new Set(named.map((check) => check.params.channel ?? ""))]
}

/** Whether the band is drawn at all: nothing, while everything is green. */
export function shown(checks: HealthCheck[]): boolean {
  return failing(checks).length > 0
}

/** The failing checks by group, in the groups' order. */
export function byGroup(checks: HealthCheck[]): { group: HealthGroup; checks: HealthCheck[] }[] {
  const left = failing(checks)
  return HEALTH_GROUPS.map((group) => ({ group, checks: left.filter((check) => check.group === group) })).filter(
    (entry) => entry.checks.length > 0
  )
}

/** The params a fix's sentences are filled with: the check's own, then the fix's. */
export function fixParams(check: HealthCheck): Record<string, string> {
  return check.fix ? { ...check.params, missing: check.fix.missing } : check.params
}

/** The params a French sentence is filled with: the names they quote between « … » rather than “…”. */
export function quoted(params: Record<string, string>, french: boolean): Record<string, string> {
  if (!french) return params
  return Object.fromEntries(Object.entries(params).map(([key, value]) => [key, value.replace(/“([^”]*)”/g, "« $1 »")]))
}

/** The key a warning is hidden under: which check, and what it says now — a changed message is another key, so it comes back. */
export function dismissKey(check: HealthCheck): string {
  const params = Object.entries(check.params).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return JSON.stringify([check.code, check.said, params])
}

/** Whether a check can be hidden: a warning, never an error. */
export function dismissible(check: HealthCheck): boolean {
  return check.state === "warn"
}

/** The failing checks split into those still shown and those hidden under `dismissed`. */
export function sift(checks: HealthCheck[], dismissed: Record<string, true>): { visible: HealthCheck[]; hidden: HealthCheck[] } {
  const hidden = checks.filter((check) => dismissible(check) && dismissed[dismissKey(check)])
  return { visible: checks.filter((check) => !hidden.includes(check)), hidden }
}

/** What is kept of `dismissed` once the server has answered: only the warnings it still says, so the storage does not fill. */
export function forget(checks: HealthCheck[], dismissed: Record<string, true>): Record<string, true> {
  const kept: Record<string, true> = {}
  for (const check of checks) {
    const key = dismissKey(check)
    if (dismissible(check) && dismissed[key]) kept[key] = true
  }
  return kept
}
