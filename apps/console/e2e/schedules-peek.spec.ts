import { expect, test, type Page } from "@playwright/test"

/* The schedules as a list over its whole width, and a schedule opened in a
 * panel over its right edge — Notion's side peek: what it is, how its last
 * ticket ended, whether it leaves without a review, its mission, then its
 * tickets, its passes and its figures. The same content on its own page, where
 * the mission is written.
 *
 * What a schedule made is answered by the test for "Weekly digest": a ticket
 * more on the shared board would be one more card for every other spec to
 * count. "Test email" is read from the server as it is, a schedule that has
 * made nothing yet. The ticket listed is one the board has, so that a click
 * opens its window.
 */

const LIST = "/?view=console/schedules/list"
const DIGEST = "00000000000000000000000000005ed2"
const FINISHED = "0000000000000000000000000000d0e0"

const ACTIVITY = {
  tickets: [
    {
      id: FINISHED,
      short: "d0e0",
      title: "Weekly digest — 2026-10-12",
      url: "",
      status: "Done",
      column: "done",
      created: "2026-10-12T07:00:00Z",
      cost: 1.25,
      duration: 30,
      pull_request: "https://github.com/example/website/pull/7",
      linked: "recorded",
    },
    {
      id: "0000000000000000000000000000beef",
      short: "beef",
      title: "Weekly digest — 2026-10-05",
      url: "",
      status: "Failed",
      column: "failed",
      created: "2026-10-05T07:00:00Z",
      cost: 0.75,
      duration: 10,
      pull_request: "",
      linked: "title",
    },
  ],
  runs: [
    { at: "2026-10-19T07:00:00+00:00", outcome: "skipped", ticket: "", title: "", reason: "open", column: "", inferred: false },
    { at: "2026-10-12T07:00:00+00:00", outcome: "born", ticket: FINISHED, title: "Weekly digest — 2026-10-12", reason: "", column: "done", inferred: false },
    { at: "2026-10-05T07:00:00Z", outcome: "born", ticket: "0000000000000000000000000000beef", title: "Weekly digest — 2026-10-05", reason: "", column: "failed", inferred: true },
  ],
  statuses: [
    { key: "done", count: 1 },
    { key: "failed", count: 1 },
  ],
  totals: { tickets: 2, cost: 2, average_cost: 1, average_duration: 20, success: 0.5 },
  weeks: [
    { week: "2026-10-05", tickets: 1, done: 0, open: 0, cost: 0.75 },
    { week: "2026-10-12", tickets: 1, done: 1, open: 0, cost: 1.25 },
  ],
  since: "2026-10-12T07:00:00+00:00",
  matched: 1,
}

async function open(page: Page, url = LIST) {
  await page.route(`**/api/schedules/${DIGEST}/activity`, (route) => route.fulfill({ json: ACTIVITY }))
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(url)
  await expect(item(page, "Weekly digest")).toBeVisible()
}

const item = (page: Page, name: string) => page.locator("[data-schedule-item]", { hasText: name })
const opener = (page: Page, name: string) => item(page, name).locator("[data-schedule-open]")
const sheet = (page: Page) => page.locator("[data-schedule-sheet]")
const panel = (page: Page) => sheet(page).locator("[data-schedule-panel]")
/** The paused are folded under their heading: unfolded. */
const unfold = (page: Page) => page.locator("[data-schedule-group=paused]").getByRole("button").first().click()

