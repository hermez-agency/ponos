/** The command line of one session. */

import type { Effort } from "@ponos/core"

import { hookCommand } from "../guards.ts"
import { steeringHooks } from "../steering.ts"

/** An earlier session copied into a new one, cut after one of its messages: that one is left as it was. */
export interface Fork {
  session: string
  anchor: string
}

export interface Asked {
  /** Carry on a conversation that exists; otherwise the session is opened under its id. */
  resume?: boolean
  fork?: Fork | null
  permissionMode?: string
  model?: string
  effort?: Effort | ""
  /** In dollars, 0 for no limit: the CLI stops itself between two steps, and says so. */
  maxBudget?: number
  /** Claude in Chrome. Off, the session browses with the servers `mcpConfig` names. */
  chrome?: boolean
  /** Off, it has no tool at all and can only answer: what reads text it must not act on. */
  tools?: boolean
  mcpConfig?: string
  /** Whether Claude Code signs its commits and pull requests. */
  signed?: boolean
  /** The rules file of its guards. */
  guard?: string
}

/**
 * Claude Code's own signature turned off, on the command line rather than in the machine's
 * settings: `attribution` for today's versions, the other key for the older ones.
 */
const UNSIGNED = { attribution: { commit: "", pr: "" }, includeCoAuthoredBy: false }

function settings({ signed = false, guard = "" }: Asked, queue: string): string[] {
  const hooks = {
    ...(queue && steeringHooks(queue)),
    ...(guard && { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: hookCommand(guard) }] }] }),
  }
  const said = { ...(!signed && UNSIGNED), ...(Object.keys(hooks).length > 0 && { hooks }) }
  return Object.keys(said).length > 0 ? ["--settings", JSON.stringify(said)] : []
}

function conversation(session: string, { resume = false, fork = null }: Asked): string[] {
  if (fork) {
    const cut = ["--resume-session-at", fork.anchor]
    return ["--resume", fork.session, "--fork-session", "--session-id", session, ...cut]
  }
  return [resume ? "--resume" : "--session-id", session]
}

/**
 * The prompt is not on it: the session reads that on its standard input. Linux refuses an
 * argument over 128 KiB, and a command line is public — `ps` shows it, and a `pkill -f` run by
 * a session whose ticket quoted it killed the session itself.
 *
 * `queue` is where the messages sent to it while it runs are left, "" for none.
 */
export function sessionCommand(binary: string, session: string, asked: Asked = {}, queue = ""): string[] {
  const { chrome = true, tools = true, mcpConfig = "", model = "", effort = "", maxBudget = 0 } = asked
  return [
    binary,
    "--print",
    // `--print` turns it off by default, and only the flag overrides that. It needs the CLI's
    // own sign-in: a session on a key is refused it.
    ...(chrome ? ["--chrome"] : []),
    ...(tools ? [] : ["--tools", "", "--strict-mcp-config"]),
    ...(mcpConfig ? ["--mcp-config", mcpConfig] : []),
    ...conversation(session, asked),
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    asked.permissionMode ?? "bypassPermissions",
    ...settings(asked, queue),
    ...(model ? ["--model", model] : []),
    ...(effort ? ["--effort", effort] : []),
    ...(maxBudget > 0 ? ["--max-budget-usd", maxBudget.toFixed(2)] : []),
  ]
}
