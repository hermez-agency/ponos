/** What the CLI is answered between two steps of a session: the messages left for it. */

import { claimMessages, type Message, STEERING_MODES, type SteeringMode } from "./queue.ts"

const OPENINGS: Record<SteeringMode, string> = {
  steer:
    "The person who gave you this ticket has just sent you a correction while you work. " +
    "Take it into account from now on, without starting over what is already right:",
  follow:
    "The person who gave you this ticket sent you a message while you worked. " +
    "Do what it asks before you finish, then close the session as you would have, with " +
    "your report and your final RESULT line:",
}

function words(messages: readonly Message[], mode: SteeringMode): string {
  const said = messages.map(({ text }) => `> ${text.trim().split(/\s+/).join(" ")}`)
  return `${OPENINGS[mode]}\n\n${said.join("\n\n")}`
}

/**
 * `PostToolUse` adds the corrections to the agent's context, at the end of the step under way.
 * `Stop` answers `block`, which keeps the session going on what is left: a correction not yet
 * read is not left behind the end. Null when no message waits.
 */
export function steeringAnswer(mode: SteeringMode, queue: string): Record<string, unknown> | null {
  const taken = claimMessages(queue, mode === "steer" ? ["steer"] : STEERING_MODES)
  if (taken.length === 0) return null
  const said = words(taken, mode)
  if (mode === "follow") return { decision: "block", reason: said }
  return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: said } }
}
