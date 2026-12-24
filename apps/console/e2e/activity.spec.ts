import { expect, test, type Page } from "@playwright/test"

/* The journal of activities: what happened in Ponos, newest first, by day.
 *
 * The events are read from what `e2e/console.py` wrote — its tickets, its runs
 * and its history — so the page is tested on the data the server really keeps,
 * not on a list made for it.
 */

const LIST = "/?view=console/journal/list"

async function open(page: Page, path = LIST) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(path)
}

/** The events of the feed: each one is a link, its sentence the title of it. */
const event = (page: Page, sentence: RegExp | string) =>
  page.locator("main").getByRole("link", { name: sentence })


test.use({ viewport: { width: 1440, height: 900 } })

test("the journal is reached from the board, events gathered by day with the ticket's id", async ({ page }) => {
  await open(page, "/")
  await page.getByRole("link", { name: "Journal" }).first().click()
  await expect(page).toHaveURL(/view=console\/journal\/list/)
  // A day's heading, and events with a ticket's public id on them.
  await expect(page.getByText("Today", { exact: true })).toBeVisible()
  const first = event(page, /Ticket created/).first()
  await expect(first.locator("xpath=ancestor::li[1]")).toContainText(/[A-Z]{1,6}-\d+ · /)
})

test("an event opens its ticket", async ({ page }) => {
  await open(page)
  await event(page, /Ticket created/).first().click()
  await expect(page).toHaveURL(/view=console\/tickets\/read\//)
})

test("the type filter keeps one kind of event, and the address says which", async ({ page }) => {
  await open(page)
  await expect(event(page, /Ticket created/).first()).toBeVisible()
  await page.locator('[data-slot="activity-type-filter"]').click()
  await page.getByRole("option", { name: "Session started" }).click()
  await expect(page).toHaveURL(/session\.started/)
  await expect(event(page, /Session started/).first()).toBeVisible()
  await expect(event(page, /Ticket created/)).toHaveCount(0)
  const read = await (await page.request.get("/api/activity?type=session.started")).json()
  expect(read.events.length).toBeGreaterThan(0)
  expect(new Set(read.events.map((event: { type: string }) => event.type))).toEqual(new Set(["session.started"]))
})

test("the API pages the journal, newest first, with a total", async ({ page }) => {
  await open(page)
  const first = await (await page.request.get("/api/activity?per_page=2")).json()
  const second = await (await page.request.get("/api/activity?per_page=2&page=2")).json()
  expect(first.events).toHaveLength(2)
  expect(second.events.map((event: { id: string }) => event.id)).not.toContain(first.events[0].id)
  expect(first.total).toBeGreaterThan(2)
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test("the journal fits the screen", async ({ page }) => {
    await open(page)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(390)
    await expect(event(page, /Ticket created|Session/).first()).toBeVisible()
  })
})
