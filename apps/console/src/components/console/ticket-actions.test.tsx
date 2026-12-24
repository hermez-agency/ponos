import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, test, vi } from "vitest"

import type { Solution, Ticket } from "@/lib/types"

import { TicketMoreActions } from "./ticket-actions"

/* What the discussion's "…" held, in the rail: running a blocked ticket again
 * as it is under its status, then — apart, at the foot — its session and giving
 * it up, which still asks first. */

const world = vi.hoisted(() => ({
  acting: true,
  decision: null as { solutions: Partial<Solution>[] } | null,
  decided: [] as unknown[],
  moved: [] as [string, string][],
  navigated: 0,
}))

vi.mock("@/lib/role", () => ({ canAct: () => world.acting }))
vi.mock("@/hooks/use-console", () => ({
  useConsole: () => ({
    move: (ticket: { id: string }, column: string) => {
      world.moved.push([ticket.id, column])
    },
  }),
}))
vi.mock("@/lib/api", () => ({
  api: {
    decide: async (_id: string, body: unknown) => {
      world.decided.push(body)
    },
  },
}))
vi.mock("@/lib/board-store", () => ({
  currentBoard: () => ({ tickets: [] }),
  patchTicket: () => {},
  titleOf: (ticket: { title: string }) => ticket.title,
  useBoard: () => ({ columns: [{ key: "ready", name: "Ready" }] }),
}))
vi.mock("@/lib/optimistic", () => ({
  optimistic: async (step: { apply: () => void; request: () => Promise<unknown> }) => {
    step.apply()
    await step.request()
  },
}))
vi.mock("react-resource-view", async (original) => ({
  ...(await original<typeof import("react-resource-view")>()),
  useNavigate: () => () => {
    world.navigated += 1
  },
}))
vi.mock("@/resources/tickets", () => ({ boardHref: () => "/board" }))
vi.mock("./ticket-talk", () => ({
  useDecision: (_ticket: unknown, blocked: boolean) => (blocked ? world.decision : null),
}))

const ticket = (column: string) => ({ id: "abc", title: "A ticket", column }) as unknown as Ticket
const offer = (key: string, column: string, text = "") => ({ key, column, number: 1, text }) as Partial<Solution>

beforeEach(() => {
  world.acting = true
  world.decision = { solutions: [offer("retry", "ready"), offer("abandon", "cancelled", "Abandon — move to cancelled")] }
  world.decided = []
  world.moved = []
  world.navigated = 0
})

describe("a blocked ticket", () => {
  test("is run again as it is from a visible button, and goes back to the board", async () => {
    render(<TicketMoreActions ticket={ticket("blocked")} onSession={() => {}} />)
    await userEvent.click(screen.getByRole("button", { name: "Run it again as it is" }))
    expect(world.decided).toMatchObject([{ key: "retry" }])
    expect(world.navigated).toBe(1)
  })

  test("falls back on the move to ready when nothing offers it", async () => {
    world.decision = { solutions: [] }
    render(<TicketMoreActions ticket={ticket("blocked")} onSession={() => {}} />)
    await userEvent.click(screen.getByRole("button", { name: "Run it again as it is" }))
    expect(world.moved).toEqual([["abc", "ready"]])
  })

  test("abandons only once it is confirmed", async () => {
    const user = userEvent.setup()
    render(<TicketMoreActions ticket={ticket("blocked")} onSession={() => {}} />)
    await user.click(screen.getByRole("button", { name: "Abandon the ticket" }))
    expect(world.decided).toEqual([])
    const dialog = await screen.findByRole("alertdialog")
    expect(dialog.textContent).toContain("Abandon this ticket?")
    await user.click(screen.getByRole("button", { name: "Abandon" }))
    expect(world.decided).toMatchObject([{ key: "abandon" }])
  })

  test("keeps the session at the foot of the rail, with giving up, after the run again", () => {
    const { container } = render(<TicketMoreActions ticket={ticket("blocked")} onSession={() => {}} />)
    const end = container.querySelector<HTMLElement>('[data-slot="ticket-actions-end"]')
    expect(end?.style.order).toBe("1")
    expect(Array.from(end?.querySelectorAll("button") ?? []).map((one) => one.textContent)).toEqual([
      "See the session",
      "Abandon the ticket",
    ])
  })
})

describe("a reader, or a ticket that is not blocked", () => {
  test("is offered the session and nothing that changes the ticket", async () => {
    const opened = vi.fn()
    world.acting = false
    render(<TicketMoreActions ticket={ticket("blocked")} onSession={opened} />)
    expect(screen.queryByRole("button", { name: "Run it again as it is" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Abandon the ticket" })).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "See the session" }))
    expect(opened).toHaveBeenCalledTimes(1)
  })

  test.each(["draft", "ready", "waiting", "running", "review", "done"])("%s offers only its session", (column) => {
    render(<TicketMoreActions ticket={ticket(column)} onSession={() => {}} />)
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["See the session"])
  })
})
