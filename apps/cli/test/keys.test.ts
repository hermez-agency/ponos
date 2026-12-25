/** The vault, the console's keys and the hook, compared with the installed ones. */

import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { describe, expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

describe("the keys", { timeout: 120_000 }, () => {
  const at = home(CONFIGURATION)
  seed(at)
  const lines = Lines.on(at)

  test("the vault is told the same, and a value is never said back", async () => {
    await lines.same(["vault"])
    const set = ["vault", "set", "stripe key", "--project", "Été & Co", "--description", "Payer", "--url", "https://stripe.com"]
    const { built } = await lines.same(set, { stdin: "sk_test_un-secret-bien-long" })
    expect(built.out + built.err).not.toContain("un-secret-bien-long")
    await lines.same(["vault", "set", "STRIPE_KEY"], { stdin: "sk_test_un-autre-secret-long" })
    await lines.same(["vault", "set", "site", "--kind", "login", "--all-projects"], { stdin: "bob\nun mot de passe\n" })
    await lines.same(["vault", "set", "PONOS_WEB_TOKEN"], { stdin: "un-secret-bien-long", code: 1 })
    await lines.same(["vault", "set", "COURT"], { stdin: "abc", code: 1 })
    await lines.same(["vault", "set", "TARD", "--expires", "demain"], { stdin: "un-secret-bien-long", code: 1 })
    await lines.same(["vault", "rm", "SITE"], { code: 1 })
    await lines.same(["vault", "rm", "SITE", "--yes"])
    await lines.same(["vault", "rm", "SITE", "--yes"], { code: 1 })
    await lines.same(["vault", "rotate"])
    await lines.same(["vault", "list"])
  })

  test("the keys of the MCP server are drawn, listed and taken back", async () => {
    await lines.same(["mcp", "token", "--name", "Un agent", "--read-only"])
    // Two drawn within one second are listed in no particular order, by either.
    for (const { state } of Object.values(lines.homes)) {
      const board = new DatabaseSync(join(state, "ponos.db"))
      board.exec("UPDATE mcp_clients SET created_at = '2026-01-01T00:00:00+00:00' WHERE name = 'Un agent'")
      board.close()
    }
    await lines.same(["mcp", "token"])
    await lines.same(["mcp"])
    await lines.same(["mcp", "revoke", "personne"], { code: 1 })
    await lines.same(["service", "run", "--sign-out-everywhere"])
    await lines.same(["mcp", "list", "-n", "1"])
  })

  test("the console's token, its second factor, and a hook", async () => {
    await lines.same(["service", "run", "--print-token"])
    for (const { state } of Object.values(lines.homes)) writeFileSync(join(state, "web", "token.configured"), "")
    await lines.same(["service", "run", "--print-token"], { code: 1 })
    await lines.same(["machine", "totp", "--label", "moi"])
    await lines.same(["machine", "totp", "--off"])
    const rules = join(lines.homes.python.config, "rules.json")
    writeFileSync(rules, JSON.stringify({ force_push: true }))
    const event = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } })
    await lines.same(["hook", "pre-tool-use", "--rules", rules], { stdin: event })
    const { built } = await lines.same(["hook", "pre-tool-use", "--rules", rules], { stdin: event.replace('"ls"', '"git push --force"') })
    expect(JSON.parse(built.out)).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } })
  })
})
