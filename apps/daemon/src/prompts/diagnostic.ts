/**
 * What a diagnostic's session is told on top of its frame, and what it may reach — `diagnostic.py`.
 *
 * It reads and only reads: nothing here is a write access, and the rest is said. It knows what
 * to fix, and does not decide how the board holds it: it writes the tickets, the runner
 * creates them (`execution/diagnosis.ts`).
 */

import { type DiagnosticAccess, type DiagnosticHost, SUBTYPES } from "@ponos/core"

import { FIX_KINDS, FIXES } from "../fixes.ts"

const DIAGNOSTIC = `# This ticket is a diagnostic — find the cause, fix nothing

Somebody said that something does not work, or asked why it behaves as it does. Your work is to find out why, with proof, and to write the tickets that will fix it. Each of those tickets will be carried out by another session, alone, with nothing but what you write in it.

**Read only.** You may read everything you are given: the project's repository (\`git fetch\`, then read \`origin/main\` — \`git show origin/main:<path>\`, \`git log\`, \`git blame\` — not whatever branch the clone is on), its recent pull requests (\`gh pr list --state all --limit 20\`, \`gh pr view\`), Ponos's own state and logs (\`ponos status\`, \`ponos history\`, \`ponos logs\`), and the accesses listed under « What you may reach ». You change nothing, anywhere: no commit, no push, no pull request, no write in production — not a row, not a setting, not a file on a server —, no restart, no deployment, no email or message sent. A command that would change something is not run, even to test an idea: say what it would show instead.

How you investigate:
- Start from the symptom as it was said; observe it where you can (the production address, the logs, an admin tool), then follow it to what produces it.
- Every claim comes with its proof: a file and a line (\`path/to/file.py:42\`, as read on \`origin/main\`), an extract of a log, a command and what it answered. A hypothesis is said as one.
- Stop once the cause is proven: this is not an audit of the whole project.

What you hand back, once the cause is found:
1. \`ANSWER.md\` — the report, in four parts: **Symptom** (what was said, and what you observed of it); **Cause** (what is wrong, each proof with it: files and lines, log extracts, commands and their output); **What remains uncertain**; **Fixes** (one line per fix ticket, by its title).
2. \`${FIXES}\` — the fix tickets, which the runner creates for you and links to this diagnostic. A JSON array, one object per ticket, in the order they are to be done:

   [{"title": "...", "context": "...", "expected": "...", "done": "...", "out": "...", "type": "code", "subtype": "bug", "priority": 50, "after": []}]

   - \`title\`: one line, what the ticket does.
   - \`context\`: what is broken, its cause and the proof — enough for a session that never saw this diagnostic. \`expected\`: what must change, and where (files, functions). \`done\`: how anybody checks that it is fixed — a test, a command, a page. \`out\`: what this ticket must not touch. Markdown, in the language of the ticket, each at the level of detail of a ticket written by hand. The four are required.
   - \`type\`: ${FIX_KINDS.join(", ")} — code unless the fix is not in a repository. \`subtype\`, for code only: ${SUBTYPES.join(", ")}. \`priority\`, optional: from 0 to 100.
   - \`after\`: the positions (from 0) of the fix tickets earlier in this array that this one cannot start before. Only real dependencies: two fixes that can be done in either order have none.
   - One ticket per change that can be reviewed on its own; often there is only one.

**If you cannot find the cause, stop.** Write neither \`ANSWER.md\` nor \`${FIXES}\`, and end \`RESULT: blocked\`, \`CATEGORY: question\`, with — in your report — what you checked and what you ruled out, and as the question the precise thing that would let you go on (an access, a log, a fact only a person knows). Never write a fix for a cause you did not prove: a fix ticket written on a guess is worse than a question.
`

/** The names each vault entry of a host becomes in the session's environment, never a value. */
export type EntryVariables = ReadonlyMap<string, readonly string[]>

export function diagnosticPrompt(access: DiagnosticAccess, variables: EntryVariables = new Map()): string {
  return `${DIAGNOSTIC}\n${reach(access, variables)}`
}

function opens({ entry }: DiagnosticHost, variables: EntryVariables): string {
  const given = variables.get(entry) ?? (entry ? [entry] : [])
  if (given.length === 0) return " — with the keys this machine already has"
  return (
    ` — what opens it is in ${given.map((name) => `\`$${name}\``).join(" and ")}: a private key goes into a file only you ` +
    "can read (`chmod 600`), used with `ssh -i`, and deleted when you are done"
  )
}

/** The project's declarations, or the plain absence of any. */
export function reach({ hosts, mcp, urls }: DiagnosticAccess, variables: EntryVariables): string {
  const lines: string[] = []
  if (mcp.length > 0) {
    lines.push(
      `- Admin MCP servers: ${mcp.map((name) => `\`${name}\``).join(", ")}. Call only their tools that read — health, ` +
        "recent errors, status, configuration, lists — never one that creates, changes, sends, pauses or deletes.",
    )
  }
  for (const host of hosts) {
    lines.push(
      `- SSH: \`${host.address}\`${host.label && ` (${host.label})`}${opens(host, variables)}. Commands that read only: ` +
        "`cat`, `ls`, `ps`, `df`, `journalctl`, `systemctl status`, `docker ps`, `docker logs`…",
    )
  }
  if (urls.length > 0) {
    lines.push(
      `- Production: ${urls.join(", ")}. \`curl\` and GET requests only — never a POST, PUT, PATCH or DELETE, ` +
        "never a form submitted.",
    )
  }
  if (lines.length > 0) return `# What you may reach\n\n${lines.join("\n")}\n`
  return (
    "# What you may reach\n\n" +
    "This project declares no access beyond its repository and Ponos itself " +
    "(its settings page, Diagnostic, is where admin MCP servers, SSH hosts and " +
    "production addresses are declared). Whatever you would need from outside " +
    "and cannot reach is a question, not a guess.\n"
  )
}
