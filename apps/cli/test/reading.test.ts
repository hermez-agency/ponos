/** Each command that reads, compared with the installed one on the same throwaway board. */

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

/** What only reads: many at a time, on boards nobody writes. */
async function sameEach(lines: Lines, asked: readonly (readonly [line: readonly string[], code?: number])[]): Promise<void> {
  const waiting = [...asked]
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await lines.same(next[0], { code: next[1] ?? 0 })
  }
  await Promise.all([worker(), worker(), worker()])
}

describe("on a board with one card of each sort", { timeout: 120_000 }, () => {
  const at = home(CONFIGURATION)
  const { held = "", review = "" } = seed(at, "cards")
  mkdirSync(join(at.state, "logs"), { recursive: true })
  const said = [
    { type: "assistant", message: { content: [{ type: "text", text: "Je lis le dépôt." }] } },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: "ls -la" } }] } },
    { type: "result", num_turns: 3, total_cost_usd: 0.25 },
  ]
  writeFileSync(join(at.state, "logs", `20261109-100000-${held.slice(-8)}.jsonl`), said.map((one) => `${JSON.stringify(one)}\n`).join(""))
  const lines = Lines.on(at)

  test("what reads says the same", async () => {
    await sameEach(lines, [
      [["list"]],
      [["status"]],
      [["projects"], 1],
      [["schedules"]],
      [["schedules", "--run", "nope"], 1],
      [["subtypes"], 0],
      [["history"]],
      [["history", "-n", "2"]],
      [["history", "--csv", "--since", "2026-11-01", "--to", "2026-11-30"]],
      [["history", "--csv", "--project", "Boutique", "--month", "2026-11"]],
      [["history", "--csv", "--month", "2026-13"], 2],
      [["show", held]],
      [["show", "BOU-3"]],
      [["show", "T-1"]],
      [["show", review, "--result"]],
      [["show", "nope"], 1],
      [["logs"]],
      [["logs", "--runs"]],
      [["logs", "--runs", held]],
      [["logs", held]],
      [["logs", held, "--raw"]],
      [["logs", "nope"], 1],
      [["stop"]],
      [["clean"]],
      [["service"]],
      [["service", "on"], 1],
      [["service", "off"], 1],
      [["vault"]],
      [["mcp"]],
      [["computer"]],
      [["computer", "orca"]],
      [["tailscale"], 1],
      [["tailscale", "enable"], 1],
      [["run", "--dry-run", "--ticket", "nope"], 1],
      [["config", "--convert"]],
      [["open", "https://x"], 1],
      [["open", "ponos://session/0f1e2d3c-0000-4000-8000-000000000000?cwd=/nowhere"], 1],
    ])
  })
})

test("a file that is refused is said by each command its own way", { timeout: 120_000 }, async () => {
  const at = home("[runner]\nlangage = \"fr\"\n")
  const lines = Lines.on(at)
  for (const [line, code] of [
    [["list"], 2],
    [["status"], 2],
    [["service"], 2],
    [["config"], 2],
    [["tailscale"], 2],
    [["computer"], 2],
    [["service", "run", "--print-token"], 2],
    [["history"], 0],
    [["mcp"], 0],
    [["clean"], 0],
  ] as const) await lines.same(line, { code })
})

test("the secrets of an older file go to the vault, said once", { timeout: 60_000 }, async () => {
  const at = home('[notify.telegram]\ntoken = "123456:un-jeton-bien-long"\nchat = "42"\n')
  writeFileSync(join(at.config, "secrets.env"), "PONOS_WEB_PASSWORD=un mot de passe\n")
  const lines = Lines.on(at)
  await lines.same(["history"])
  await lines.same(["history"])
})

test("with nothing to do, a run says nothing to a journal", { timeout: 60_000 }, async () => {
  const lines = Lines.on(home(CONFIGURATION))
  await lines.same(["run"])
  await lines.same(["run", "--dry-run"])
  await lines.same(["list"])
  await lines.same(["projects"])
  await lines.same(["subtypes"])
  await lines.same(["status"])
})
