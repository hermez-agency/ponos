/** The process Claude Code starts after each tool and at the end of a turn: `main.ts steer|follow QUEUE`. */

import { text } from "node:stream/consumers"

import { steeringAnswer } from "./hook.ts"
import { isMode } from "./queue.ts"

const [mode, queue = ""] = process.argv.slice(2)
try {
  await text(process.stdin)
  const answer = isMode(mode) && queue ? steeringAnswer(mode, queue) : null
  if (answer) process.stdout.write(JSON.stringify(answer))
} catch {
  // A hook that fails costs a message its delivery, never the session its life.
}
