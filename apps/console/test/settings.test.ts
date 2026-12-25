/**
 * What the contract cannot show of the settings page: that nothing of the file is out of its
 * reach. The last case of `test_web_settings.py` that reads the description itself; the others
 * are asked of both consoles, in `writes.test.ts`.
 */

import { KINDS } from "@ponos/core"
import { FILE, SECRETS } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { SECTIONS } from "../src/server/settings-fields.ts"

/** Named in the file, and changed where they are read rather than on this page. */
const ELSEWHERE = [
  // The people a channel listens to, the ceiling of one “On” prompt, where Cua Driver is.
  "notify.telegram.allowed_users",
  "notify.slack.allowed_users",
  "computer.command",
  ...["guards", "vault", "install", "machine", "browsers", "github"].map((table) => `${table}.`),
]
/** Said another way on the page: a list drawn as switches, a reserve as where to stop. */
const REWORDED: Readonly<Record<string, readonly string[]>> = {
  "runner.force_validated": KINDS.filter((kind) => kind !== "diagnostic").map((kind) => `runner.force_validated_${kind}`),
  "runner.credit_reserve_percent": ["runner.credit_stop_percent"],
}

function keysOf(parts: object, under = ""): string[] {
  return Object.entries(parts).flatMap(([name, part]: [string, object]) => {
    const inner = "parts" in part ? (part.parts as object) : null
    return inner ? keysOf(inner, `${under}${name}.`) : [`${under}${name}`]
  })
}

test("every setting the file holds is one the page can reach, and it describes no other", () => {
  const held = [...keysOf(FILE.parts), ...Object.keys(SECRETS)]
    .filter((name) => !ELSEWHERE.some((one) => (one.endsWith(".") ? `${name}.`.startsWith(one) : name === one)))
    .flatMap((name) => REWORDED[name] ?? [name])
  const fields = SECTIONS.flatMap((section) => section.fields)
  expect(fields.map(({ table, key }) => `${table}.${key}`).toSorted()).toEqual(held.toSorted())
  for (const field of fields) {
    expect(field.label).not.toBe("")
    if (field.kind === "choice") expect(field.choices?.length, field.key).toBeGreaterThan(0)
  }
})