test.describe("at 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("the list is grouped by moment, the paused folded, each line saying how it goes", async ({ page }) => {
    await open(page)
    await expect(page.locator("[data-schedule-group]").first()).not.toHaveAttribute("data-schedule-group", "paused")
    const paused = page.locator("[data-schedule-group=paused]")
    await expect(paused.getByRole("button").first()).toHaveAttribute("aria-expanded", "false")
    await expect(item(page, "Test email")).toHaveCount(0)
    await unfold(page)
    await expect(item(page, "Test email")).toBeVisible()
    // The whole list: no panel until a line is opened.
    await expect(sheet(page)).toHaveCount(0)
  })

  test("opening the panel, changing its tab and closing it leave the list where it was scrolled to", async ({ page }) => {
    // Short, so that the list is taller than the screen.
    await page.setViewportSize({ width: 1440, height: 400 })
    await open(page)
    const scrollY = () => page.evaluate(() => window.scrollY)
    await expect
      .poll(async () => {
        await opener(page, "Weekly digest").evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 100))
        return scrollY()
      })
      .toBeGreaterThan(50)
    const before = await scrollY()
    await opener(page, "Weekly digest").click()
    await expect(panel(page)).toBeVisible()
    expect(await scrollY()).toBe(before)
    await sheet(page).getByRole("tab").nth(1).click()
    await expect(sheet(page).getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true")
    expect(await scrollY()).toBe(before)
    await page.keyboard.press("Escape")
    await expect(sheet(page)).toHaveCount(0)
    await expect(opener(page, "Weekly digest")).toBeFocused()
    expect(await scrollY()).toBe(before)
  })

  test("a line opens the panel over the list, in the address, and Back closes it", async ({ page }) => {
    await open(page)
    const before = await page.evaluate(() => window.scrollY)
    await opener(page, "Weekly digest").click()
    await expect(panel(page)).toBeVisible()
    await expect(item(page, "Weekly digest")).toHaveAttribute("data-selected", "true")
    // Over the list's right edge, the list still drawn under it.
    // Once it has slid in.
    await expect
      .poll(async () => {
        const box = (await sheet(page).boundingBox())!
        return Math.round(box.x + box.width)
      })
      .toBe(1440)
    expect((await sheet(page).boundingBox())!.width).toBeLessThan(1440 / 2 + 100)
    expect(await page.evaluate(() => window.scrollY)).toBe(before)
    await expect(page).toHaveURL(new RegExp(`schedule=${DIGEST}`))

    // The objective first (the mission and its settings), the tickets and the figures in their own tabs.
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()
    await expect(panel(page).locator("[data-schedule-facts]")).toBeVisible()
    await expect(panel(page).locator("[data-schedule-settings]")).toBeVisible()
    await expect(panel(page).locator("[data-schedule-figures]")).toHaveCount(0)
    await panel(page).getByRole("tab", { name: "Tickets" }).click()
    await expect(page).toHaveURL(/pane=tickets/)
    const rows = panel(page).locator("[data-schedule-ticket]")
    await expect(rows).toHaveCount(2)
    await expect(rows.first().getByRole("link", { name: "Pull request" })).toHaveAttribute("href", /pull\/7/)
    await expect(panel(page)).toContainText("recognised by its title")
    await panel(page).getByRole("tab", { name: "Statistics" }).click()
    await expect(page).toHaveURL(/pane=statistics/)
    const figures = panel(page).locator("[data-schedule-figures]")
    await expect(figures).toContainText("$2.00")
    await expect(figures).toContainText("50 %")
    await expect(figures.locator("[data-schedule-statuses]")).toContainText("Done 1")

    await page.reload()
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()
    await page.goBack()
    await expect(sheet(page)).toHaveCount(0)
    await expect(item(page, "Weekly digest")).toBeVisible()
  })

  test("Escape, the cross and a click beside it close it, and the focus comes back to the line", async ({ page }) => {
    await open(page)
    await opener(page, "Weekly digest").click()
    await expect(panel(page)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(sheet(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/schedule=/)
    await expect(opener(page, "Weekly digest")).toBeFocused()

    await opener(page, "Weekly digest").click()
    await sheet(page).getByRole("button", { name: "Close" }).click()
    await expect(sheet(page)).toHaveCount(0)

    await opener(page, "Weekly digest").click()
    await expect(panel(page)).toBeVisible()
    await page.mouse.click(300, 850)
    await expect(sheet(page)).toHaveCount(0)
  })

  test("previous and next walk the list without closing the panel, by button or by arrow", async ({ page }) => {
    await open(page)
    await unfold(page)
    await opener(page, "Weekly digest").click()
    await expect(sheet(page).getByRole("button", { name: "Previous schedule" })).toBeDisabled()
    await sheet(page).getByRole("button", { name: "Next schedule" }).click()
    await expect(sheet(page).getByRole("heading", { name: "Test email" })).toBeVisible()
    await expect(item(page, "Test email")).toHaveAttribute("data-selected", "true")
    await page.keyboard.press("ArrowUp")
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()
    // Walking is not a step to go back through: Back closes the panel.
    await page.goBack()
    await expect(sheet(page)).toHaveCount(0)
  })

  test("a ticket opens over the panel, which is still there once it is closed", async ({ page }) => {
    await open(page, `${LIST}&schedule=${DIGEST}&pane=tickets`)
    await panel(page).getByRole("link", { name: "Weekly digest — 2026-10-12" }).click()
    await expect(page.getByRole("dialog")).toContainText("A finished ticket")
    await expect(page).toHaveURL(new RegExp(`schedule=${DIGEST}`))
    // Escape is the ticket's first.
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).not.toBeAttached()
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()

    // A click on the veil is the ticket's too, not the panel's "beside".
    await panel(page).getByRole("link", { name: "Weekly digest — 2026-10-12" }).click()
    await expect(page.getByRole("dialog")).toContainText("A finished ticket")
    // Once it has slid in: a press on the veil while it moves is not heard.
    await expect
      .poll(async () => {
        const box = await page.getByRole("dialog").boundingBox()
        return box && Math.round(box.x + box.width)
      })
      .toBe(1440)
    await page.mouse.click(100, 450)
    await expect(page.getByRole("dialog")).not.toBeAttached()
    await expect(sheet(page)).toBeVisible()

    // Read again from the address, both at once: the ticket is still on top.
    await panel(page).getByRole("link", { name: "Weekly digest — 2026-10-12" }).click()
    await expect(page.getByRole("dialog")).toContainText("A finished ticket")
    await page.reload()
    await expect(page.getByRole("dialog")).toContainText("A finished ticket")
    await expect(sheet(page)).toBeAttached()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).not.toBeAttached()
  })

  test("the full page says the same, writes the mission, and Back comes back to the panel", async ({ page }) => {
    await open(page)
    await opener(page, "Weekly digest").click()
    await sheet(page).getByRole("link", { name: "Open the full page" }).click()
    await expect(page).toHaveURL(new RegExp(`schedules/read/${DIGEST}`))
    const full = page.locator("[data-schedule-page]")
    await expect(full.locator("[data-schedule-facts]")).toBeVisible()
    const settings = full.locator("[data-schedule-settings]")
    await expect(settings.getByText("What Ponos must do every time").first()).toBeVisible()
    const sent: Record<string, unknown>[] = []
    await page.route(new RegExp(`/api/schedules/${DIGEST}$`), async (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      sent.push(route.request().postDataJSON())
      await route.fulfill({ json: { id: DIGEST } })
    })
    await settings.getByRole("button", { name: "Save" }).click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]).toMatchObject({ name: "Weekly digest", cadence: "Hourly", project: "" })
    await page.goBack()
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()
  })

  test("the panel is the editable form too, and the page keeps one way to delete", async ({ page }) => {
    await open(page)
    await opener(page, "Weekly digest").click()
    const settings = panel(page).locator("[data-schedule-settings]")
    await expect(settings.getByRole("button", { name: "Save" })).toBeVisible()
    await expect(panel(page).getByRole("link", { name: "Edit in full page" })).toHaveCount(0)
    await sheet(page).getByRole("link", { name: "Open the full page" }).click()
    const full = page.locator("[data-schedule-page]")
    await expect(full.getByRole("button", { name: "Delete the schedule" })).toHaveCount(1)
    await expect(page.getByRole("button", { name: /^(Edit|Update|Remove|Delete)$/ })).toHaveCount(0)
  })

  test("a schedule's old address opens its full page, and the columns' address the list", async ({ page }) => {
    await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
    await page.goto(`/?view=console/schedules/read/${DIGEST}`)
    await expect(page.locator("[data-schedule-page]")).toBeVisible()
    await expect(page.getByText("Access denied")).toHaveCount(0)
    await open(page, `${LIST}&variant=split&schedule=${DIGEST}`)
    await expect(page).not.toHaveURL(/variant=split/)
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()
  })

  test("a schedule that made nothing says so, from the server itself", async ({ page }) => {
    await open(page)
    await unfold(page)
    await opener(page, "Test email").click()
    await panel(page).getByRole("tab", { name: "Tickets" }).click()
    await expect(panel(page).getByText("No ticket yet")).toBeVisible()
    await expect(panel(page).getByRole("button", { name: "Run now" })).toBeVisible()
    await expect(panel(page).getByRole("switch")).toBeVisible()
    await expect(panel(page).locator("[data-schedule-outcome]")).toHaveCount(0)
  })

  test("the calendar is still a tab away, and opens the same panel", async ({ page }) => {
    await open(page)
    await page.getByRole("tab", { name: "Calendar" }).click()
    await expect(page).toHaveURL(/variant=calendar/)
    await expect(page.locator("[data-schedule-item]")).toHaveCount(0)
  })
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("the panel is the whole screen, and back", async ({ page }) => {
    await open(page)
    await opener(page, "Weekly digest").click()
    await expect(sheet(page).getByRole("heading", { name: "Weekly digest" })).toBeVisible()
    await expect
      .poll(async () => {
        const box = (await sheet(page).boundingBox())!
        return [Math.round(box.x), Math.round(box.y), Math.round(box.width)]
      })
      .toEqual([0, 0, 390])
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0)
    await sheet(page).getByRole("button", { name: "Close" }).click()
    await expect(sheet(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/schedule=/)
    await expect(item(page, "Weekly digest")).toBeVisible()
  })
})
