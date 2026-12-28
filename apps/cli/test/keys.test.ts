/** The vault, the console's keys and the hook. */

import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { describe, expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

describe("the keys", { timeout: 120_000 }, () => {
  const at = home(CONFIGURATION)
  seed(at)
  const lines = new Lines(at)

  test("the vault is told, and a value is never said back", async () => {
    await lines.say(["vault"])
    const set = ["vault", "set", "stripe key", "--project", "Été & Co", "--description", "Payer", "--url", "https://stripe.com"]
    const said = await lines.say(set, { stdin: "sk_test_un-secret-bien-long" })
    expect(said.out + said.err).not.toContain("un-secret-bien-long")
    await lines.say(["vault", "set", "STRIPE_KEY"], { stdin: "sk_test_un-autre-secret-long" })
    await lines.say(["vault", "set", "site", "--kind", "login", "--all-projects"], { stdin: "bob\nun mot de passe\n" })
    await lines.say(["vault", "set", "PONOS_WEB_TOKEN"], { stdin: "un-secret-bien-long", code: 1 })
    await lines.say(["vault", "set", "COURT"], { stdin: "abc", code: 1 })
    await lines.say(["vault", "set", "TARD", "--expires", "demain"], { stdin: "un-secret-bien-long", code: 1 })
    await lines.say(["vault", "rm", "SITE"], { code: 1 })
    await lines.say(["vault", "rm", "SITE", "--yes"])
    await lines.say(["vault", "rm", "SITE", "--yes"], { code: 1 })
    await lines.say(["vault", "rotate"])
    await lines.say(["vault", "list"])
  })

  test("the keys of the MCP server are drawn, listed and taken back", async () => {
    await lines.say(["mcp", "token", "--name", "Un agent", "--read-only"])
    // Two drawn within one second are listed in no particular order.
    const board = new DatabaseSync(join(at.state, "ponos.db"))
    board.exec("UPDATE mcp_clients SET created_at = '2026-01-01T00:00:00+00:00' WHERE name = 'Un agent'")
    board.close()
    await lines.say(["mcp", "token"])
    await lines.say(["mcp"])
    await lines.say(["mcp", "revoke", "personne"], { code: 1 })
    await lines.say(["service", "run", "--sign-out-everywhere"])
    await lines.say(["mcp", "list", "-n", "1"])
  })

  test("the console's token, its second factor, and a hook", async () => {
    await lines.say(["service", "run", "--print-token"])
    writeFileSync(join(at.state, "web", "token.configured"), "")
    await lines.say(["service", "run", "--print-token"], { code: 1 })
    await lines.say(["machine", "totp", "--label", "moi"])
    await lines.say(["machine", "totp", "--off"])
    const rules = join(at.config, "rules.json")
    writeFileSync(rules, JSON.stringify({ force_push: true }))
    const event = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } })
    await lines.say(["hook", "pre-tool-use", "--rules", rules], { stdin: event })
    const said = await lines.say(["hook", "pre-tool-use", "--rules", rules], { stdin: event.replace('"ls"', '"git push --force"') })
    expect(JSON.parse(said.out)).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } })
  })
})
