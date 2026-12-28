/**
 * The session a message to the workspace starts: what it does, said the way Claude Code's
 * stream-json says it. `workbench.ts` puts it first in the PATH.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

const args = process.argv.slice(2)
// What the health band at the top of the dashboard asks: a Claude Code that is there, recent
// enough and signed in — nothing to fix on a board of fixtures.
if (args.join() === "--version") {
  console.log("2.1.0 (Claude Code)")
  process.exit(0)
}
// Signed in, except for the first connection's console, whose test is about the sign-in it asks for.
if (args[0] === "auth" && args[1] === "status") {
  console.log(JSON.stringify({ loggedIn: process.env.PONOS_E2E_SIGNED !== "no", authMethod: "claude.ai", email: "ada@example.com" }))
  process.exit(0)
}
const resumed = args.includes("--resume")
const session = args[args.indexOf(resumed ? "--resume" : "--session-id") + 1]
const filed = join(homedir(), ".claude", "projects", "-e2e", `${session}.jsonl`)
mkdirSync(join(filed, ".."), { recursive: true })
writeFileSync(filed, "", { flag: "a" })
const prompt = readFileSync(0, "utf8")

const say = async (event) => {
  console.log(JSON.stringify(event))
  await sleep(600)
}
const ends = (result, cost, more = {}) =>
  say({ type: "result", result, session_id: session, total_cost_usd: cost, num_turns: 1, ...more })
const finish = async (...said) => {
  await ends(...said)
  process.exit(0)
}

// The light model's summary of a conversation: a title, whatever it was about.
if (prompt.startsWith("Give a title to the conversation")) await finish("Counting the tickets on the board", 0.001)

// The sessions of a daemon, where a workflow runs (workflows.spec.ts): the type of an untyped
// ticket, the way of an `if`, and a ticket's own writing.
if (prompt.includes("say what kind of ticket it is")) {
  await finish(JSON.stringify({ type: "writing", reason: "A text to write.", confidence: "high", alternative: "" }), 0.001)
}
if (prompt.includes("You choose the way one step of a workflow goes")) {
  await finish(JSON.stringify({ choice: "yes", reason: "The text announces a release." }), 0.001)
}
// A step that asks the first time, whatever ticket it is, and is written the second: named by its
// text, so that a test run again asks again.
const [asking] = /ask-once-\w+/.exec(prompt) ?? []
if (asking && !existsSync(join(homedir(), asking))) {
  writeFileSync(join(homedir(), asking), "1")
  const lines = ["DONE: nothing", "WHY: the date is not in the note", "CATEGORY: question", "QUESTION: Which day is it out?", "MODE: free"]
  await finish([...lines, "RESULT: blocked — which day is it out?"].join("\n"), 0.02)
}
if (prompt.includes("RESULT: ok")) {
  writeFileSync("ANSWER.md", "Version 2 is out.\n")
  await finish("RESULT: ok — written", 0.01)
}

if (prompt.includes("proposing ideas")) {
  // A batch of ten for the ideas deck: other words every time it is asked, so that none is
  // dropped as one already proposed.
  const counter = join(homedir(), "ideas-asked")
  const asked = existsSync(counter) ? Number(readFileSync(counter, "utf8")) : 0
  writeFileSync(counter, String(asked + 1))
  const nouns = ["calendar", "invoice", "gallery", "newsletter", "dashboard", "inventory", "booking",
    "referral", "changelog", "playlist", "quotation", "timeline", "wishlist", "forum",
    "podcast", "glossary", "roadmap", "checkout", "sitemap", "feedback"]
  const team = ["sales", "support", "finance", "marketing", "legal"][asked % 5]
  const batch = [35, 88, 52, 71, 12, 64, 95, 40, 69, null].map((score, n) => {
    const noun = nouns[n + 10 * (asked % 2)]
    return {
      title: `Build the ${noun} module for ${team}`,
      description: `Because the ${noun} is what people ask for.`,
      kind: n % 2 ? "project" : "ticket",
      where: "The web app.",
      category: ["ux", "feature", "security", "technical"][n % 4],
      score,
      score_reason: "Worth it for the people who asked.",
      done: ["It works."],
      out: ["Nothing else."],
    }
  })
  await sleep(1000)
  await finish(JSON.stringify(batch), 0.01)
}

if (prompt.includes("You are scoring ideas")) {
  // An idea written by hand, scored by the light model: 75 each, green.
  const [, asked = ""] = prompt.split("# Ideas to score")
  const scores = Array.from(asked.matchAll(/^(\d+)\. /gm), ([, id]) => ({ id: Number(id), score: 75, score_reason: "Small and asked for." }))
  await finish(JSON.stringify(scores), 0.001)
}

const called = (name, id, input) => say({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } })
const answered = (id, content, failed = false) =>
  say({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error: failed, content }] } })

const failed = join(homedir(), "failed-once")
if (prompt.includes("fail-once") && !existsSync(failed)) {
  // A turn that goes wrong the first time it is asked, and answers when tried again.
  writeFileSync(failed, "1")
  await ends("The model is overloaded.", 0, { is_error: true })
  process.exit(1)
}

await say({ type: "assistant", message: { content: [{ type: "text", text: "Let me look." }] } })
await called("Read", "toolu_read", { file_path: "/home/me/app/src/api.py" })
await answered("toolu_read", "def api():\n    return board()")
await called("Bash", "toolu_check", { command: "python3 -m app.check" })
await answered("toolu_check", "Exit code 1\nTraceback (most recent call last): boom", true)
if (prompt.includes("make-a-ticket")) {
  // The assistant writing through the console's HTTP API, as a script of its own would —
  // naming its conversation, so that the ticket is its card.
  const chat = /conversation's id is (\w+)/.exec(prompt)?.[1] ?? ""
  const headers = {
    Authorization: `Bearer ${process.env.PONOS_E2E_TOKEN}`,
    "X-Ponos": "1",
    "X-Ponos-Chat": chat,
    "Content-Type": "application/json",
  }
  const body = JSON.stringify({ title: "Written by the assistant", ready: false })
  await called("Bash", "toolu_post", { command: "curl -X POST /api/tickets" })
  const written = await fetch(`${process.env.PONOS_E2E_URL}/api/tickets`, { method: "POST", headers, body })
  await answered("toolu_post", await written.text())
  await finish("Done. I created the ticket.", 0.01, { num_turns: 2 })
}
const step = (id, title) => ({ id, type: "prompt", kind: "writing", title, text: `${title}.` })
if (prompt.includes("draw-a-workflow")) {
  // The assistant writing through the MCP server it was handed, with the key of its turn. No node is given a place.
  const { mcpServers } = JSON.parse(readFileSync(args[args.indexOf("--mcp-config") + 1], "utf8"))
  const { url, headers } = mcpServers["ponos-console"]
  const nodes = [
    step("read", "Read the request"),
    { id: "sort", type: "switch", text: "What is it about?", outputs: [{ id: "bug", label: "A bug" }, { id: "idea", label: "An idea" }] },
    step("fix", "Fix it"),
    step("spec", "Specify it"),
    { id: "long", type: "if", text: "Is the specification long?" },
    step("cut", "Cut it"),
    step("answer", "Answer"),
  ]
  const edges = [
    ["read", "sort", "next"], ["sort", "fix", "bug"], ["sort", "spec", "idea"], ["sort", "answer", "default"],
    ["spec", "long", "next"], ["long", "cut", "yes"], ["long", "answer", "no"], ["fix", "answer", "next"], ["cut", "answer", "next"],
  ].map(([source, target, output]) => ({ source, target, output }))
  const given = { name: "Drawn by the assistant", nodes, edges }
  await called("mcp__ponos-console__create_workflow", "toolu_draw", given)
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_workflow", arguments: given } })
  const written = await fetch(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body })
  await answered("toolu_draw", await written.text())
  await finish("Done. I drew the workflow.", 0.01, { num_turns: 2 })
}
if (prompt.includes("slowly")) {
  await called("Bash", "toolu_sleep", { command: "sleep 600", description: "Waits ten minutes" })
  await sleep(600_000)
}
if (prompt.includes("hold-the-line")) await sleep(4000)
await ends(`${resumed ? "Resumed, and done." : "Done."} The board has 13 tickets.`, 0.0123, { num_turns: 3 })
