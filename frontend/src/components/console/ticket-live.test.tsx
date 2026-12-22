import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"

import type { Run, Ticket } from "@/lib/types"

import { TicketLive } from "./ticket-live"

/* What the journal says of the model a run ran on: in the list of the runs when
 * there are several, in the line above the steps when there is only one — a
 * ticket that ran once has no list, and would say its version nowhere here. */

const world = vi.hoisted(() => ({ runs: [] as unknown[] }))

vi.mock("@/hooks/use-console", () => ({ useSteps: () => ({ sessions: [], ticketSteps: [] }) }))
vi.mock("@/lib/api", () => ({
  api: {
    runs: () => Promise.resolve({ runs: world.runs }),
    runSteps: () => Promise.resolve({ steps: [], count: 0, more: false }),
  },
  why: String,
}))

const run = (id: number, model_label: string) =>
  ({
    id,
    started_at: "2026-12-21T10:00:00Z",
    ended_at: "2026-12-21T10:10:00Z",
    status: "done",
    reported: "claude-opus-5-6",
    model_label,
  }) as Run
const drawn = async (...runs: Run[]) => {
  world.runs = runs
  render(<TicketLive ticket={{ id: "a5c", short: "a5c", column: "review" } as Ticket} />)
  await screen.findByText("This run wrote no step.")
}
const said = () => document.querySelector<HTMLElement>('[data-slot="run-model"]')

beforeEach(() => {
  world.runs = []
})

describe("the model of a run", () => {
  test("is said above the steps of the only one, its full identifier a hover away", async () => {
    await drawn(run(1, "Opus 5.6"))
    expect(said()?.textContent).toBe("Opus 5.6")
    expect(said()?.title).toBe("claude-opus-5-6")
  })

  test("is left out when nobody recorded it", async () => {
    await drawn(run(1, ""))
    expect(said()).toBeNull()
  })

  test("is in the list when there are several", async () => {
    await drawn(run(2, "Opus 5.6"), run(1, "Opus 5.5"))
    expect(said()).toBeNull()
    expect(screen.getByRole("combobox", { name: "Run" }).textContent).toContain("Opus 5.6")
  })
})
