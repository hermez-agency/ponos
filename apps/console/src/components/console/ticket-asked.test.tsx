import { render } from "@testing-library/react"
import { describe, expect, test } from "vitest"

import type { Decision } from "@/lib/types"

import { Asked } from "./ticket-talk"

/* A page that stopped a session in a browser profile: the question says which
 * profile, and links to the page, for the person who gets past it. */

const blocked = (extra: Partial<Decision>) =>
  ({
    id: "abc",
    column: "blocked",
    solutions: [],
    category: "browser",
    reason: "LinkedIn asks for a CAPTCHA",
    question: { ask: "Get past it, then answer done.", mode: "free", options: [] },
    reported: true,
    ...extra,
  }) as Decision

const where = (decision: Decision) =>
  render(<Asked decision={decision} when="" />).container.querySelector('[data-slot="talk-browser"]')

describe("a browser block", () => {
  test("says its profile and links to the page that stopped it", () => {
    const said = where(blocked({ profile: "hermez", url: "https://www.linkedin.com/checkpoint/x" }))
    expect(said?.textContent).toContain("In the hermez browser profile")
    expect(said?.querySelector("a")?.getAttribute("href")).toBe("https://www.linkedin.com/checkpoint/x")
  })

  test("says nothing of a browser on any other stop", () => {
    expect(where(blocked({ category: "access", profile: "", url: "" }))).toBeNull()
  })
})
