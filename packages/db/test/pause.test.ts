/** `test_pause.py`: the pause as it is kept on disk. What the daemon makes of it is the daemon's. */

import { expect, test } from "vitest"

import { beginPause, currentPause, endPause, pauseStopped } from "../src/index.ts"
import { folder } from "./support.ts"

test("a pause is kept on disk, and is no pause once its end has passed", () => {
  const state = folder()
  const held = beginPause(state, { mode: "drain", until: "+1h", by: "Léa" })
  expect(currentPause(state)).toEqual(held)
  expect(held.by).toBe("Léa")
  expect(held.until).not.toBe("")
  expect(currentPause(state, new Date(Date.now() + 2 * 3_600_000))).toBeNull()
  expect(currentPause(state), "looking at it later did not end it").toEqual(held)
})

test("pausing a paused Ponos changes its mode and end, and keeps the rest", () => {
  const state = folder()
  const first = beginPause(state, { mode: "drain", until: "+1h", by: "Léa" })
  pauseStopped(state, ["a", "b"])
  const again = beginPause(state, { mode: "now", by: "terminal" })
  expect(again).toEqual({ since: first.since, stopped: ["a", "b"], mode: "now", until: "", by: "terminal" })
  pauseStopped(state, ["b", "c"])
  expect(endPause(state)?.stopped).toEqual(["a", "b", "c"])
  expect(currentPause(state)).toBeNull()
  expect(endPause(state), "ended once, and only once").toBeNull()
})

test.each([
  ["soon", ""],
  ["drain", "whenever"],
  ["drain", "2020-01-01 09:00"],
])("a pause “%s” until “%s” is refused, and writes nothing", (mode, until) => {
  const state = folder()
  expect(() => beginPause(state, { mode, until })).toThrow()
  expect(endPause(state)).toBeNull()
})
