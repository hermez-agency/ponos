import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { WorkflowNodeSettings } from "./workflow-node-settings"

/* What the ticket of a workflow's prompt is born with: chosen with the controls of
 * a recurrence's form, each written into the node alone, "" to let it go. */

const board = { choices: { type: [{ value: "code", label: "Code" }, { value: "external", label: "Action externe" }] } }
vi.mock("@/lib/board-store", async (original) => ({
  ...(await original<object>()),
  useBoardWith: (select: (held: unknown) => unknown) => select(board),
}))

const draw = (settings: object, readOnly = false) => {
  const onChange = vi.fn()
  render(<WorkflowNodeSettings node={{ id: "a", type: "prompt", ...settings }} readOnly={readOnly} onChange={onChange} />)
  return onChange
}

afterEach(cleanup)

describe("the settings of a prompt's ticket", () => {
  it("writes the one chosen, and lets go of one pressed again", async () => {
    const onChange = draw({ kind: "code" })
    fireEvent.click(await screen.findByRole("button", { name: "External action" }))
    expect(onChange).toHaveBeenLastCalledWith({ kind: "external" })
    fireEvent.click(screen.getByRole("button", { name: "Code" }))
    expect(onChange).toHaveBeenLastCalledWith({ kind: "" })
    fireEvent.click(await screen.findByRole("button", { name: "Never" }))
    expect(onChange).toHaveBeenLastCalledWith({ validation: "forced" })
  })

  it("says what is left to the runner and to the project", async () => {
    draw({})
    expect((await screen.findByRole("combobox", { name: "Model" })).textContent).toBe("the runner's model")
    expect(screen.getByRole("combobox", { name: "Effort" }).textContent).toBe("Default")
    expect((await screen.findByRole("button", { name: "As the project" })).getAttribute("aria-pressed")).toBe("true")
  })

  it("only says what was chosen on a workflow that is read", () => {
    draw({ kind: "external", model: "sonnet", effort: "high" }, true)
    expect(screen.getByText("External action")).toBeTruthy()
    expect(screen.getByText("sonnet")).toBeTruthy()
    expect(screen.getByText("High effort")).toBeTruthy()
    expect(screen.queryByText("Review")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("draws nothing on a condition, nor on a prompt read with nothing chosen", () => {
    draw({ type: "if" })
    draw({}, true)
    expect(document.querySelector('[data-slot="workflow-node-settings"]')).toBeNull()
  })
})
