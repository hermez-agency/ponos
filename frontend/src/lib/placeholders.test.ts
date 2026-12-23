/* A sentence's holes are written `{{name}}`, the only ones react-mini-i18n fills.
 *
 * Two were written `{name}`, and the settings said « Maintenant : {state} ·
 * service {service} » to whoever opened them. Read from the dictionaries: a
 * sentence with a hole has its French there, under the same key.
 */
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

const HERE = new URL("./", import.meta.url)

for (const name of readdirSync(HERE).filter((file) => /french\.ts$/.test(file)))
  test(`${name} has no hole written with a single brace`, () => {
    const lines = readFileSync(new URL(name, HERE), "utf8").split("\n")
    assert.deepEqual(
      lines.filter((line) => /(?<!\{)\{\w+\}(?!\})/.test(line)),
      []
    )
  })
