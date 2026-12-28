import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { ActionList } from "react-data-form"
import { ViewResourceContextProvider } from "react-resource-view"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { WorkflowRun, WorkflowStep } from "@/lib/types"
import { workflowRuns } from "@/resources/workflows"
import { renderRouted } from "@/test/routed"

/* The page of an execution over the graph react-resource-view draws, for real: what makes a node that waits for
 * somebody other than one at work is written over the package's own classes (`UNDER_WAY`), and a version of the
 * package that has others fails here first. */

const asked = vi.hoisted(() => ({ workflowRun: vi.fn(), workflowStepTexts: vi.fn(), resumeWorkflowRun: vi.fn() }))
vi.mock("@/lib/api", async (original) => {
  const held = await original<{ api: object }>()
  return { ...held, api: { ...held.api, ...asked } }
})
const console_ = vi.hoisted(() => ({ connection: "live", sessions: [] as object[] }))
vi.mock("@/hooks/use-console", async (original) => ({
  ...(await original<object>()),
  useStatus: () => ({ connection: console_.connection }),
  useSteps: () => ({ sessions: console_.sessions }),
}))

const TICKET = "0000000000000000000000000000abcd"
const step = (node: string, title: string, more: Partial<WorkflowStep> = {}): WorkflowStep => ({
  node,
  title,
  type: "prompt",
  kind: "",
  status: "pending",
  ticket: "",
  public_id: "",
  ticket_status: "",
  waits: "",
  seconds: null,
  cost: 0,
  chosen: "",
  reason: "",
  kept: false,
  ...more,
})
const draft = step("a", "Draft it", { status: "done", ticket: "1".repeat(32), public_id: "T-1", ticket_status: "done", seconds: 90, cost: 0.4 })
const choice = step("b", "Is it news?", { type: "if", status: "done", chosen: "yes", reason: "It announces a release.", seconds: 2, cost: 0.001 })
const letter = step("c", "Send the letter", { kind: "external" })
const memo = step("d", "Write the memo", { status: "skipped" })

const execution = (steps: WorkflowStep[], more: Partial<WorkflowRun> = {}): WorkflowRun => ({
  id: "r",
  workflow: "w",
  name: "The letter",
  project: "p",
  project_name: "Journal",
  status: "running",
  note: "",
  detail: "",
  created: "2026-12-01T10:00:00.000Z",
  ended: "",
  seconds: 100,
  cost: 0.4,
  nodes: steps.map(({ node, title, type, status }, index) => ({
    id: node,
    type,
    title,
    text: `Text of ${title}`,
    position: { x: 0, y: index * 200 },
    status: status === "stopped" ? undefined : status,
  })),
  edges: [
    { id: "1", source: "a", target: "b", output: "next" },
    { id: "2", source: "b", target: "c", output: "yes" },
    { id: "3", source: "b", target: "d", output: "no" },
  ],
  steps,
  ...more,
})

const show = (run: WorkflowRun) => {
  asked.workflowRun.mockResolvedValue(run)
  renderRouted(<ViewResourceContextProvider resource={workflowRuns} resourceAction={ActionList.read} id="r" />)
}
const node = (id: string) =>
  waitFor(() => document.querySelector<HTMLElement>(`[data-node-id="${id}"]`) ?? Promise.reject(new Error(`no node ${id}`)))
const panel = async () => within(await waitFor(() => document.querySelector<HTMLElement>("[data-workflow-window]") ?? Promise.reject(new Error("no window"))))
const slot = (name: string) => document.querySelector<HTMLElement>(`[data-slot="${name}"]`)
const open = async (id: string) => fireEvent.click((await node(id)).querySelector<HTMLElement>("[data-node-card]") as HTMLElement)

beforeEach(() => {
  for (const one of Object.values(asked)) one.mockReset()
  asked.workflowStepTexts.mockResolvedValue({ brief: "Send it to everyone.", context: [{ name: "Draft it", text: "The draft." }], result: "" })
  console_.connection = "live"
  console_.sessions = []
})

