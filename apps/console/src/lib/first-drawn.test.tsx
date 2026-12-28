import { act, renderHook, waitFor } from "@testing-library/react"
import { expect, test } from "vitest"

import { fitting, inSight, useFirstDrawn } from "./first-drawn"

test("a column first draws the cards the screen shows, and one more", () => {
  expect(fitting(900)).toBe(8)
  // A window lower than what is around the cards still shows some.
  expect(fitting(200)).toBe(2)
})

test("the columns in sight are those from the one the board opens on", () => {
  expect(inSight(8, 0, 1512)).toEqual([0, 5])
  expect(inSight(8, 2, 1512)).toEqual([2, 7])
  // Opened on the last, the strip stops at its end.
  expect(inSight(8, 7, 1512)).toEqual([3, 8])
  expect(inSight(2, 0, 1512)).toEqual([0, 5])
})

test("the rest comes by itself, out of sight included, and only once there is a board", async () => {
  const { result, rerender } = renderHook(({ most }) => useFirstDrawn(most), { initialProps: { most: 0 } })
  const first = { near: fitting(window.innerHeight), far: 1 }
  expect(result.current).toEqual(first)
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)))
  expect(result.current).toEqual(first)

  rerender({ most: 50 })
  await waitFor(() => expect(result.current).toEqual({ near: Infinity, far: Infinity }))
})
