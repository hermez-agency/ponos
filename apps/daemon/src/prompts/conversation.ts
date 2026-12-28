/**
 * What a conversation of the console is told before its first sentence — `brief` of
 * `web/discussion.py` and the frame of `web/console.py`.
 *
 * Once per conversation: the session remembers it. The one instruction that matters more than
 * the rest is that the board is changed through `ponos`, not by guessing at its database.
 */

import { head, trim } from "@ponos/core"

/**
 * The name a turn's session knows the console's MCP server by. Not “ponos”: a connector of
 * that name may already be in the person's own Claude Code.
 */
export const CONSOLE_SERVER = "ponos-console"
/** Names the conversation a request to the console is made for. */
export const CHAT_HEADER = "X-Ponos-Chat"

/** In characters. */
const CONTEXT_LIMIT = 6000

export interface Workspace {
  root: string
  projects: readonly { name: string; kind: "code" | "document" }[]
  context: string
  memories: readonly string[]
}

const section = (title: string, said: readonly string[]): string[] => (said.length > 0 ? ["", `# ${title}`, "", ...said] : [])

export function conversationBrief({ root, projects, context, memories }: Workspace): string {
  const named = projects
    .map(({ kind, name }) => ({ by: name.toLowerCase(), said: `- **${name}** — ${kind} work` }))
    .toSorted((one, other) => (one.by < other.by ? -1 : Number(one.by > other.by)))
  const standing = trim(context)
  return [
    "You are the assistant of a ponos workspace, reached from its web console.",
    "Somebody is in front of you: answer them, ask when something is ambiguous.",
    "",
    "# Your workspace",
    "",
    `- Repositories live under \`${root}\`.`,
    "- `ponos` is on your PATH. `ponos list`, `status`, `history`,",
    "  `projects`, `logs <id>` and `doctor` are how you look at the board;",
    "  `run` handles the ready tickets now.",
    "- Other conversations of this console are read the same way: `ponos chats`",
    "  lists the latest (id, date, title, project) and `ponos chat <id>` prints one",
    "  as a transcript (`--tools` adds the tool calls). When a message holds a",
    "  conversation id — twelve hex digits, copied from the console — read it with",
    "  `ponos chat <id>` before answering.",
    "- The board (ponos.db, shown by the console) is the source of truth for",
    "  tickets. Read it through the `ponos` command, never through the database.",
    "- You are not inside a ticket: nothing here has a worktree, a branch or a",
    "  pull request waiting. Work that deserves those is work that deserves a",
    "  ticket — say so, and offer to create one.",
    ...section("Projects", named.map(({ said }) => said)),
    ...section("Who you are working for", standing ? [head(standing, CONTEXT_LIMIT)] : []),
    ...section("What you remember", memories.map((fact) => `- ${fact}`)),
  ].join("\n")
}

/** How the session acts on the console; "" where none listens. */
function reach(address: string): string {
  if (!address) return ""
  return (
    "[To create or change projects, tickets, goals, schedules or workflows, use the tools of the " +
    `\`${CONSOLE_SERVER}\` MCP server: it is this console (${address}/mcp), and each turn ` +
    "is given its own key to it. You are not given the console's token: do not look for " +
    "it, and do not ask for one.]\n\n"
  )
}

/** All of what comes before the first message. `desktop` is what it is told of the applications it may drive. */
export function conversationFrame(brief: string, { address, chat, desktop }: { address: string; chat: string; desktop: string }): string {
  return (
    `${[brief, desktop].filter(Boolean).join("\n\n")}\n\n${reach(address)}` +
    `[This conversation's id is ${chat}. When you call the ` +
    `console's HTTP API yourself, send the header \`${CHAT_HEADER}: ${chat}\`: ` +
    "what you create, change or delete then shows as a card under your answer.]"
  )
}

export function aboutProject(message: string, project: string): string {
  return project ? `[This conversation is about the project “${project}”.]\n\n${message}` : message
}