describe("the page of an execution", () => {
  it("draws the node at work with the package's own classes, and says what each took", async () => {
    console_.sessions = [{ source: TICKET.slice(-8), steps: [{ tool: "Edit", detail: "letter.md" }] }]
    show(execution([draft, choice, { ...letter, status: "running", ticket: TICKET, ticket_status: "progress", seconds: 30, cost: 0.1 }, memo]))
    const working = await node("c")
    // The four things `UNDER_WAY` corrects: the node, its halo and its word, and the output that leads to it.
    expect(working.matches(".border-info") || working.querySelector(".border-info")).toBeTruthy()
    expect(working.querySelector(".animate-pulse")).not.toBeNull()
    expect(working.querySelector("[data-status=running]")).not.toBeNull()
    expect((await node("b")).querySelector(".border-info.text-info")).not.toBeNull()
    expect(working.querySelector('[data-slot="workflow-step-activity"]')).not.toBeNull()

    expect((await node("a")).textContent).toContain("1 min 30")
    expect((await node("a")).textContent).toContain("$0.40")
    expect((await node("b")).textContent).toContain("→ Yes")
    expect((await node("d")).querySelector("[data-status=skipped]")).not.toBeNull()
    expect(slot("workflow-run-progress")?.textContent).toBe("2 of 3 steps")
    expect(slot("workflow-run-waits")).toBeNull()
  })

  it("counts none done as none, not as a word left in the sentence", async () => {
    show(execution([{ ...draft, status: "running", waits: "turn" }, step("b", "Is it news?", { type: "if" })]))
    await node("a")
    expect(slot("workflow-run-progress")?.textContent).toBe("0 of 2 steps")
  })

  it.each([
    ["answer", "Waits for your answer", "Answer", "&tab=discussion"],
    ["unblock", "Blocked, waits for you", "Unblock", "&tab=discussion"],
    ["review", "Waits for your review", "Review and decide", "&tab=decide"],
    ["paused", "Set aside", "Open the ticket", ""],
  ] as const)("says that a step waits for somebody (%s), and leads to where it is done", async (waits, said, action, tab) => {
    show(execution([draft, choice, { ...letter, status: "running", ticket: TICKET, public_id: "T-3", ticket_status: "blocked", waits, seconds: 30 }, memo]))
    expect((await node("c")).textContent).toContain(said)
    expect(within(slot("workflow-run-bar") as HTMLElement).getByRole("status").textContent).toBe("Waiting for you")
    fireEvent.click(within(slot("workflow-run-waits") as HTMLElement).getByRole("button", { name: "Open the step" }))
    const way = await (await panel()).findByRole("link", { name: action })
    expect(way.getAttribute("href")).toContain(`${TICKET}${tab}`)
  })

  it("opens a step on what it was sent, handed and gave, and a condition on why it chose", async () => {
    asked.workflowStepTexts.mockImplementation((_run: string, id: string) =>
      Promise.resolve({ brief: `Asked of ${id}`, context: id === "a" ? [] : [{ name: "Draft it", text: "The draft." }], result: id === "a" ? "The draft." : "" })
    )
    show(execution([draft, choice, { ...letter, status: "running", ticket: TICKET, ticket_status: "progress" }, memo]))
    await open("a")
    const opened = await panel()
    expect(await opened.findByText("Asked of a")).toBeTruthy()
    expect(within(slot("workflow-step-result") as HTMLElement).getByText("The draft.")).toBeTruthy()
    expect(slot("workflow-step-context")).toBeNull()
    expect(slot("workflow-step-ticket")?.textContent).toBe("T-1")
    // Nothing to resume while the execution goes on.
    expect(slot("workflow-step-resume")).toBeNull()

    fireEvent.click(opened.getByRole("button", { name: "Next node" }))
    expect(await (await panel()).findByText("Asked of b")).toBeTruthy()
    expect(slot("workflow-step-choice")?.textContent).toContain("→ Yes")
    expect(slot("workflow-step-choice")?.textContent).toContain("It announces a release.")
    expect(slot("workflow-step-context")?.textContent).toContain("Draft it")
  })

  it("opens a step in the list with what the page says of it, over the package's own fields", async () => {
    show(execution([draft, choice, letter, memo]))
    await node("a")
    fireEvent.click(screen.getByRole("button", { name: "Steps" }))
    fireEvent.click(await screen.findByRole("button", { name: /Draft it/, expanded: false }))
    await waitFor(() => expect(slot("workflow-step")).not.toBeNull())
    // What `STEP_ALONE` hides, and what it leaves.
    const hidden = [...document.querySelectorAll("[data-step] > .p-3 > * > :not([data-step-body])")]
    expect(hidden.flatMap((one) => [...one.querySelectorAll("textarea")])).toHaveLength(1)
    expect(hidden.some((one) => one.contains(slot("workflow-step")))).toBe(false)
    expect(slot("workflow-step")?.closest("[data-step] > .p-3 > * > [data-step-body]")).not.toBeNull()
  })

  it("says what will run again before it takes up a failed execution, and opens the new one", async () => {
    asked.resumeWorkflowRun.mockResolvedValue({ id: "again", name: "The letter" })
    const failed = { ...letter, status: "failed" as const, ticket: TICKET, public_id: "T-3", ticket_status: "cancelled", seconds: 30, replays: ["c", "e"] }
    show(
      execution([{ ...draft, replays: ["a", "b", "c", "d", "e"] }, choice, failed, memo, step("e", "Thank them")], {
        status: "failed",
        note: "ticket-cancelled",
        detail: "T-3",
        ended: "2026-12-01T10:02:00.000Z",
      })
    )
    await open("c")
    expect((await panel()).getByText("The execution stopped here")).toBeTruthy()
    fireEvent.click(await (await panel()).findByRole("button", { name: "Resume at this step" }))
    const dialog = within(await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog", { name: /Resume at/ })))
    expect(dialog.getByText("Resume at “Send the letter”?")).toBeTruthy()
    const [again, next] = dialog.getAllByRole("list")
    expect(again?.textContent).toContain("Send the letter")
    expect(again?.textContent).not.toContain("Thank them")
    expect(next?.textContent).toContain("Thank them")
    expect(slot("workflow-resume-warning")?.textContent).toContain("a message already sent is sent twice")
    expect(slot("workflow-resume-warning")?.textContent).toContain("It acts outside: Send the letter.")
    expect(asked.resumeWorkflowRun).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole("button", { name: "Resume" }))
    await waitFor(() => expect(asked.resumeWorkflowRun).toHaveBeenCalledWith("r", "c"))
  })

  it("links the two executions to each other, and marks what was kept", async () => {
    const tied = { id: "old", status: "failed", created: "2026-11-30T10:00:00.000Z", ended: "", node: "c", title: "Send the letter" } as const
    show(execution([{ ...draft, kept: true }, choice, letter, memo], { resumed_from: tied, resumed_by: [{ ...tied, id: "new", status: "done" }] }))
    expect((await node("a")).textContent).toContain("Kept")
    expect(slot("workflow-run-from")?.querySelector("a")?.getAttribute("href")).toContain("old")
    expect(slot("workflow-run-by")?.querySelector("a")?.getAttribute("href")).toContain("new")
    expect(slot("workflow-run-by")?.textContent).toMatch(/^Resumed on 30 Nov 2026, .+ at “Send the letter” · Finished$/)
  })

  it("reads itself again when the stream names it, and only then", async () => {
    const going = { ...letter, status: "running" as const, ticket: TICKET, ticket_status: "progress" }
    show(execution([draft, choice, going, memo]))
    await node("c")
    const before = asked.workflowRun.mock.calls.length
    const say = (...runs: string[]) => act(async () => void window.dispatchEvent(new CustomEvent("ponos:workflows", { detail: runs })))
    await say("another")
    expect(asked.workflowRun).toHaveBeenCalledTimes(before)
    asked.workflowRun.mockResolvedValue(execution([draft, choice, { ...going, status: "done" }, memo], { status: "done" }))
    await say("another", "r")
    await waitFor(() => expect(slot("workflow-run")?.dataset.status).toBe("done"))
    expect(asked.workflowRun).toHaveBeenCalledTimes(before + 1)
  })
})
