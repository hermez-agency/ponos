import { expect, test, type Page } from "@playwright/test"

/* What a project's tickets put first: the work going on, and the work stopped.
 *
 * `e2e/console.py active` serves a board of its own, three projects no other
 * test counts: Workshop, with a ticket in progress, one blocked, a draft and
 * three hundred done; Archive, with three hundred done and nothing else;
 * Blank, with no ticket at all. The first must be read at a glance, the two
 * others must show neither a false state nor a dead page.
 *
 * One test moves a card, the draft, and every test puts it back first: none
 * depends on the one before it.
 */

const WORKSHOP = "0000000000000000000000000ac71e01"
const ARCHIVE = "0000000000000000000000000ac71e02"
const BLANK = "0000000000000000000000000ac71e03"
const DRAFT = "0000000000000000000000000ac70003"

const columns = async (page: Page) =>
  ((await (await page.request.get("/api/board")).json()) as { tickets: { id: string; column: string }[] }).tickets

/** A card moved the way another tab, or the runner, would move it. */
async function move(page: Page, id: string, column: string) {
  const response = await page.request.post(`/api/tickets/${id}/status`, {
    data: { column },
    headers: { "X-Ponos": "1" },
  })
  expect(response.ok()).toBe(true)
  await expect
    .poll(async () => (await columns(page)).find((ticket) => ticket.id === id)?.column, { timeout: 15_000 })
    .toBe(column)
}

/** A project's page, on its tickets, once the draft is back where it started. */
async function open(page: Page, project: string, query = "") {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  if ((await columns(page)).find((ticket) => ticket.id === DRAFT)?.column !== "draft") await move(page, DRAFT, "draft")
  await page.goto(`/?view=console/projects/read/${project}${query}`)
  await expect(list(page).getByRole("heading", { name: "Project tickets" })).toBeVisible()
}

const list = (page: Page) => page.locator('[data-slot="project-ticket-list"]')
const band = (page: Page) => page.locator('[data-slot="active-work"]')
const column = (page: Page, key: string) => list(page).locator(`[data-board-column="${key}"]`)
const display = (page: Page) => list(page).getByRole("group", { name: "Ticket display" })

test("a project at work says what is in progress and what is blocked, over three hundred done", async ({ page }) => {
  await open(page, WORKSHOP)
  // Its own head: the display of the tickets, named, with its three layouts — and only one row of them.
  await expect(display(page).getByRole("tab")).toHaveText(["Columns", "List", "Agenda"])
  await expect(list(page).locator('[data-slot="list-header"]')).toBeHidden()
  // "New ticket" is the page's header's, once: not a second one over the tickets.
  await expect(page.getByRole("link", { name: "New ticket", exact: true })).toHaveCount(1)
  await expect(list(page).getByRole("link", { name: "New ticket", exact: true })).toHaveCount(0)
  // Status and Priority on the search's line, not behind Filters.
  const search = list(page).locator('[data-slot="ticket-search"]')
  await expect(search.getByRole("button", { name: "Status" })).toBeVisible()
  await expect(search.getByRole("button", { name: "Priority" })).toBeVisible()

  // The band: each group named in words, with its tickets; a blocked one with its cause.
  await expect(band(page)).toBeVisible()
  const running = band(page).locator('[data-active-group="running"]')
  const blocked = band(page).locator('[data-active-group="blocked"]')
  await expect(running.getByRole("heading")).toContainText("In progress")
  await expect(running.getByRole("link")).toHaveText(["Wire the new pump"])
  await expect(blocked.getByRole("heading")).toContainText("Blocked")
  await expect(blocked.getByRole("link")).toHaveText(["Fix the failing build"])
  await expect(blocked).toContainText("Stopped:")
  await expect(band(page)).not.toContainText("Old work")

  // The two columns lit, and no other; the board opened on the first of them.
  await expect(column(page, "running")).toHaveAttribute("data-active", "true")
  await expect(column(page, "blocked")).toHaveAttribute("data-active", "true")
  await expect(column(page, "draft")).not.toHaveAttribute("data-active")
  await expect(column(page, "done")).not.toHaveAttribute("data-active")
  await expect
    .poll(async () =>
      column(page, "running").evaluate((element) => {
        const strip = element.parentElement as HTMLElement
        return strip.scrollLeft > 0 && Math.abs(element.getBoundingClientRect().left - strip.getBoundingClientRect().left) < 2
      })
    )
    .toBe(true)
})

