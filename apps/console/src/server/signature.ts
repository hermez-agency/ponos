/**
 * Whose name an idea written here is signed with — `who` of `web/ideas.py`: the GitHub account
 * `gh` speaks for, or git's `user.name`. Nothing when neither says: the page then says "you".
 */

import { execFile } from "node:child_process"
import { promisify } from "node:util"

import { trim } from "@ponos/core"
import type { IdeaAuthor } from "@ponos/db"

/** `gh` asks GitHub, a request away: past this, in ms, it is done without. */
const PATIENCE = 5000

const run = promisify(execFile)

export async function signature(environment: Readonly<Record<string, string | undefined>>): Promise<IdeaAuthor> {
  const said = async (command: string, ...args: string[]) => {
    try {
      return (await run(command, args, { env: { ...environment }, timeout: PATIENCE })).stdout
    } catch {
      return "" // Not there, not signed in, or too long.
    }
  }
  try {
    const { login, name, avatar_url } = JSON.parse(await said("gh", "api", "user")) as Record<string, unknown>
    if (login) return { name: trim(String(name || login)), avatar: String(avatar_url || "") }
  } catch {
    // No account answered.
  }
  return { name: trim(await said("git", "config", "user.name")), avatar: "" }
}
