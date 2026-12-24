/**
 * The conversations Claude Code files in its own directory, and what a session's log says it
 * opened. It is somebody else's storage: looked for rather than guessed, and anything
 * unexpected leaves a session where it is, still resumable by its id.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync } from "node:fs"
import { dirname, join } from "node:path"

import { claudeDir, installation } from "@ponos/core/agent"

import { isTable } from "../guards/decision.ts"
import { answeredText, blocksOf, eventOf, textOf } from "./stream.ts"

function projects(): string {
  return join(claudeDir(installation()), "projects")
}

function transcript(session: string): string {
  try {
    const folders = readdirSync(projects()).map((name) => join(projects(), name, `${session}.jsonl`))
    return folders.find((path) => existsSync(path)) ?? ""
  } catch {
    return ""
  }
}

/** Whether that conversation can be resumed: one stopped in its first second may hold no line. */
export function isFiled(session: string): boolean {
  return transcript(session) !== ""
}

/** The folder a session is filed under for a directory: every `/` and `.` is a `-`. */
export function filedUnder(path: string): string {
  return path.replaceAll(/[/.]/g, "-")
}

/**
 * File a finished session under another directory, where `claude --resume` lists it: a ticket's
 * worktree is deleted after it. Where it is now, "" when it did not move.
 */
export function relocate(session: string, directory: string): string {
  const source = transcript(session)
  if (!source) return ""
  const folder = join(projects(), filedUnder(directory))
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
