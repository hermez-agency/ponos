import { expect, test, type Locator, type Page } from "@playwright/test"

/* A click on a ticket opens it in a panel over the board's right edge.
 *
 * It used to leave the board for the ticket's page, and the way back put you at
 * the top of it. What is tested is the way a user goes: a click on a card or a
 * row of the table, the panel over the list, then either of its two buttons —
 * the page, at the address it always had, or the cross and Escape, back to the
 * board where it was. The panel is in the address, under the board: a reload
 * opens it again there, and Back closes it.
 */

const LONG = "000000000000000000000000000abcde"
const BOARD = "/?view=console/tickets/list/board"

async function open(page: Page, path = BOARD) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(path)
  await expect(page.getByRole("link", { name: "A long ticket" })).toBeVisible()
}

/** What stops the tickets on a machine whose workspace folder is missing: enough for the band to be drawn. */
const NO_WORKSPACE = {
  code: "projects.workspace",
  group: "projects",
  state: "error",
  title: "Workspace folder",
  said: "{{root}} does not exist (runner.workspace_root).",
  params: { root: "~/workspace" },
  cause: "",
  steps: [],
  url: "",
  evidence: "",
  notes: [],
  fix: null,
}

const window_ = (page: Page) => page.getByRole("dialog")

async function openLong(page: Page) {
  await page.getByRole("link", { name: "A long ticket" }).click()
  await expect(window_(page)).toBeVisible()
  await expect(window_(page).locator('[data-slot="dialog-title"]')).toHaveText("A long ticket")
  // Its public id over the title — a ticket with no project numbers as T-.
  await expect(window_(page).getByText(/^T-\d+$/).first()).toBeVisible()
  // The ticket's page, drawn inside: its facts and, once read, its brief.
  // « Unknown »: the project of a ticket that names none — see projectless.py.
  await expect(window_(page).locator('[data-slot="ticket-summary"]').getByText("Unknown", { exact: true })).toBeVisible()
  await expect(window_(page).getByText("Part 40")).toBeAttached()
}

test.describe("at 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("a card opens its ticket in a window, and the full page from there", async ({ page }) => {
    await open(page)
    await openLong(page)
    // The board is still there, under it: the address names it, then the ticket.
    expect(new URL(page.url()).searchParams.get("view")).toBe(`console/tickets/list/board/tickets/read/${LONG}`)
    await page.reload()
    await expect(window_(page).locator('[data-slot="dialog-title"]')).toHaveText("A long ticket")
    await expect(page.locator(`[data-ticket-card="${LONG}"]`)).toBeAttached()

    await window_(page).getByRole("link", { name: "Open the full page" }).click()
    await expect(page).toHaveURL(new RegExp(`tickets/read/${LONG}`))
    await expect(window_(page)).not.toBeAttached()
    await expect(page.locator('[data-slot="admin-header"] h2')).toHaveText("A long ticket")
  })

  test("the cross and Escape close the window, back on the board where it was", async ({ page }) => {
    await open(page)
    await openLong(page)
    // Against the right edge, the whole height, the board in sight beside it.
    await expect
      .poll(async () => {
        const box = await window_(page).boundingBox()
        return box && [Math.round(box.x + box.width), Math.round(box.y), Math.round(box.height), Math.round(box.width)]
      })
      .toEqual([1440, 0, 900, 1024])
    await window_(page).getByRole("button", { name: "Close" }).click()
    await expect(window_(page)).not.toBeAttached()
    await expect(page).toHaveURL(/tickets\/list\/board/)
    await expect(page.getByRole("link", { name: "A long ticket" })).toBeFocused()

    await openLong(page)
    await page.keyboard.press("Escape")
    await expect(window_(page)).not.toBeAttached()
    await expect(page.getByRole("link", { name: "A long ticket" })).toBeVisible()

    await openLong(page)
    await page.goBack()
    await expect(window_(page)).not.toBeAttached()
    expect(new URL(page.url()).searchParams.get("view")).toBe("console/tickets/list/board")
  })

  test("changing tab moves neither the header nor the tabs", async ({ page }) => {
    await open(page)
    await openLong(page)
    const title = window_(page).locator('[data-slot="dialog-title"]')
    const tab = window_(page).locator('[data-slot="ticket-talk-tab"]')
    // The window zooms in when it opens: what is measured is where it stays.
    let last = ""
    await expect
      .poll(async () => {
        const now = JSON.stringify([await title.boundingBox(), await tab.boundingBox()])
        const settled = now === last
        last = now
        return settled
      })
      .toBe(true)
    const before = [(await title.boundingBox())?.y, (await tab.boundingBox())?.y]
    await tab.click()
    await expect(tab).toHaveAttribute("aria-selected", "true")
    await window_(page).locator('[data-slot="ticket-mission-tab"]').click()
    await window_(page).locator('[data-slot="ticket-live-tab"]').click()
    await expect(window_(page).locator('[data-slot="ticket-live-tab"]')).toHaveAttribute("aria-selected", "true")
    expect([(await title.boundingBox())?.y, (await tab.boundingBox())?.y]).toEqual(before)
  })

  test("the table opens the same window from a ticket's title", async ({ page }) => {
    await open(page, "/?view=console/tickets/list/table")
    await openLong(page)
    await page.keyboard.press("Escape")
    await expect(window_(page)).not.toBeAttached()
    await expect(page).toHaveURL(/tickets\/list\/table/)
  })
})

