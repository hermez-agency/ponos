/**
 * The `claude` of the captures: a message to the workspace answered the way a session does. It
 * reads a file, writes a ticket through the console's HTTP API naming its conversation — so that
 * the ticket comes back as a card under the answer — and says what it did.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

const args = process.argv.slice(2)
if (args.join() === "--version") {
  console.log("2.1.0 (Claude Code)")
  process.exit(0)
}
if (args[0] === "auth" && args[1] === "status") {
  console.log(JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "ada@example.com" }))
  process.exit(0)
}
const session = args[args.indexOf(args.includes("--resume") ? "--resume" : "--session-id") + 1]
const folder = join(homedir(), ".claude", "projects", "-shots")
mkdirSync(folder, { recursive: true })
writeFileSync(join(folder, `${session}.jsonl`), "", { flag: "a" })
const prompt = readFileSync(0, "utf8")

const say = async (event) => {
  console.log(JSON.stringify(event))
  await sleep(500)
}
const ends = (result, cost, turns) =>
  say({ type: "result", result, session_id: session, total_cost_usd: cost, num_turns: turns })
const assistant = (block) => say({ type: "assistant", message: { content: [block] } })
const uses = (name, id, input) => assistant({ type: "tool_use", id, name, input })
const answered = (id, content) =>
  say({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content }] } })

if (prompt.startsWith("Give a title to the conversation")) {
  await ends("A dark mode for the pricing page", 0.001, 1)
  process.exit(0)
}

const chat = /conversation's id is (\w+)/.exec(prompt)?.[1] ?? ""
await uses("Read", "toolu_read", { file_path: "src/pages/pricing.astro" })
await answered("toolu_read", "---\nimport Layout from '../layouts/Layout.astro'\n---")
const written = await fetch(`${process.env.PONOS_E2E_URL}/api/tickets`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.PONOS_E2E_TOKEN}`,
    "X-Ponos": "1",
    "X-Ponos-Chat": chat,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    title: "Add a dark mode to the pricing page",
    body: "Follow the system's setting, with a toggle in the footer.",
    project: "Acme Website",
    ready: true,
  }),
})
await uses("Bash", "toolu_post", { command: "curl -X POST $PONOS_URL/api/tickets", description: "Writes the ticket" })
await answered("toolu_post", await written.text())
const done =
  "Done: the ticket is on the board, in **Ready**. The pricing page follows the system's setting, " +
  "with a toggle in the footer — Ponos takes it as soon as a place is free."
await assistant({ type: "text", text: done })
await ends(done, 0.04, 3)
