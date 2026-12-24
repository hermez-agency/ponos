import type { UIMessage } from "@tanstack/ai-react"
import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { underWay, Working } from "./working"

/* Ponos at work: how long, and on what. */

const message = (role: "user" | "assistant", parts: unknown[], createdAt?: Date) =>
  ({ id: Math.random().toString(), role, parts, createdAt }) as unknown as UIMessage

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("the turn under way", () => {
  const asked = new Date(2026, 11, 21, 9)

  test("counts from the message that started it, and names the call not yet answered", () => {
    const call = { type: "tool-call", id: "c1", name: "Grep", arguments: "{}", state: "input-complete" }
    expect(underWay([message("user", [], asked), message("assistant", [call])])).toEqual({
      since: asked.getTime(),
      step: "Searches the code",
    })
  })

  test("a call answered is no longer the step; words written after it neither", () => {
    const call = { type: "tool-call", id: "c1", name: "Grep", arguments: "{}", state: "input-complete" }
    const result = { type: "tool-result", toolCallId: "c1", content: "", state: "complete" }
    expect(underWay([message("user", [], asked), message("assistant", [call, result])]).step).toBeUndefined()
    const words = { type: "text", content: "Found it." }
    const open = { ...call, id: "c2" }
    expect(underWay([message("user", [], asked), message("assistant", [open, words])]).step).toBeUndefined()
  })

  test("a thought still arriving is thinking", () => {
    const thought = { type: "thinking", content: "hm" }
    expect(underWay([message("user", [], asked), message("assistant", [thought])]).step).toBe("Thinking…")
  })

  test("nothing to count from when the last message asked is not the one answered", () => {
    expect(underWay([message("assistant", [])]).since).toBeUndefined()
  })
})

describe("the clock", () => {
  test("under reduced motion, says the minutes rather than each second", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: new Date(2026, 11, 21, 9) })
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({ matches: query.includes("reduce"), addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList
    )
    const { container } = render(<Working stopping={false} since={Date.now() - 125_000} />)
    const clock = container.querySelector("[data-slot=working-clock]")!
    expect(clock.textContent).toBe("2 min")
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(clock.textContent).toBe("2 min")
    expect(clock.getAttribute("aria-hidden")).toBe("true")
  })

  test("stopping says so, without the step", () => {
    render(<Working stopping step="Reads a file" />)
    expect(screen.getByRole("status").textContent).toBe("stopping…")
  })
})
