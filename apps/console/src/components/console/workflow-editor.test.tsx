import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { ActionList } from "react-data-form"
import { ViewResourceContextProvider } from "react-resource-view"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { WorkflowNode } from "@/lib/types"
import { workflows } from "@/resources/workflows"
import { renderRouted } from "@/test/routed"

/* The editor over the graph react-resource-view draws, for real: what the bar says is read off its page
 * (`lib/workflow-package.ts`), and a version of the package that moves a piece of it fails here first. */

const saved = vi.hoisted(() => ({ saveWorkflow: vi.fn(), workflow: vi.fn(), projects: vi.fn() }))
vi.mock("@/lib/api", async (original) => {
  const held = await original<{ api: object }>()
  return { ...held, api: { ...held.api, ...saved } }
})

const nodes: WorkflowNode[] = [
  { id: "a", type: "prompt", title: "Draft it", text: "Draft it.", position: { x: 0, y: 0 } },
  { id: "b", type: "if", text: "Is it long?", position: { x: 0, y: 240 } },
  { id: "c", type: "prompt", title: "Cut it", text: "", position: { x: 0, y: 480 }, icon: "rocket", color: "blue", model: "opus" },
]
const edges = [
  { id: "1", source: "a", target: "b", output: "next" },
  { id: "2", source: "b", target: "c", output: "yes" },
]
const item = { id: "w", name: "Notes", project: "", project_name: "", nodes, edges, runs: [], last_run: null }

const draw = (more: object = {}, action = ActionList.update) => {
  const data = { ...item, ...more, "@id": "/api/workflows/w", "@type": "workflows" }
  saved.workflow.mockResolvedValue(data)
  renderRouted(<ViewResourceContextProvider resource={workflows} resourceAction={action} id="w" />)
}
const card = async (name: RegExp) => {
  const found = (await screen.findAllByRole("button", { name })).find((one) => one.hasAttribute("data-node-card"))
  if (!found) throw new Error(`no card ${name}`)
  return found
}
const bar = () => within(document.querySelector<HTMLElement>('[data-slot="workflow-bar"]') as HTMLElement)
const panel = async () => within(await waitFor(() => document.querySelector<HTMLElement>("[data-workflow-window]") ?? Promise.reject(new Error("no window"))))

beforeEach(() => {
  for (const one of Object.values(saved)) one.mockReset()
  saved.projects.mockResolvedValue({ projects: [] })
})

describe("the editor of a workflow", () => {
  it("says what refuses the launch, what is worth a look, and opens the node of either", async () => {
    draw()
    await card(/Cut it/)
    fireEvent.click(await screen.findByRole("button", { name: "1 problem" }))
    expect(bar().getByRole("button", { name: "Launch" }).getAttribute("title")).toBe("Fix what keeps it from being launched first.")
    // An `if` whose « No » leads nowhere is launched all the same: the package's own words, and only a look.
    expect(await screen.findByText("Worth a look")).toBeTruthy()
    expect(screen.getByText("Output “No” leads nowhere")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /3\. Cut it/ }))
    const opened = await panel()
    expect((await opened.findByRole<HTMLInputElement>("textbox", { name: "Title" })).value).toBe("Cut it")
  })

  it("says that the draft is not saved, and saves what the node was given", async () => {
    draw()
    saved.saveWorkflow.mockImplementation((_id: string, patch: object) => Promise.resolve({ ...item, ...patch }))
    fireEvent.click(await card(/Draft it/))
    expect(await screen.findByText("Everything is saved")).toBeTruthy()
    const opened = await panel()
    fireEvent.click(await opened.findByRole("button", { name: "Green" }))
    expect(await screen.findByText("Not saved")).toBeTruthy()
    fireEvent.click(await opened.findByRole("button", { name: "Save" }))
    await waitFor(() => expect(saved.saveWorkflow).toHaveBeenCalled())
    const [id, sent] = saved.saveWorkflow.mock.calls[0] as [string, { nodes: WorkflowNode[] }]
    expect(id).toBe("w")
    expect(sent.nodes[0]).toMatchObject({ id: "a", color: "green" })
    expect(sent.nodes[2], "the others as they were").toMatchObject({ icon: "rocket", color: "blue", model: "opus" })
  })

  // The bin is an icon like another: the one a node wears is not the package's button.
  it.each(["rocket", "trash-2"])("duplicates and deletes a node wearing %s from the window's header, with the package's own buttons", async (icon) => {
    draw({ nodes: nodes.map((node) => (node.id === "c" ? { ...node, icon } : node)) })
    fireEvent.click(await card(/Cut it/))
    fireEvent.click((await panel()).getByRole("button", { name: "Duplicate the node" }))
    await waitFor(() => expect(document.querySelectorAll("[data-node-id]")).toHaveLength(4))
    await waitFor(() => expect(document.querySelector("[data-workflow-window]")).not.toBeNull())
    const drawings = () => document.querySelectorAll(`[data-node-card] .lucide-${icon}`).length
    expect(drawings()).toBe(2)
    await (await panel()).findByRole("textbox", { name: "Title" })
    fireEvent.click((await panel()).getByRole("button", { name: "Delete this node" }))
    await waitFor(() => expect(document.querySelectorAll("[data-node-id]")).toHaveLength(3))
    expect(document.querySelector("[data-workflow-window]")).toBeNull()
  })

  it("shows the same window on a workflow that is read, with nothing to change in it", async () => {
    draw({}, ActionList.read)
    fireEvent.click(await card(/Cut it/))
    const opened = await panel()
    expect((await opened.findByRole<HTMLInputElement>("textbox", { name: "Title" })).readOnly).toBe(true)
    expect(opened.getByText("opus")).toBeTruthy()
    for (const name of ["Choose an icon", "Save", "Duplicate the node", "Delete this node"]) {
      expect(opened.queryByRole("button", { name })).toBeNull()
    }
    expect(bar().queryByRole("button", { name: "Save" })).toBeNull()
    expect(bar().getByRole("link", { name: "Edit" })).toBeTruthy()
  })

  it("draws a node by what it does until it is given an icon, and one of a later version all the same", async () => {
    const asked = { text: "Do it.", position: { x: 0, y: 0 } }
    draw({
      nodes: [
        { id: "a", type: "prompt", title: "One", kind: "code", ...asked },
        { id: "b", type: "prompt", title: "Two", icon: "🦊", ...asked },
        { id: "c", type: "prompt", title: "Three", icon: "not-yet-known", ...asked },
      ],
      edges: [],
    })
    expect((await card(/One/)).querySelector(".lucide-code")).not.toBeNull()
    expect((await card(/Two/)).textContent).toContain("🦊")
    expect((await card(/Three/)).querySelector(".lucide-message-square-text")).not.toBeNull()
  })
})
