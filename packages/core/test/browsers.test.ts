/** Which browser a ticket acts in, read in its body. */

import { expect, test } from "vitest"

import { actsInBrowser, asksForProfile, kindOf, KINDS, namedBrowser, namedProfiles } from "../src/index.ts"

const DECLARED = ["cardona", "hermez"]

test("a ticket names its browser in a line of its own, never in a sentence", () => {
  expect(namedBrowser("Ouvre Dokploy.\nNavigateur : Chrome\n")).toBe("chrome")
  expect(namedBrowser("- **Browser:** Ponos")).toBe("ponos")
  expect(namedBrowser("browser: claude in chrome")).toBe("chrome")
  expect(namedBrowser("Le navigateur chrome est lent.")).toBe("")
  expect(namedBrowser("Navigateur : hermez")).toBe("")
})

test("a ticket names its profiles in a line of its body, in the order they are declared", () => {
  expect(namedProfiles(DECLARED, "Publie le post.\n\nNavigateur : hermez\n")).toEqual(["hermez"])
  expect(namedProfiles(DECLARED, "- **Browsers:** Hermez, cardona")).toEqual(DECLARED)
  expect(namedProfiles(DECLARED, "Profil : cardona\nNavigateur : hermez")).toEqual(DECLARED)
  expect(namedProfiles(DECLARED, "Navigateur : chrome")).toEqual([])
  expect(namedProfiles(DECLARED, "Le navigateur hermez, sans ligne à lui")).toEqual([])
  expect(namedProfiles([], "Navigateur : hermez")).toEqual([])
})

test("a name nobody declared is still a browser asked for, each time it is read", () => {
  for (const _ of [1, 2]) expect(asksForProfile("Navigateur : personne")).toBe(true)
  expect(asksForProfile("Rien à ouvrir.")).toBe(false)
})

test("an external ticket and a publication act in a browser", () => {
  expect((["external", "publication", "code", ""] as const).map(actsInBrowser)).toEqual([true, true, false, false])
})

test("every type is read by its key, as the database keeps it, `external` like the others", () => {
  expect(KINDS.map(kindOf)).toEqual([...KINDS])
})