test("the band follows the filters, and gives way to a status chosen", async ({ page }) => {
  await open(page, WORKSHOP)
  await band(page).getByRole("button", { name: "Show only “In progress”" }).click()
  await expect(page).toHaveURL(/[?&]status=running(&|$)/)
  await expect(band(page)).toHaveCount(0)
  await expect(column(page, "running").getByText("Wire the new pump")).toBeVisible()

  // A search that keeps only the history: no band, no column lit — nothing that is not there.
  await page.goto(`/?view=console/projects/read/${WORKSHOP}&q=${encodeURIComponent("Old work 12")}`)
  await expect(list(page).locator('[data-slot="search-count"]')).toBeVisible()
  await expect(band(page)).toHaveCount(0)
  await expect(list(page).locator("[data-board-column][data-active]")).toHaveCount(0)
})

test("the keyboard goes from the search to the band, and a title opens its ticket", async ({ page }) => {
  await open(page, WORKSHOP)
  const field = list(page).locator('[data-slot="ticket-search"] input')
  await field.focus()
  const reached: string[] = []
  for (let step = 0; step < 5; step++) {
    await page.keyboard.press("Tab")
    reached.push(await page.evaluate(() => (document.activeElement?.textContent ?? "").trim()))
  }
  expect(reached).toEqual(["Status", "Priority", "Filters", "In progress", "Wire the new pump"])
  // A focus that shows where it is.
  expect(await page.evaluate(() => document.activeElement?.matches(":focus-visible"))).toBe(true)
  await page.keyboard.press("Enter")
  await expect(page.getByRole("dialog")).toContainText("Wire the new pump")
})

test("the List and the Agenda stay a tab away, the band over the List", async ({ page }) => {
  await open(page, WORKSHOP)
  await display(page).getByRole("tab", { name: "List" }).click()
  await expect(band(page)).toBeVisible()
  await expect(list(page).getByRole("table")).toBeVisible()
  await display(page).getByRole("tab", { name: "Agenda" }).click()
  await expect(display(page).getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-selected", "true")
  await display(page).getByRole("tab", { name: "Columns" }).click()
  await expect(column(page, "running")).toBeVisible()
})

test("a ticket that moves to Blocked is in the band at once, and leaves it when it moves on", async ({ page }) => {
  await open(page, WORKSHOP)
  const blocked = band(page).locator('[data-active-group="blocked"]')
  await expect(blocked.getByRole("link")).toHaveCount(1)
  await move(page, DRAFT, "blocked")
  await expect(blocked.getByRole("link")).toHaveText(["Fix the failing build", "Sketch the next step"])
  await move(page, DRAFT, "draft")
  await expect(blocked.getByRole("link")).toHaveText(["Fix the failing build"])
})

test("a project with nothing at work shows no band and lights no column", async ({ page }) => {
  await open(page, ARCHIVE)
  await expect(list(page).locator("[data-board-column]").first()).toBeVisible()
  await expect(band(page)).toHaveCount(0)
  await expect(list(page).locator("[data-board-column][data-active]")).toHaveCount(0)
  // Blocked is drawn empty, and says so.
  await expect(column(page, "blocked")).toBeVisible()
  await expect(column(page, "blocked")).not.toHaveAttribute("data-active")
})

test("an empty project keeps its head and the way to its first ticket", async ({ page }) => {
  await open(page, BLANK)
  await expect(display(page).getByRole("tab")).toHaveCount(3)
  await expect(page.locator('[data-slot="project-actions"]').getByRole("link", { name: "New ticket", exact: true })).toBeVisible()
  await expect(list(page).getByText("No ticket points at this project yet.")).toBeVisible()
  await expect(band(page)).toHaveCount(0)
})
