/**
 * Where a finished session is filed, and what its log says it opened. Claude Code's directory is
 * somebody else's storage: anything unexpected leaves a session where it is, still resumable.
 */

import { mkdirSync, readFileSync, renameSync, rmdirSync } from "node:fs"
import { dirname, join } from "node:path"

import { projectsDir, transcriptPath } from "@ponos/core/agent"

import { isTable } from "../guards/decision.ts"
import { answeredText, blocksOf, eventOf, textOf } from "./stream.ts"

/** The folder a session is filed under for a directory: every `/` and `.` is a `-`. */
export function filedUnder(path: string): string {
  return path.replaceAll(/[/.]/g, "-")
}

/**
 * File a finished session under another directory, where `claude --resume` lists it: a ticket's
 * worktree is deleted after it. Where it is now, "" when it did not move.
 */
export function relocate(session: string, directory: string): string {
  const source = transcriptPath(session)
  if (!source) return ""
  const folder = join(projectsDir(), filedUnder(directory))
  const target = join(folder, `${session}.jsonl`)
  if (source === target) return source
  try {
    mkdirSync(folder, { recursive: true })
    renameSync(source, target)
  } catch {
    return ""
  }
  try {
    rmdirSync(dirname(source))
  } catch {
    // The ticket left something else there.
  }
  return target
}

const PULL_REQUEST = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g

/**
 * The pull requests a session opened itself, in order: only what `gh pr create` printed. An
 * address met anywhere else is somebody else's, and attaching it to the ticket would be lying.
 */
export function pullRequestsOpened(log: string): string[] {
  let written: string
  try {
    written = readFileSync(log, "utf8")
  } catch {
    return []
  }
  const creating = new Set<string>()
  const opened = new Set<string>()
  for (const line of written.split("\n")) {
    const event = eventOf(line)
    for (const block of event ? blocksOf(event) : []) {
      if (block["type"] === "tool_use") {
        const input = isTable(block["input"]) ? block["input"] : {}
        if (/\bgh\s+pr\s+create\b/.test(textOf(input["command"]))) creating.add(textOf(block["id"]))
      } else if (block["type"] === "tool_result" && creating.has(textOf(block["tool_use_id"]))) {
        for (const [url] of answeredText(block["content"]).matchAll(PULL_REQUEST)) opened.add(url)
      }
    }
  }
  return [...opened]
}
