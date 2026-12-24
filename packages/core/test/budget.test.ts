import { expect, test } from "vitest"

import { proposedLimit } from "../src/index.ts"

test("the limit proposed is the highest ordinary day, with headroom", () => {
  expect(proposedLimit([20, 40, 30, 50, 0, 100, 600])).toMatchObject({ days: 5, discarded: 1, highest: 100, daily_usd: 120 })
})

test("days all alike leave none aside, and too few propose nothing", () => {
  expect(proposedLimit([10, 10, 10, 10, 11])).toMatchObject({ days: 5, discarded: 0, highest: 11, daily_usd: 15 })
  expect(proposedLimit([10, 10, 10, 10, 0])).toBeNull()
})
