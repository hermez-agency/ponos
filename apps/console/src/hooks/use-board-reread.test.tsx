import { renderHook } from "@testing-library/react"
import { expect, test, vi } from "vitest"

import { publishBoard } from "@/lib/board-store"
import { useBoardReread } from "./use-board-reread"

test("a list is read again when the board moves, and once its first rows are drawn", () => {
  const read = vi.fn()
  const { rerender } = renderHook(({ drawn }) => useBoardReread(read, drawn), { initialProps: { drawn: false } })
  expect(read).not.toHaveBeenCalled()
  publishBoard({ version: 1, columns: [], tickets: [] })
  expect(read).toHaveBeenCalledTimes(1)
  // What moved while the rows were being drawn was thrown away with its reading.
  rerender({ drawn: true })
  expect(read).toHaveBeenCalledTimes(2)
  rerender({ drawn: true })
  expect(read).toHaveBeenCalledTimes(2)
})
