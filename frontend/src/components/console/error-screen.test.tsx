import * as React from "react"
import { render, screen } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { afterEach, describe, expect, test, vi } from "vitest"

import { retried } from "@/lib/retry"

import { Guarded } from "./error-screen"

/* A page that throws, and a part of a page that does not arrive: a request cut
 * on the way, as a browser whose machine changes networks cuts them. */

const cut = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module"))
const arrives = () => Promise.resolve({ default: () => <p>The ideas</p> })

const pageOf = (load: () => Promise<{ default: React.FC }>, resetKey = "") => {
  const Part = React.lazy(() => retried(load))
  return (
    <>
      <nav>Menu</nav>
      <Guarded resetKey={resetKey}>
        <React.Suspense fallback={null}>
          <Part />
        </React.Suspense>
      </Guarded>
    </>
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("a part that does not arrive", () => {
  test("is asked for once more, and drawn", async () => {
    const load = vi.fn(arrives).mockImplementationOnce(cut)
    render(pageOf(load))
    expect(await screen.findByText("The ideas")).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(load).toHaveBeenCalledTimes(2)
  })

  test("cut twice, gives the error screen and is not asked for again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const load = vi.fn(cut)
    render(pageOf(load))
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe("a page that throws", () => {
  const Broken = (): React.ReactNode => {
    throw new Error("no such idea")
  }

  test("is replaced where it was, with the ways out and the detail", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(
      <>
        <nav>Menu</nav>
        <Guarded>
          <Broken />
        </Guarded>
      </>
    )
    expect(screen.getByText("Menu")).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toContain("This page could not be displayed")
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Back to the board" }).getAttribute("href")).toBe(
      "/?view=console/tickets/list"
    )
    await userEvent.click(screen.getByText("Technical details"))
    expect(screen.getByText(/no such idea/)).toBeTruthy()
  })

  test("is left behind by going elsewhere", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { rerender } = render(
      <Guarded resetKey="ideas">
        <Broken />
      </Guarded>
    )
    rerender(
      <Guarded resetKey="board">
        <p>The board</p>
      </Guarded>
    )
    expect(screen.getByText("The board")).toBeTruthy()
  })
})
