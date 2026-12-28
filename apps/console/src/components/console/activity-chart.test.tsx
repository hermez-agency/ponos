import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import type { StatisticsDay } from "@/lib/types"

import { ActivityChart } from "./activity-chart"

/* The axes of the activity chart are HTML over the SVG: SVG text, painted again
 * at every frame by the desktop application's engine, is what made a ticket's
 * window slow over the board. jsdom lays nothing out, so the width is given.
 */

const POINTS = [
  { day: "2026-12-26", created: 4, closed: 1, open: 40, cost: 0 },
  { day: "2026-12-27", created: 3, closed: 2, open: 41, cost: 3.42 },
  { day: "2026-12-28", created: 2, closed: 1, open: 42, cost: 5 },
] as StatisticsDay[]

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function drawn() {
  const { container } = render(
    <ActivityChart
      points={POINTS}
      labels={{ created: "Created", closed: "Closed", open: "Open", spent: "Spent" }}
      label="Activity"
      day={(point) => point.day.slice(5)}
      longDay={(point) => point.day}
    />
  )
  const chart = container.querySelector<SVGSVGElement>('[data-slot="activity-chart"]')!
  const axes = container.querySelector<HTMLElement>('[data-slot="activity-axes"]')!
  return { container, chart, axes }
}

test("the axes are written over the SVG, and no text is left in it", () => {
  const { chart, axes } = drawn()
  expect(chart.querySelectorAll("text")).toHaveLength(0)
  const said = Array.from(axes.children, (one) => one.textContent)
  // The flows, the open tickets on their own scale, the dollars, then the days.
  expect(said).toEqual(["0", "1", "2", "3", "4", "0", "20", "40", "60", "$0", "$1", "$2", "$3", "$4", "12-26", "12-27", "12-28"])
})

test("the last day ends where its point is, the others are centred on theirs", () => {
  const { axes } = drawn()
  const [first, , last] = Array.from(axes.children).slice(-3) as HTMLElement[]
  expect(first.className).toContain("-translate-x-1/2")
  expect(last.className).not.toContain("-translate-x-1/2")
  expect(last.style.right).not.toBe("")
})

test("the pointer goes through the axes, and still finds its day", () => {
  const { container, chart, axes } = drawn()
  expect(axes.className).toContain("pointer-events-none")
  fireEvent.pointerMove(chart, { clientX: 300 })
  expect(container.querySelector('[data-slot="activity-tooltip"]')?.textContent).toContain("2026-12-27")
})
