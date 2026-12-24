import { expect, test, type Page } from "@playwright/test"

/* A card in progress before its first step says « Starting… » after its mark,
 * in two lines held for it, inside the card; its model, however long, is the
 * title's tooltip, no longer a chip. « Ponos is working… » is said to a screen
 * reader, and drawn nowhere. */

const STARTING = "000000000000000000000000000057a1"
const WAITING_CI = "0000000000000000000000000000c1a1"

async function open(page: Page) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
}

async function check(page: Page) {
  const card = page.locator(`[data-ticket-card="${STARTING}"]`)
  await expect(card).toBeVisible()
  const working = card.locator('[data-slot="card-working"]')
  const doing = working.locator('[data-slot="card-doing"]')
  await expect(doing).toHaveText("Starting…")
  const dots = working.locator('[data-slot="card-dots"]')
  await expect(dots).toHaveAttribute("aria-hidden", "true")
  const [mark, x, box] = await Promise.all([dots.boundingBox(), doing.boundingBox(), card.boundingBox()])
  // The mark beside the first line, the step right after it, two lines held, inside the card.
  expect(mark && x && Math.abs(mark.y - x.y) < 2 && x.x - (mark.x + mark.width) < 8).toBe(true)
  expect(mark && mark.width >= 12 && mark.width <= 14).toBe(true)
  expect(x?.height).toBe(32)
  expect(x && box && x.x + x.width <= box.x + box.width).toBe(true)

  await expect(card.locator('[data-slot="card-title"] a')).toHaveAttribute("title", /qwen-2\.5-coder-32b-instruct/)
  await expect(card.locator('[data-slot="ticket-model"]')).toHaveCount(0)
}

test("a card without a step says « Starting… » beside its mark", async ({ page }) => {
  await open(page)
  await check(page)
})

test("the same on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await open(page)
  // A phone's board draws one column at a time, and opens on Blocked: the card is in progress.
  await page.locator('[data-board-tab="running"]').click()
  await check(page)
})

/* « Ponos is working… », for a ticket a session has taken: on its card, and in
 * its window opened again after a reload — the window of an unblocked ticket
 * closes, and what it said while it was open is gone. */

/* The CSS animations under a card, by name. Scrolled to first: off screen, a
 * card is not rendered (`content-visibility`), and nothing in it would move. */
async function moving(page: Page, ticket: string) {
  const card = page.locator(`[data-ticket-card="${ticket}"]`)
  await card.scrollIntoViewIfNeeded()
  return card.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((one): one is CSSAnimation => one instanceof CSSAnimation)
      .map((one) => one.animationName)
  )
}

test("a running card says Ponos is at work, and only its three dots move", async ({ page }) => {
  await open(page)
  const card = page.locator(`[data-ticket-card="${STARTING}"]`)
  const working = card.locator('[data-slot="card-working"]')
  await expect(working).toContainText("Ponos is working…")
  await expect(working.getByText("Ponos is working…")).toHaveClass(/sr-only/)
  await expect(card.locator("ponos-robot")).toHaveCount(0)
  // Polled: a card scrolled to is rendered at the next frame, not at once.
  await expect.poll(() => moving(page, STARTING)).toEqual(["working", "working", "working"])
})

test("nothing moves for somebody who asked for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page)
  expect(await moving(page, STARTING)).toEqual([])
  await expect(page.locator(`[data-ticket-card="${STARTING}"] [data-slot="card-dots"]`)).toBeVisible()
  expect(await moving(page, STARTING)).toEqual([])
})

test("its window says it too, reloaded", async ({ page }) => {
  await open(page)
  await page.goto(`/?view=console/tickets/read/${STARTING}&tab=unblock`)
  const talking = page.locator('[data-talk="working"]')
  await expect(talking).toContainText("Ponos is working…")
  await page.reload()
  await expect(talking).toContainText("Ponos is working…")
})

/* A card in progress between two sessions says which phase it is in, and for
 * how long — not « starting… » for as long as its CI runs. */

test("a card waiting for its CI says so and since when, its mark still", async ({ page }) => {
  await open(page)
  const live = page.locator(`[data-ticket-card="${WAITING_CI}"] [data-slot="card-live"]`)
  await expect(live.locator('[data-slot="card-phase"]')).toHaveText("Waiting for the CI of PR #417")
  // Apart from the text that is cut, and whole.
  const lasted = live.locator('[data-slot="card-lasted"]')
  await expect(lasted).toHaveText(/^for /)
  expect(await lasted.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expect(live).not.toContainText("Starting…")
  await expect(live.locator('[data-slot="card-dots"]')).toHaveAttribute("data-still", "true")
  await live.scrollIntoViewIfNeeded()
  await expect(live.locator('[data-slot="card-dots"]')).toBeVisible()
  expect(await moving(page, WAITING_CI)).toEqual([])
})
