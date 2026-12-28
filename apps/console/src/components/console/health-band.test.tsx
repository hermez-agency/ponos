import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { stopping } from "@/lib/health"
import type { HealthCheck, HealthReport } from "@/lib/types"

import { HealthBand } from "./health-band"
import { HealthPill } from "./health-pill"
import { resetHealth } from "./use-health"

/* The warnings of the runner's line: a pill, a panel, hiding kept with the
 * browser — and the band, for what stops tickets only. */

const check = (code: string, said: string, state: HealthCheck["state"] = "warn", fix: HealthCheck["fix"] = null): HealthCheck =>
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
    fix,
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
// The lines are behind a `lazy()`: they come a moment after the panel.
const lines = async () => {
  await screen.findAllByTestId("health-check")
}
const pill = () => screen.findByTestId("health-pill")
const openPanel = async () => {
  fireEvent.click(await pill())
  await screen.findByTestId("health-list")
  await lines()
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem("ponos-health-open", "open")
  resetHealth()
  world.checks = [check("ci.a", "a has no CI"), check("ci.b", "b has no CI")]
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("the pill", () => {
  test("is absent when nothing is to be said", async () => {
    world.checks = [check("ci.a", "fine", "ok"), check("board.schedules", "set", "info")]
    render(<HealthPill />)
    await new Promise((done) => setTimeout(done, 20))
    expect(screen.queryByTestId("health-pill")).toBeNull()
  })

  test("is grey, with a readable label, while the warnings only inform", async () => {
    render(<HealthPill />)
    const one = await pill()
    expect(one.getAttribute("data-tone")).toBe("grey")
    expect(one.getAttribute("aria-label")).toBe("2 warnings")
    expect(one.textContent).toBe("2")
  })

  test("is amber when a check asks for something: an error, or a warning with a fix", async () => {
    world.checks = [check("ci.a", "a")]
    world.checks.push(check("machine.notify", "no answer", "error"))
    render(<HealthPill />)
    expect((await pill()).getAttribute("data-tone")).toBe("amber")
    cleanup()
    resetHealth()
    world.checks = [check("ci.a", "a", "warn", { action: "x", target: "y", label: "Tidy", confirm: "?", missing: "" } as HealthCheck["fix"])]
    render(<HealthPill />)
    expect((await pill()).getAttribute("data-tone")).toBe("amber")
  })

  test("leaves what stops tickets to the band", async () => {
    world.checks = [check("ci.a", "a"), check("board.tickets", "unreadable", "error")]
    render(<HealthPill />)
    expect((await pill()).textContent).toBe("1")
    cleanup()
    resetHealth()
    render(<HealthBand />)
    await screen.findByTestId("health-band")
    await lines()
    expect(rows().map((row) => row.getAttribute("data-code"))).toEqual(["board.tickets"])
  })

  test("opens a panel with the list, and the keyboard reaches it", async () => {
    render(<HealthPill />)
    const one = await pill()
    one.focus()
    expect(document.activeElement).toBe(one)
    fireEvent.keyDown(one, { key: "Enter" })
    fireEvent.click(one)
    await screen.findByTestId("health-list")
    await lines()
    expect(rows()).toHaveLength(2)
    expect(screen.getByTestId("health-recheck")).toBeTruthy()
  })
})

describe("hiding a warning from the panel", () => {
  test("a cross hides the line, counts only the visible ones and survives a reload", async () => {
    const { unmount } = render(<HealthPill />)
    await openPanel()
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    expect(rows()).toHaveLength(1)
    expect((await pill()).textContent).toBe("1")
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY) ?? "{}"))).toHaveLength(1)
    unmount()
    resetHealth()
    render(<HealthPill />)
    expect((await pill()).textContent).toBe("1")
  })

  test("a changed message brings it back, and what the server forgot leaves the storage", async () => {
    const { unmount } = render(<HealthPill />)
    await openPanel()
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    unmount()
    resetHealth()
    world.checks = [check("ci.a", "a has no CI, nor does c")]
    render(<HealthPill />)
    await openPanel()
    expect(rows()).toHaveLength(1)
    expect(localStorage.getItem(KEY)).toBe("{}")
  })

  test("hidden ones can be shown again, one by one or all at once; all hidden leaves a pill at zero", async () => {
    render(<HealthPill />)
    await openPanel()
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    expect(rows()).toHaveLength(0)
    expect((await pill()).textContent).toBe("0")
    fireEvent.click(await screen.findByTestId("health-hidden-toggle"))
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
    resetHealth()
    render(<HealthPill />)
    await openPanel()
    fireEvent.click(screen.getAllByTestId("health-dismiss")[0])
    expect(rows()).toHaveLength(1)
  })

  test("rechecking from the panel asks the server again", async () => {
    render(<HealthPill />)
    await openPanel()
    world.checks = [check("ci.a", "a has no CI")]
    fireEvent.click(screen.getByTestId("health-recheck"))
    await vi.waitFor(() => expect(rows()).toHaveLength(1))
  })
})

describe("the band", () => {
  test("is absent while nothing stops tickets", async () => {
    render(<HealthBand />)
    await new Promise((done) => setTimeout(done, 20))
    expect(screen.queryByTestId("health-band")).toBeNull()
  })

  test("is drawn for a check that stops tickets, and only for it", async () => {
    world.checks = [check("ci.a", "a"), check("machine.runner", "off", "error"), check("machine.notify", "slack", "error")]
    render(<HealthBand />)
    await screen.findByTestId("health-band")
    await lines()
    expect(rows().map((row) => row.getAttribute("data-code"))).toEqual(["machine.runner"])
    expect(screen.getByTestId("health-toggle").textContent).toContain("1 thing to fix before tickets can run")
  })

  test("opens on its own for a key that can answer instead, until somebody folds it", async () => {
    localStorage.removeItem("ponos-health-open")
    const fix = { action: "use_provider", label: "Use OpenRouter", confirm: "Billed there.", missing: "", target: "openrouter" }
    world.checks = [check("claude.login", "signed out", "error", fix as HealthCheck["fix"])]
    const { unmount } = render(<HealthBand />)
    await lines()
    expect(screen.getByRole("button", { name: "Use OpenRouter" })).toBeTruthy()
    fireEvent.click(screen.getByTestId("health-toggle"))
    unmount()
    render(<HealthBand />)
    await screen.findByTestId("health-band")
    expect(rows()).toHaveLength(0)
  })

  test("what stops tickets is an error of the list, never a warning", () => {
    expect(stopping(check("machine.runner", "x", "error"))).toBe(true)
    expect(stopping(check("machine.runner", "x", "warn"))).toBe(false)
    expect(stopping(check("github.repository", "x", "error"))).toBe(false)
  })
})
