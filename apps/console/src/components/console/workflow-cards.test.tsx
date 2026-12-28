import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ActionList } from "react-data-form"
import { ViewResourceContextProvider } from "react-resource-view"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Workflow, WorkflowRunSummary } from "@/lib/types"
import { workflows } from "@/resources/workflows"
import { renderRouted } from "@/test/routed"

/* The list of the workflows, drawn by the package's own list: what a card says, what its menu does, and what is
 * there when there is no card. */

const asked = vi.hoisted(() => ({
  workflows: vi.fn(),
  duplicateWorkflow: vi.fn(),
  deleteWorkflow: vi.fn(),
  projects: vi.fn(),
}))
vi.mock("@/lib/api", async (original) => {
  const held = await original<{ api: object }>()
  return { ...held, api: { ...held.api, ...asked } }
})
vi.mock("@/hooks/use-console", async (original) => ({ ...(await original<object>()), useStatus: () => ({ connection: "live" }) }))

const run = (id: string, status: WorkflowRunSummary["status"], created: string): WorkflowRunSummary => ({ id, status, created, ended: "", detail: "" }) as WorkflowRunSummary

const letter = {
  id: "w1",
  name: "The letter",
  project: "p1",
  project_name: "Journal",
  icon: "rocket",
  color: "blue",
  description: "From the draft to the last word.",
  nodes: [
    { id: "a", type: "prompt", title: "Draft it", text: "Draft it.", icon: "🦊" },
    { id: "b", type: "if", text: "Is it long?" },
    { id: "c", type: "prompt", title: "Cut it", text: "Cut it." },
  ],
  edges: [
    { id: "1", source: "a", target: "b", output: "next" },
    { id: "2", source: "b", target: "c", output: "yes" },
  ],
  runs: [run("r3", "running", "2026-12-03T10:00:00Z"), run("r2", "failed", "2026-12-02T10:00:00Z"), run("r1", "done", "2026-12-01T10:00:00Z")],
  last_run: null,
  schedules: [
    { id: "s1", name: "Every Monday", active: true },
    { id: "s2", name: "In summer", active: false },
  ],
} as unknown as Workflow
/** One from before the icons and the descriptions, never launched. */
const old = {
  id: "w2",
  name: "Release notes",
  project: "p2",
  project_name: "Website",
  nodes: [{ id: "a", type: "prompt", title: "Write them", text: "Write them." }],
  edges: [],
  runs: [],
  last_run: null,
  schedules: [],
} as unknown as Workflow

const list = (...every: Workflow[]) => {
  asked.workflows.mockResolvedValue({ workflows: every })
  renderRouted(<ViewResourceContextProvider resource={workflows} resourceAction={ActionList.list} />)
}
const card = async (name: string) => {
  const found = (await screen.findByRole("link", { name })).closest<HTMLElement>('[data-slot="workflows-item"]')
  if (!found) throw new Error(`no card ${name}`)
  return found
}
const openMenu = async (name: string) => userEvent.click(await screen.findByRole("button", { name: `More actions on “${name}”` }))

beforeEach(() => {
  for (const one of Object.values(asked)) one.mockReset()
  asked.projects.mockResolvedValue({ projects: [] })
})

describe("a workflow's card", () => {
  it("wears its icon, says its line, draws its graph, and shows its last executions and what launches it", async () => {
    list(letter)
    const drawn = await card("The letter")
    expect(drawn.querySelector('[data-slot="workflow-badge"] .lucide-rocket')).not.toBeNull()
    expect(drawn.textContent).toContain("From the draft to the last word.")
    expect(drawn.textContent).toContain("Journal · 3 nodes")
    const preview = drawn.querySelector('[data-slot="workflow-preview"]')
    expect(preview?.querySelectorAll("[data-preview-node]")).toHaveLength(3)
    expect(preview?.querySelector('[data-preview-node="a"]')?.textContent).toBe("🦊")
    // The oldest first, as a line of time is read, and said the other way round.
    const runs = [...drawn.querySelectorAll('[data-slot="workflow-last-runs"] [data-status]')].map((one) => one.getAttribute("data-status"))
    expect(runs).toEqual(["done", "failed", "running"])
    expect(within(drawn).getByRole("img", { name: "Last executions, the latest first: In progress, Stopped on a failure, Finished" })).toBeTruthy()
    const schedules = within(within(drawn).getByRole("list", { name: "Schedules that launch it" })).getAllByRole("listitem")
    expect(schedules.map((one) => one.textContent)).toEqual(["Every Monday", "In summer(paused)"])
    expect(within(drawn).getByRole("button", { name: "Launch" })).toBeTruthy()
  })

  it("draws one from before the icons and the descriptions, never launched", async () => {
    list(old)
    const drawn = await card("Release notes")
    expect(drawn.querySelector('[data-slot="workflow-badge"] svg')).not.toBeNull()
    expect(drawn.textContent).toContain("Website · 1 node")
    expect(drawn.textContent).toContain("Never launched")
    expect(drawn.textContent).not.toContain("undefined")
    expect(drawn.querySelector('[data-slot="workflow-schedules"]')).toBeNull()
  })

  it("is duplicated from its menu, under a name that says so", async () => {
    asked.duplicateWorkflow.mockResolvedValue({ ...letter, id: "w9" })
    list(letter)
    await openMenu("The letter")
    await userEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }))
    expect(asked.duplicateWorkflow).toHaveBeenCalledWith("w1", "The letter (copy)")
  })

  it("is deleted once it is confirmed, and leaves the list", async () => {
    asked.deleteWorkflow.mockResolvedValue(letter)
    list(letter, old)
    await openMenu("The letter")
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }))
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “The letter”?" })
    expect(dialog.textContent).toContain("the tickets they made stay")
    expect(asked.deleteWorkflow).not.toHaveBeenCalled()
    asked.workflows.mockResolvedValue({ workflows: [old] })
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete the workflow" }))
    await waitFor(() => expect(screen.queryByRole("link", { name: "The letter" })).toBeNull())
    expect(asked.deleteWorkflow).toHaveBeenCalledWith("w1")
    expect(await card("Release notes")).toBeTruthy()
  })
})

describe("the list of the workflows", () => {
  it("keeps those that say what is searched, and says when none does", async () => {
    list(letter, old)
    await card("The letter")
    const search = screen.getByPlaceholderText("Search a workflow")
    fireEvent.change(search, { target: { value: "draft journal" } })
    await waitFor(() => expect(screen.queryByRole("link", { name: "Release notes" })).toBeNull())
    expect(await card("The letter")).toBeTruthy()
    fireEvent.change(search, { target: { value: "nothing says this" } })
    expect(await screen.findByText("No workflow matches")).toBeTruthy()
    expect(document.querySelector('[data-slot="workflow-starts"]')).toBeNull()
    await userEvent.click(screen.getAllByRole("button", { name: "Clear the search" }).at(-1) as HTMLElement)
    expect(await card("Release notes")).toBeTruthy()
  })

  it("puts the models forward while it is empty", async () => {
    list()
    expect(await screen.findByText("No workflow yet")).toBeTruthy()
    const starts = await waitFor(() => {
      const every = [...document.querySelectorAll("[data-start]")].map((one) => one.getAttribute("data-start"))
      expect(every).not.toEqual([])
      return every
    })
    expect(starts).toEqual(["blank", "review", "diagnose", "sort", "build"])
  })
})
