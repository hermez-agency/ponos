import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { EffortField } from "./ticket-settings"

const board = { choices: { effort: ["low", "medium", "high", "xhigh", "max"].map((value) => ({ value, label: value })) } }
vi.mock("@/lib/role", async (original) => ({ ...(await original<object>()), canAct: () => true }))
vi.mock("@/lib/board-store", async (original) => ({
  ...(await original<object>()),
  patchTicket: vi.fn(),
  useBoardWith: (select: (held: unknown) => unknown) => select(board),
}))

const ticket = (effort: string, column = "ready", model = "opus") =>
  ({ id: "a".repeat(32), column, effort, model }) as never

const draw = (given: never) =>
  render(
    <EffortField ticket={given}>
      <span>read only</span>
    </EffortField>
  )

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe("the ticket's effort", () => {
  it("says the level chosen, and the default when there is none", () => {
    draw(ticket("high"))
    expect(screen.getByRole("combobox", { name: "Change the effort" }).textContent).toBe("High effort")
    cleanup()
    draw(ticket(""))
    expect(screen.getByRole("combobox").textContent).toBe("Default")
  })

  it("says a session under way keeps its own", () => {
    draw(ticket("high", "running"))
    expect(screen.getByText(/Counts from the next session/)).toBeTruthy()
    cleanup()
    draw(ticket("high"))
    expect(screen.queryByText(/Counts from the next session/)).toBeNull()
  })

  it("says what the model makes of a level it does not take", () => {
    draw(ticket("xhigh", "ready", "claude-opus-4-6"))
    expect(screen.getByText(/stops at high effort/)).toBeTruthy()
  })

  it("is read only once the ticket is done", () => {
    draw(ticket("high", "done"))
    expect(screen.getByText("read only")).toBeTruthy()
    expect(screen.queryByRole("combobox")).toBeNull()
  })
})
