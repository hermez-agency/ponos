import { expect, test } from "vitest"

import { publishBoard } from "@/lib/board-store"
import type { Board } from "@/lib/types"

import { columnTitle, statusWord } from "./ticket-bits"

/* A column is said in the console's words wherever it is named, by its key or
 * by the status the board spells it with: the list said "progress" and the
 * journal "Passé de Prêt à Progress". */

publishBoard({
  version: 1,
  columns: [
    { key: "running", name: "progress" },
    { key: "review", name: "review" },
    { key: "parked", name: "Icebox" },
  ],
  tickets: [],
} as unknown as Board)

test("the board's own word for a column the runner knows is said in the console's", () => {
  expect(columnTitle("running", "progress")).toBe("In progress")
  expect(columnTitle("progress")).toBe("In progress")
  expect(statusWord("progress")).toBe("In progress")
  expect(statusWord("")).toBe("Draft")
})

test("a column of the board's making keeps its word", () => {
  expect(columnTitle("parked", "Icebox")).toBe("Icebox")
  expect(statusWord("Icebox")).toBe("Icebox")
})
