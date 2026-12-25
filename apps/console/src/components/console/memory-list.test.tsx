import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, test, vi } from "vitest"

import { renderRouted } from "@/test/routed"

import { GlobalMemories, MemoryList } from "./memory-list"

/* The memory list drawn twice: free on Context → Memory, fixed on a project's
 * Context tab. Fixed, it asks the server for that scope only and every memory
 * it adds is the project's; free, it keeps its scope filter and its selector. */

const world = vi.hoisted(() => ({
  asked: [] as Record<string, unknown>[],
  added: [] as Record<string, unknown>[],
}))

const memory = (id: number, scope: string, status = "accepted") => ({
  id,
  text: `fact ${id}`,
  kind: "preference",
  scope,
  scope_name: scope ? "Leadz" : "",
  source: "manual",
  source_ref: "",
  status,
  created: "2026-12-01T10:00:00",
  updated: "2026-12-01T10:00:00",
})

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    memories: (query: Record<string, unknown>) => {
      world.asked.push(query)
      const all = [memory(1, "p1", "proposed"), memory(2, "p1"), memory(3, "")]
      const shown = all.filter((item) => (query.scope === "global" ? !item.scope : true))
      return Promise.resolve({ memories: shown, kinds: [], auto_accept: false, importable: 0, limit: 300, capacity: 3000 })
    },
    addMemory: (values: Record<string, unknown>) => {
      world.added.push(values)
      return Promise.resolve({})
    },
    projects: () => Promise.resolve({ projects: [{ id: "p1", name: "Leadz" }] }),
  },
}))

vi.mock("react-resource-view", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-resource-view")>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="#memory">{children}</a>,
}))

beforeEach(() => {
  world.asked = []
  world.added = []
})

describe("MemoryList", () => {
  test("a fixed scope asks for that project only, hides the scope selectors and adds a memory of the project", async () => {
    renderRouted(<MemoryList scope="p1" />)
    await screen.findByText("fact 2")
    expect(world.asked.every((query) => query.scope === "p1")).toBe(true)
    expect(screen.queryByLabelText("Filter by scope")).toBeNull()
    expect(screen.getByText("Waiting for your word")).toBeTruthy()

    await userEvent.click(screen.getByRole("button", { name: "Add a memory" }))
    expect(screen.queryByLabelText("Scope")).toBeNull()
    await userEvent.type(screen.getByLabelText("The fact"), "a new one")
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(world.added).toEqual([{ text: "a new one", kind: "preference", scope: "p1" }]))
  })

  test("a free scope keeps its filter and asks for every scope", async () => {
    renderRouted(<MemoryList />)
    await screen.findByText("fact 2")
    expect(world.asked[0]?.scope).toBe("")
    expect(screen.getByLabelText("Filter by scope")).toBeTruthy()

    await userEvent.click(screen.getByRole("button", { name: "Add a memory" }))
    expect(screen.getByLabelText("Scope")).toBeTruthy()
  })
})

describe("GlobalMemories", () => {
  test("shows the global memories folded and read-only", async () => {
    render(<GlobalMemories projectName="Leadz" />)
    await screen.findByText("fact 3")
    expect(document.querySelector("details")?.open).toBe(false)
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
  })
})
