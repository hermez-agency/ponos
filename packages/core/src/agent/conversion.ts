/**
 * Converting a `config.toml` an older version wrote — `conversion.py`, the text of it.
 *
 * The file came down to some thirty keys, and the loader stopped reading what it does
 * not know. So yesterday's file needs one gesture, `ponos config`: a migration every
 * start would run is a migration nobody sees. What is here says what the file becomes
 * and what has to move elsewhere; putting the secrets in the vault, the projects'
 * settings in `ponos.db` and the text in place is `convertConfig` of `packages/db`.
 *
 * What is removed goes with its lines — a value written over several included — and a
 * table with the comment block right above its header. A key that is neither today's
 * nor known to have been retired is left: it may be a typo of a real one, and that is
 * for the person to read.
 */

import { VALIDATED } from "../board.ts"
import { lines, trim } from "../text.ts"
import { isTable } from "./python.ts"
import { emptied } from "./secrets.ts"
import { headerOf, isUnder, keyOf, parsed, parsedFile, section, writeLine } from "./toml.ts"

/** Every key taken out of the file, table by table: each is now a constant, or has no successor. */
export const RETIRED: Readonly<Record<string, readonly string[]>> = {
  runner: [
    "max_concurrent_per_project",
    "relaunch_delay_seconds",
    "min_free_memory_mb",
    "max_load_per_core",
    "session_workers",
    "min_free_disk_mb",
    "permission_mode",
    "branch_prefix",
    "fetch",
    "push",
    "open_pull_request",
    "rebase",
    "force_validated_code",
    "force_validated_writing",
    "force_validated_external",
    "force_validated_publication",
    "resolve_conflicts",
    "resolve_conflicts_except",
    "resolve_model",
    "checks_timeout_minutes",
    "local_ci_attempts",
    "local_ci_concurrent",
    "review_model",
    "setup_timeout_minutes",
    "keep_worktree_on_failure",
    "attach_sessions",
    "session_host",
    "dry_run",
    "prompt_file",
    "document_prompt_file",
    "delivery_prompt_file",
    "notify",
    "progress",
    "progress_interval_seconds",
    "reply",
    "reply_interval_seconds",
    "pr_review_comments",
    "pr_review_mention",
    "reply_scan",
    "reply_timeout_minutes",
    "reply_permission_mode",
    "on",
    "on_interval_seconds",
    "on_max_depth",
    "on_timeout_minutes",
    "on_permission_mode",
    "unblock_interval_seconds",
    "schedule",
    "update_interval_seconds",
    "log_retention_days",
    "clean_done_worktrees",
    "stale_worktree_days",
    "tmp_retention_hours",
    "docker_prune",
    "worktree_exclude",
    "classify",
    "classify_model",
    "classify_confidence",
    "auto_model",
    "auto_model_light",
    "auto_model_standard",
    "auto_model_heavy",
    "auto_model_heaviest",
    "auto_model_code",
    "auto_model_writing",
    "auto_model_external",
    "auto_model_publication",
    "auto_model_subtype_bug",
    "auto_model_subtype_feature",
    "auto_model_subtype_improvement",
    "auto_model_subtype_chore",
    "auto_model_subtype_refactor",
    "auto_model_subtype_perf",
    "auto_model_subtype_docs",
    "auto_model_subtype_security",
    "auto_model_escalate",
    "use_fable",
  ],
  notify: [
    "replies",
    "digest_day",
    "digest_hour",
  ],
  "notify.telegram": [
    "default_project",
  ],
  "notify.slack": [
    "default_project",
  ],
  web: [
    "trusted_proxies",
    "poll_seconds",
    "chat_timeout_minutes",
    "chat_model",
    "attachment_max_mb",
    "attachment_days",
    "send_after_transcription",
  ],
  budget: [
    "on_usd",
  ],
}

/** The tables that went whole. `[openrouter]`'s key is a secret, in the vault before its table goes. */
export const RETIRED_TABLES: readonly string[] = [
  "notion",
  "openrouter",
  "speech",
  "browser",
  "review",
  "storage",
  "issues",
]

/** What an older file becomes. */
export interface Conversion {
  text: string
  /** What moved inside the file, each line worded for the command to print. */
  moved: string[]
  removed: string[]
  /** `[projects]`: each project's path, now a setting of its own in `ponos.db`. */
  projects: Readonly<Record<string, unknown>>
  /** `[vault.projects]`: each project's keys, likewise. */
  vaultProjects: Readonly<Record<string, unknown>>
}

