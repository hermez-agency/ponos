/** Where the conversation about a ticket without a repository runs — the disk half of `conversation.py`. */

import { readdirSync, rmSync } from "node:fs"
import { join } from "node:path"

import { privateDir, stateDir } from "@ponos/db"

/**
 * Kept from one answer to the next: Claude Code files a session under the directory it ran in,
 * and a fresh one each time would make every follow-up a stranger.
 */
export function talkFolder(short: string): string {
  return privateDir(join(stateDir(), "talks", short))
}

/** Drop the folders of the conversations no longer remembered; how many went. */
export function cleanTalks(keep: Iterable<string>): number {
  const [root, wanted] = [join(stateDir(), "talks"), new Set(keep)]
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return 0
  }
  const gone = entries.filter((entry) => entry.isDirectory() && !wanted.has(entry.name))
  for (const { name } of gone) rmSync(join(root, name), { recursive: true, force: true })
  return gone.length
}
