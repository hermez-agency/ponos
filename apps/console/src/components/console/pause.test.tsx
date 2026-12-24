import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { RunnerPause } from "@/lib/types"

import { PAUSE_FRENCH, PauseBand, PauseButton } from "./pause"

/* Ponos paused as a whole: the button beside the places — one click to stop
 * launching, a confirmation to stop everything now — and the band that says it
 * over every page, with Resume. */

const world = vi.hoisted(() => ({
  pause: null as RunnerPause | null,
  asked: [] as string[],
  reloaded: 0,
  ready: 2,
}))

vi.mock("@/hooks/use-console", () => ({
  useConsole: () => ({
    runner: { pause: world.pause },
    reloadState: () => {
      world.reloaded += 1
      return Promise.resolve()
    },
  }),
}))

vi.mock("@/lib/api", () => ({
  api: {
    pauseRunner: (mode: string, until: string) => {
      world.asked.push(`pause ${mode} ${until}`)
      return Promise.resolve({ pause: null, ready: 0 })
    },
    resumeRunner: () => {
      world.asked.push("resume")
      return Promise.resolve({ pause: null, ready: 0 })
    },
  },
}))

vi.mock("@/lib/board-store", () => ({
  useBoardWith: <T,>(select: (board: unknown) => T) =>
    select({
      tickets: [
        ...Array.from({ length: world.ready }, (_, index) => ({ id: `r${index}`, column: "ready" })),
        { id: "d", column: "done" },
      ],
    }),
}))

const held = (values: Partial<RunnerPause> = {}): RunnerPause => ({
  since: "2026-11-30T14:32:00+01:00",
  by: "Léa",
  until: "",
  mode: "drain",
  stopped: [],
  ...values,
})

beforeEach(() => {
  world.pause = null
  world.asked = []
  world.reloaded = 0
  world.ready = 2
})

afterEach(cleanup)

describe("the Pause button", () => {
  test("stops launching in one click, until somebody resumes", async () => {
    const user = userEvent.setup()
    render(<PauseButton />)
    await user.click(screen.getByRole("button", { name: "Pause Ponos" }))
    const items = await screen.findAllByRole("menuitem", { name: "Until I resume" })
    await user.click(items[0])
    expect(world.asked).toEqual(["pause drain "])
    expect(world.reloaded).toBe(1)
  })

  test("offers an hour and tomorrow morning, in the words the server reads", async () => {
    const user = userEvent.setup()
    render(<PauseButton />)
    await user.click(screen.getByRole("button", { name: "Pause Ponos" }))
    await user.click((await screen.findAllByRole("menuitem", { name: "Until tomorrow 9:00" }))[0])
    expect(world.asked).toEqual(["pause drain tomorrow 9h"])
  })

  test("asks before stopping everything now, and stops nothing on Cancel", async () => {
    const user = userEvent.setup()
    render(<PauseButton />)
    await user.click(screen.getByRole("button", { name: "Pause Ponos" }))
    // The second group of the menu: the same lengths, for « Stop everything now ».
    await user.click((await screen.findAllByRole("menuitem", { name: "For an hour" }))[1])
    const dialog = await screen.findByRole("alertdialog")
    expect(dialog.textContent).toContain("Stop everything now?")
    expect(world.asked).toEqual([])
    await user.click(screen.getByRole("button", { name: /Cancel/ }))
    expect(world.asked).toEqual([])

    await user.click(screen.getByRole("button", { name: "Pause Ponos" }))
    await user.click((await screen.findAllByRole("menuitem", { name: "For an hour" }))[1])
    await user.click(await screen.findByRole("button", { name: /Stop everything/ }))
    expect(world.asked).toEqual(["pause now +1h"])
  })

  test("becomes Resume while Ponos is paused", async () => {
    world.pause = held()
    render(<PauseButton />)
    expect(screen.queryByRole("button", { name: "Pause Ponos" })).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "Resume" }))
    expect(world.asked).toEqual(["resume"])
  })

  test("is not offered to a reader", () => {
    document.documentElement.dataset.role = "reader"
    try {
      render(<PauseButton />)
      expect(screen.queryByRole("button")).toBeNull()
    } finally {
      delete document.documentElement.dataset.role
    }
  })
})

describe("the pause band", () => {
  test("says since when, until somebody resumes, and how many ready tickets wait", () => {
    render(<PauseBand pause={held()} />)
    const band = document.querySelector('[data-slot="pause-band"]')
    expect(band?.textContent).toContain("Ponos is paused since")
    expect(band?.textContent).toContain("until somebody resumes it")
    expect(document.querySelector('[data-slot="pause-band-count"]')?.textContent).toBe("2 ready tickets wait")
    expect(band?.textContent).toContain("paused by Léa")
  })

  test("says its end, and the sessions it stopped, which go back to Ready", () => {
    world.ready = 1
    render(
      <PauseBand
        pause={held({ until: "2026-12-01T09:00:00+01:00", mode: "now", stopped: ["a", "b"], by: "terminal" })}
      />
    )
    const band = document.querySelector('[data-slot="pause-band"]')
    expect(band?.textContent).not.toContain("until somebody resumes it")
    expect(band?.textContent).toContain("2 sessions were paused with it, and go back to Ready at the resume.")
    expect(document.querySelector('[data-slot="pause-band-count"]')?.textContent).toBe("1 ready ticket waits")
    expect(band?.textContent).toContain("paused from a terminal")
  })

  test("resumes Ponos from its button", async () => {
    render(<PauseBand pause={held()} />)
    await userEvent.click(screen.getByRole("button", { name: "Resume" }))
    expect(world.asked).toEqual(["resume"])
  })
})

test("every sentence of the pause has its French", () => {
  for (const [english, french] of Object.entries(PAUSE_FRENCH)) expect(french, english).not.toBe("")
  expect(PAUSE_FRENCH["Stop everything now"]).toBe("Tout arrêter maintenant")
})