/**
 * The file in today's format; the text unchanged when it already is. Its secrets are
 * out of it already (`scrubbed`): dropping `[openrouter]` must never drop its key.
 */
export function converted(text: string, path: string): Conversion {
  const raw = parsedFile(text, path)
  const dropped: string[][] = []
  const [moved, removed]: [string[], string[]] = [[], []]

  const projects = isTable(raw["projects"]) ? raw["projects"] : null
  if (projects) {
    dropped.push(["projects"])
    if (Object.keys(projects).length === 0) removed.push("[projects], empty")
  }
  const vault = section(raw, "vault")
  const vaultProjects = section(raw, "vault.projects")
  if (Object.hasOwn(vault, "projects")) {
    dropped.push(["vault", "projects"])
    if (isTable(vault["projects"]) && Object.keys(vaultProjects).length === 0) removed.push("[vault.projects], empty")
  }

  const runner = section(raw, "runner")
  const forced = Object.hasOwn(runner, "force_validated")
    ? []
    : VALIDATED.filter((kind) => runner[`force_validated_${kind}`] === true)

  const elsewhere = dropped.length
  for (const [table, keys] of Object.entries(RETIRED)) {
    const written = section(raw, table)
    for (const key of keys) if (Object.hasOwn(written, key)) dropped.push([...table.split("."), key])
  }
  for (const table of RETIRED_TABLES) if (Object.hasOwn(raw, table)) dropped.push([table])
  for (const key of emptied(raw)) dropped.push(key.split("."))

  let left = drop(text, dropped)
  if (forced.length > 0) {
    left = writeLine(left, "runner", "force_validated", forced)
    moved.push(
      `runner.force_validated_<type> → runner.force_validated = [${forced.map((kind) => `"${kind}"`).join(", ")}]`,
    )
  }
  for (const where of dropped.slice(elsewhere)) {
    removed.push(where.length === 1 ? `[${where[0]}]` : where.join("."))
  }
  if (left !== text) parsedFile(left, path)
  return { text: left, moved, removed, projects: projects ?? {}, vaultProjects }
}

function isComment(line: string | undefined): boolean {
  return line !== undefined && /^\s*#/.test(line)
}

/** The line after the value that starts at `start` — several, for an array or a long string. */
function extent(all: readonly string[], start: number): number {
  for (let end = start + 1; end <= all.length; end += 1) {
    try {
      parsed(all.slice(start, end).join("\n"))
      return end
    } catch {
      continue
    }
  }
  return start + 1
}

/** The text without every table and key under those paths. */
export function drop(text: string, paths: readonly (readonly string[])[]): string {
  if (paths.length === 0) return text
  const gone = (path: readonly string[]) => paths.some((one) => isUnder(path, one))
  const all = lines(text)
  const out = new Set<number>()
  let table: string[] = []
  let number = 0
  while (number < all.length) {
    const line = all[number] ?? ""
    const opened = headerOf(line)
    if (opened) {
      table = opened
      if (gone(opened)) {
        out.add(number)
        // The comments right above a header are that table's.
        for (let above = number - 1; isComment(all[above]) && !out.has(above); above -= 1) out.add(above)
      }
      number += 1
      continue
    }
    let end = number + 1
    if (isComment(line)) {
      while (isComment(all[end])) end += 1
      const next = headerOf(all[end] ?? "")
      // A block above a header that stays is that one's, whatever goes before it.
      if (gone(table) && (!next || gone(next))) for (let each = number; each < end; each += 1) out.add(each)
      number = end
      continue
    }
    const key = keyOf(line)
    if (key) end = extent(all, number)
    if (gone([...table, ...(key ?? [])])) for (let each = number; each < end; each += 1) out.add(each)
    number = end
  }
  const kept = all.filter((_, index) => !out.has(index))
  // One blank line between two blocks, whatever left between them, and none at the end.
  const tidy = kept.filter((line, index) => trim(line) || index === 0 || trim(kept[index - 1] ?? ""))
  while (tidy.length > 0 && !trim(tidy.at(-1) ?? "")) tidy.pop()
  return tidy.length > 0 ? `${tidy.join("\n")}\n` : ""
}
