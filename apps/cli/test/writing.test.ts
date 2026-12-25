/** Each command that writes: the same words, the same code, and the same board after. */

import { describe, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

describe("on a board that is worked on", { timeout: 240_000 }, () => {
  const at = home(CONFIGURATION)
  const { ready = "", crashed = "", conflict = "", yes = "" } = seed(at, "waiting")
  const lines = Lines.on(at)

  test("what writes says the same, and leaves the same board", async () => {
    await lines.same(["move", ready, "draft"])
    await lines.same(["move", ready, "ready", "--from", "review"], { code: 1 })
    await lines.same(["move", ready, "ready", "--from", "draft", "--at", "2040-01-02 09:00"])
    await lines.same(["move", ready, "nowhere"], { code: 2 })
    await lines.same(["move", ready, "review", "--at", "bientôt"], { code: 1 })
    await lines.same(["schedule", ready, "2041-01-02 09:00"])
    await lines.same(["schedule", ready, "un jour"], { code: 1 })
    await lines.same(["schedule", ready, "--clear"], { code: 2 })
    await lines.same(["comment", ready, "Une remarque.", "En deux morceaux."])
    await lines.same(["comment", ready, "-"], { stdin: "Dit\npar un autre programme.\n" })
    await lines.same(["comment", ready, "-"])
    await lines.same(["edit", ready, "--title", "Un autre titre", "--priority", "80", "--type", "code", "--subtype", "bug"])
    await lines.same(["edit", ready, "--body", "-"], { stdin: "## But\n\nFaire.\n" })
    await lines.same(["edit", ready, "--priority", "900"], { code: 1 })
    await lines.same(["edit", ready, "--after", crashed])
    await lines.same(["edit", ready], { code: 2 })
    await lines.same(["on", ready, "done", "Dis-le à l'équipe."])
    await lines.same(["on", ready])
    await lines.same(["fix", conflict, "--choice", "garde la version de main"])
    await lines.same(["fix", ready], { code: 1 })
    await lines.same(["move", yes, "done"])
    await lines.same(["edit", ready, "--title", "feat: Une chose", "--type", "code", "--subtype", ""])
    await lines.same(["subtypes", "--backfill", "--dry-run"])
    await lines.same(["subtypes", "--backfill"])
    await lines.same(["subtypes", "--backfill", "--all"])
    await lines.same(["stop", ready], { code: 1 })
    await lines.same(["stop", "--all", "--abandon"], { code: 2 })
    await lines.same(["move", ready, "paused"])
    await lines.same(["resume", ready])
    await lines.same(["resume", ready], { code: 1 })
    await lines.same(["show", ready])
    await lines.same(["status"])
    await lines.same(["diagnose", "Le bouton ne répond plus."])
    await lines.same(["diagnose", "--draft", "Un ticket de plus", "--project", "Boutique"])
    await lines.same(["pause", "--until", "+2h"])
    await lines.same(["run"], { code: 1 })
    await lines.same(["pause", "--until", "bientôt"], { code: 1 })
    await lines.same(["resume"])
    await lines.same(["resume"])
    // This one names the ticket in the journal of its moves, which the Python leaves blank from a terminal.
    lines.expectSameTables("sync_journal")
  })
})
