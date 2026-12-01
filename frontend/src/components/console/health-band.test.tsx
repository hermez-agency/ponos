import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { HealthCheck, HealthReport } from "@/lib/types"

import { HealthBand } from "./health-band"

/* Hiding a warning from the band: kept with the browser, back when its message changes. */

const check = (code: string, said: string, state: HealthCheck["state"] = "warn"): HealthCheck =>
  ({
    code,
    group: "projects",
    state,
    title: code,
    said,
    params: {},
    cause: "",
    steps: [],
    url: "",
    evidence: "",
    notes: [],
    fix: null,
  }) as HealthCheck

const world: { checks: HealthCheck[] } = { checks: [] }
const report = () => ({ checks: world.checks, checked_at: "2026-12-01T10:00:00Z" }) as unknown as HealthReport

vi.mock("@/lib/api", () => ({
  api: { health: () => Promise.resolve(report()), fixHealth: () => Promise.resolve(report()) },
  why: String,
}))
vi.mock("@/lib/role", () => ({ isAdmin: () => true }))

const KEY = "ponos.health.dismissed"
const rows = () => screen.queryAllByTestId("health-check")
const open = async () => {
  await screen.findByTestId("health-band")
  if (!screen.queryAllByTestId("health-check").length) fireEvent.click(screen.getByTestId("health-toggle"))
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem("ponos-health-open", "open")
  world.checks = [check("ci.a", "a has no CI"), check("ci.b", "b has no CI"), check("board.read", "unreadable", "error")]
})
afterEach(cleanup)

describe("hiding a warning", () => {
  test("a cross hides the line, counts only the visible ones and survives a reload", async () => {
    const { unmount } = render(<HealthBand />)
    await open()
    expect(rows()).toHaveLength(3)
    expect(screen.getAllByTestId("health-dismiss")).toHaveLength(2) // the error has none
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    expect(rows()).toHaveLength(2)
    expect(screen.getByTestId("health-toggle").textContent).toContain("1 warning")
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY) ?? "{}"))).toHaveLength(1)
    unmount()
    render(<HealthBand />)
    await open()
    expect(rows()).toHaveLength(2)
  })

  test("a changed message brings it back, and what the server forgot leaves the storage", async () => {
    const { unmount } = render(<HealthBand />)
    await open()
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    unmount()
    world.checks = [check("ci.a", "a has no CI, nor does c"), check("board.read", "unreadable", "error")]
    render(<HealthBand />)
    await open()
    expect(rows()).toHaveLength(2)
    expect(localStorage.getItem(KEY)).toBe("{}")
  })

  test("hidden ones can be shown, restored one by one or all at once", async () => {
    world.checks = [check("ci.a", "a"), check("ci.b", "b")]
    render(<HealthBand />)
    await open()
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    expect(rows()).toHaveLength(0)
    expect(screen.getByTestId("health-hidden-note").textContent).toContain("2 warnings hidden")
    fireEvent.click(screen.getByTestId("health-hidden-show"))
    expect(screen.getAllByTestId("health-hidden-check")).toHaveLength(2)
    fireEvent.click(screen.getAllByTestId("health-restore")[0])
    expect(rows()).toHaveLength(1)
    fireEvent.click(screen.getByTestId("health-restore-all"))
    expect(rows()).toHaveLength(2)
  })

  test("a storage that fails never fails the page", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("off")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("off")
    })
    render(<HealthBand />)
    await screen.findByTestId("health-band")
    fireEvent.click(screen.getByTestId("health-toggle"))
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    expect(rows()).toHaveLength(2)
    vi.restoreAllMocks()
  })
})