/* The page behind the panel stays where it was read from: the router puts a
 * page it navigates to at the top, and opening a record over its list — or
 * naming another tab in the address — is not leaving for another page.
 */
test.describe("where the page was scrolled to", () => {
  // Short, so that the board and a ticket's page are both taller than the screen.
  test.use({ viewport: { width: 1440, height: 400 } })

  const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

  /* The health band is given rather than read: the server's own report says the workspace folder
   * is missing only until the settings' summary, opened by another file, has made it. Dated far
   * ahead, so that a report of the server's arriving on the stream does not take its place.
   */
  test.beforeEach(({ page }) =>
    page.route("**/api/health", (route) =>
      route.fulfill({ json: { checks: [NO_WORKSPACE], problems: 1, checked_at: "2999-01-01T00:00:00Z" } })
    )
  )

  /* What arrives above the board after its cards — the figures, then the health band — moves
   * the scroll with it, and would be read as the window having moved the page.
   */
  async function bands(page: Page) {
    await expect(page.getByTestId("health-band")).toBeVisible()
    const figures = page.locator('[data-slot="statistics-band"]')
    await expect(figures).toBeVisible()
    await expect(figures).not.toContainText("Counting the tickets")
  }

  /** The page scrolled until `target` is near the top of the screen; how far that is. */
  // Until the page has settled: a click on what still slides in is preceded by a scroll of Playwright's own.
  async function scrollTo(page: Page, target: Locator) {
    let last = -1
    await expect
      .poll(async () => {
        await target.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 100))
        const [now, before] = [await scrollY(page), last]
        last = now
        return now === before && now
      })
      .toBeGreaterThan(50)
    return scrollY(page)
  }

  for (const [name, path] of [
    ["the board", BOARD],
    ["the table", "/?view=console/tickets/list/table"],
  ]) {
    test(`a ticket opened and closed over ${name} leaves it there`, async ({ page }) => {
      await open(page, path)
      await bands(page)
      const before = await scrollTo(page, page.getByRole("link", { name: "A long ticket" }))
      await openLong(page)
      expect(await scrollY(page)).toBe(before)
      await page.keyboard.press("Escape")
      await expect(window_(page)).not.toBeAttached()
      expect(await scrollY(page)).toBe(before)
    })
  }

  test("a ticket opened and closed over the agenda leaves it there", async ({ page }) => {
    await open(page)
    // Tonight, so that the week on show holds it and it is still ahead whatever the hour the
    // test runs at — a moment already past is refused; a draft, so that nothing runs it.
    const tonight = new Date()
    tonight.setHours(23, 59, 0, 0)
    const title = `On the agenda ${Date.now()}`
    const response = await page.request.post("/api/tickets", {
      headers: { "X-Ponos": "1" },
      data: { title, ready: false, scheduled: tonight.toISOString() },
    })
    expect(response.ok()).toBeTruthy()

    await page.goto("/?view=console/tickets/list&variant=calendar")
    const event = page.locator('[data-slot="ticket-agenda"] button', { hasText: title })
    await bands(page)
    const before = await scrollTo(page, event)
    await event.click()
    await expect(window_(page)).toBeVisible()
    expect(await scrollY(page)).toBe(before)
    await page.keyboard.press("Escape")
    await expect(window_(page)).not.toBeAttached()
    expect(await scrollY(page)).toBe(before)
  })

  test("changing tab on a ticket's page leaves it there, and leaving the page arrives at the top", async ({ page }) => {
    await open(page)
    await openLong(page)
    await window_(page).getByRole("link", { name: "Open the full page" }).click()
    await expect(page).toHaveURL(new RegExp(`tickets/read/${LONG}`))
    await expect(window_(page)).not.toBeAttached()

    const tab = page.locator('[data-slot="ticket-talk-tab"]')
    const before = await scrollTo(page, tab)
    await tab.click()
    await expect(page).toHaveURL(/tab=discussion/)
    await expect(tab).toHaveAttribute("aria-selected", "true")
    expect(await scrollY(page)).toBe(before)

    // Another page altogether.
    await page.getByRole("link", { name: /^Schedules/ }).first().click()
    await expect(page).toHaveURL(/console\/schedules\/list/)
    await expect.poll(() => scrollY(page)).toBe(0)
  })
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("the panel takes the whole screen", async ({ page }) => {
    await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
    await page.goto(BOARD)
    // A phone's board draws one column at a time, and opens on Blocked: the ticket is in Ready.
    await page.locator('[data-board-tab="ready"]').click()
    await expect(page.getByRole("link", { name: "A long ticket" })).toBeVisible()
    await openLong(page)
    await expect
      .poll(async () => {
        const box = await window_(page).boundingBox()
        return box && [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)]
      })
      .toEqual([0, 0, 390, 844])
  })
})
