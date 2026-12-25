/**
 * The browser profiles a ticket is given, and the servers they are reached by — `profiles.py`.
 *
 * A profile is a Chromium folder with its own sign-ins, declared in `[browsers]` and driven by
 * Playwright MCP, started on it by Claude Code as a server of its own. Choosing a browser is
 * choosing a server: a session given `browser-hermez` alone cannot post as somebody else.
 * Who holds which is `BrowserHolds`, in `ponos.db`.
 */

import { mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { asksForProfile, namedBrowser, namedProfiles } from "@ponos/core"
import { type BrowserProfile, type Browsers, PLAYWRIGHT_MCP } from "@ponos/core/agent"
import { type BrowserHolds, writeAtomic } from "@ponos/db"

import { split } from "../guards/shell-words.ts"
import { profileServer } from "../prompts/held.ts"

/** What decides whether a ticket that names no profile gets the only one there is. */
export interface Asking {
  body: string
  /** Its type acts in a browser without having to say so. */
  acting: boolean
  /** The browser its project chose, "" for none. */
  project: string
  container: boolean
}

/**
 * The profiles it names, else the only one there is when it acts: nothing to choose, and it
 * will open it. With two, choosing is choosing who acts: the session asks. A browser asked for
 * by name is not replaced by another — in a container, which has neither Ponos's own nor
 * Claude in Chrome, asked for there, they are the profile.
 */
export function neededProfiles({ profiles }: Browsers, { acting, body, container, project }: Asking): string[] {
  const declared = Object.keys(profiles)
  const found = namedProfiles(declared, body)
  if (found.length > 0 || !acting || declared.length !== 1) return found
  const elsewhere = container ? asksForProfile(body) && !namedBrowser(body) : asksForProfile(body) || project !== ""
  return elsewhere ? [] : declared
}

/** The profiles of `names` that `[browsers]` still declares. */
export function described({ profiles }: Browsers, names: readonly string[]): BrowserProfile[] {
  return names.flatMap((name) => (Object.hasOwn(profiles, name) ? (profiles[name] ?? []) : []))
}

/** Where Playwright MCP writes a profile's screenshots and traces: out of any worktree. */
export const outputDir = (name: string): string => join(tmpdir(), "playwright-mcp", name)

export interface StdioServer {
  type: "stdio"
  command: string
  args: string[]
  env: Record<string, string>
}

/** `browser-<name>` for each profile, as `--mcp-config` lists a server. */
export function profileServers(
  browsers: Browsers,
  names: readonly string[],
  holds: Pick<BrowserHolds, "shortEnvironment">,
): Record<string, StdioServer> {
  const [command = PLAYWRIGHT_MCP, ...given] = split(browsers.command) ?? []
  const servers = described(browsers, names).map(({ folder, name }): [string, StdioServer] => [
    profileServer(name),
    {
      type: "stdio",
      command,
      args: [...given, "--user-data-dir", folder, "--output-dir", outputDir(name)],
      env: holds.shortEnvironment(name),
    },
  ])
  return Object.fromEntries(servers)
}

/** Write the `--mcp-config` file that gives a session these servers; its path. */
export function writeServers(target: string, mcpServers: Readonly<Record<string, StdioServer>>): string {
  mkdirSync(dirname(target), { recursive: true })
  writeAtomic(target, JSON.stringify({ mcpServers }, null, 2))
  return target
}
