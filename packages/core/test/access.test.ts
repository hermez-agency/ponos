import { expect, it } from "vitest"

import { neededAccess, needTold } from "../src/index.ts"

it("reads what a ticket needs off its own line, and not off an example", () => {
  const body =
    "Publie la version.\n\n" +
    "**Accès requis** : npm, `gh`, coffre NPM_TOKEN, navigateur Hermez; sudo\n" +
    "```\nAccès requis : vault EXAMPLE\n```\n"
  expect(neededAccess(body)).toEqual([
    { kind: "npm", name: "" },
    { kind: "github", name: "" },
    { kind: "vault", name: "NPM_TOKEN" },
    { kind: "browser", name: "hermez" },
    { kind: "", name: "sudo" },
  ])
  expect(neededAccess("Required access: vault:KEY")).toEqual([{ kind: "vault", name: "KEY" }])
  expect(neededAccess("On a besoin d'un accès npm.")).toEqual([])
})

it("names each need once, and keeps a word nobody knows", () => {
  expect(neededAccess("Accès requis : npm, NPM.\n> acces requis: coffre, constructor")).toEqual([
    { kind: "npm", name: "" },
    { kind: "", name: "coffre" },
    { kind: "", name: "constructor" },
  ])
  expect([{ kind: "vault", name: "KEY" } as const, { kind: "npm", name: "" } as const].map(needTold)).toEqual(["vault KEY", "npm"])
})
