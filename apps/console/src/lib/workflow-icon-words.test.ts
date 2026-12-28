/* What the picker of a node's icon finds, and what it holds.
 *
 *     pnpm test         (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { calledIn, EMOJI_THEMES, emojiIn, ICON_THEMES, searched, type Theme } from "./workflow-icon-words.ts"

const found = (themes: readonly Theme[], query: string, titled?: (title: string) => string) =>
  searched(themes, query, titled).flatMap(({ choices }) => choices.map(([value]) => value))

test("an icon is found in French and in English, past accents and case", () => {
  for (const query of ["fusée", "FUSEE", "rocket", "lancement"]) assert.ok(found(ICON_THEMES, query).includes("rocket"), query)
  assert.ok(found(EMOJI_THEMES, "fusee").includes("🚀"))
  // Every word has to be there: more of them find less.
  assert.ok(found(ICON_THEMES, "carte bancaire").includes("credit-card"))
  assert.deepEqual(found(ICON_THEMES, "carte zzz"), [])
  assert.equal(found(ICON_THEMES, "  ").length, found(ICON_THEMES, "").length)
})

test("a theme found by its name keeps all it holds, in the page's language too", () => {
  const french = (title: string) => (title === "Code and systems" ? "Code et systèmes" : title)
  const code = ICON_THEMES.find(({ title }) => title === "Code and systems")
  assert.equal(searched(ICON_THEMES, "systemes", french)[0]?.choices.length, code?.choices.length)
})

test("an emoji typed or pasted is taken for itself, and one only", () => {
  assert.equal(emojiIn(" 🦊 "), "🦊")
  assert.equal(emojiIn("👩🏽‍💻"), "👩🏽‍💻")
  assert.equal(emojiIn("🦊🦊"), "")
  assert.equal(emojiIn("renard"), "")
})

test("each is offered once, with a name in both languages", () => {
  for (const themes of [ICON_THEMES, EMOJI_THEMES] as const) {
    const choices = themes.flatMap((theme) => [...theme.choices])
    assert.equal(new Set(choices.map(([value]) => value)).size, choices.length)
    assert.deepEqual(choices.filter((choice) => !calledIn(choice, "fr") || !calledIn(choice, "en")), [])
  }
  assert.deepEqual(EMOJI_THEMES.flatMap(({ choices }) => choices.map(([value]) => value)).filter((value) => !emojiIn(value)), [])
})
