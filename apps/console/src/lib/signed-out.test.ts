import assert from "node:assert/strict"
import { test } from "node:test"

import { signedOut } from "./signed-out.ts"

test("what Claude Code says when nobody is signed in is recognised", () => {
  for (const said of [
    "Not logged in · Please run /login",
    "  Not logged in · Please run /login\n",
    "Login expired · Please run /login",
    "Failed to authenticate: OAuth session expired and could not be refreshed",
    "OAuth token has expired",
  ])
    assert.equal(signedOut(said), true, said)
})

test("an answer that quotes it, another failure and nothing at all are not", () => {
  for (const said of [
    "Your log says “Not logged in · Please run /login”.",
    "Not logged in · Please run /login\n\nThat is what the server prints.",
    "Invalid API key",
    "",
    undefined,
  ])
    assert.equal(signedOut(said), false, String(said))
})
