import { expect, test, type Page } from "@playwright/test"

/* The Projects page in two columns: the list on the left, the global context or
 * the project picked on the right.
 *
 * What is tested is the way a person goes: a project picked fills the panel
 * with its page — the same one its address opens, tabs and actions included —
 * and the context makes way for it, a link back rather than a second header
 * the same size; the tab picked there is kept from one project to the next,
 * and the page alone is a link away, on that tab; and on a phone, where there
 * is no room for a panel, a project picked is its page.
 */

const LIST = "/?view=console/projects/list"

async function open(page: Page) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(LIST)
  await expect(page.locator("[data-project-item]", { hasText: "Website" })).toBeVisible()
}

const item = (page: Page, name: string) => page.locator("[data-project-item]", { hasText: name })
// The list opens on a project already: a click on that one would put it away. It does so just
// after its rows are drawn, so it is waited for before looking which one it is — but on a
// phone, where nothing is opened.
async function choose(page: Page, name: string) {
  if (page.viewportSize()!.width >= 1024) await expect(page.locator("[data-project-item][data-selected]")).toHaveCount(1)
  if ((await item(page, name).getAttribute("aria-pressed")) !== "true") await item(page, name).click()
}
const panel = (page: Page) => page.locator("[data-project-panel]")
const tab = (scope: Page | ReturnType<typeof panel>, name: string) => scope.getByRole("tab", { name, exact: true })

test.describe("at 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("the list is on the left, the context or the project picked on the right", async ({ page }) => {
    await open(page)
    const aside = (await page.locator("[data-projects-aside]").boundingBox())!
    const first = (await item(page, "Website").boundingBox())!
    expect(first.x + first.width).toBeLessThanOrEqual(aside.x)
    // The list opens on a project, not on a hint.
    await expect(panel(page)).toHaveCount(1)
    // The standing context is not here: it has a page of its own.
    await expect(page.locator('[data-slot="context-block"]')).toHaveCount(0)

    await choose(page, "Website")
    await expect(item(page, "Website")).toHaveAttribute("aria-pressed", "true")
    await expect(panel(page).getByRole("heading", { name: "Website" })).toBeVisible()
    await expect(panel(page)).toContainText("example/website")
    // One "New ticket", the header's, not a second one over the board.
    await expect(panel(page).getByText("New ticket", { exact: true })).toHaveCount(1)
    await expect(panel(page).locator("[data-project-menu]")).toHaveCount(0)
    // The context made way for the project: a link back, not a second header.
    await expect(page.locator('[data-slot="context-block"]')).toHaveCount(0)
    await expect(panel(page).getByRole("link", { name: /global context/ })).toBeVisible()

    await choose(page, "Journal")
    await expect(panel(page).getByRole("heading", { name: "Journal" })).toBeVisible()
    await expect(panel(page)).not.toContainText("example/website")
  })

  test("the panel is the page of the project: its tabs, its figures, its tickets", async ({ page }) => {
    await open(page)
    await choose(page, "Website")
    for (const name of ["Tickets", "Ideas", "Context", "Settings"]) await expect(tab(panel(page), name)).toBeVisible()
    await expect(tab(panel(page), "Tickets")).toHaveAttribute("aria-selected", "true")
    // The figures are one line over the tickets, until it is unfolded.
    await expect(panel(page).locator('[data-slot="statistics-band"]')).toHaveCount(0)
    await panel(page).locator('[data-slot="project-report-line"]').click()
    await expect(panel(page).locator('[data-slot="statistics-band"]')).toBeVisible()
    // No way back to a list that is right there.
    await expect(panel(page).getByRole("link", { name: "Projects", exact: true })).toHaveCount(0)

    await tab(panel(page), "Context").click()
    await expect(panel(page).getByText("The brief of Website.")).toBeVisible()
    // The list's address is the list's: the tab is the panel's to keep.
    await expect(page).not.toHaveURL(/tab=/)

    // And the panel holds its page without pushing the page sideways.
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width, "no sideways scroll").toBeLessThanOrEqual(1440)
  })

  test("a project picked low in the list keeps its header in view, and the settings are one click away", async ({ page }) => {
    await open(page)
    await item(page, "Journal").scrollIntoViewIfNeeded()
    await choose(page, "Journal")
    const head = panel(page).getByRole("heading", { name: "Journal" })
    await expect(head).toBeInViewport()
    const tabs = (await tab(panel(page), "Settings").boundingBox())!
    expect(tabs.y + tabs.height, "the tabs sit in the first screen").toBeLessThanOrEqual(900)
    await tab(panel(page), "Settings").click()
    await expect(tab(panel(page), "Settings")).toHaveAttribute("aria-selected", "true")
    await expect(head).toBeInViewport()
    await expect(panel(page).locator('[data-card="project-identity"]').getByLabel("Name", { exact: true })).toHaveValue("Journal")
    await expect(panel(page).getByRole("button", { name: "Archive the project" })).toBeVisible()
  })

  test("the tab picked is kept from one project to the next", async ({ page }) => {
    await open(page)
    await choose(page, "Website")
    await tab(panel(page), "Ideas").click()
    await choose(page, "Journal")
    await expect(panel(page).getByRole("heading", { name: "Journal" })).toBeVisible()
    await expect(tab(panel(page), "Ideas")).toHaveAttribute("aria-selected", "true")
  })

  test("the panel leads to the page of the project, on the same tab", async ({ page }) => {
    await open(page)
    await choose(page, "Website")
    await tab(panel(page), "Context").click()
    await panel(page).getByRole("link", { name: "Open the project's page" }).click()
    await expect(page).toHaveURL(/view=console\/projects\/read/)
    await expect(page).toHaveURL(/tab=context/)
    await expect(page.getByRole("heading", { name: "Website" })).toBeVisible()
    await expect(tab(page, "Context")).toHaveAttribute("aria-selected", "true")
    await expect(page.getByText("The brief of Website.")).toBeVisible()
    // Alone, the page has no link to itself.
    await expect(page.getByRole("link", { name: "Open the project's page" })).toHaveCount(0)
  })

  test("the project is read once, for the panel and for the page alone", async ({ page }) => {
    await open(page)
    const reads: string[] = []
    page.on("request", (request) => {
      if (/\/api\/projects\/0000000000000000000000000000cafe$/.test(new URL(request.url()).pathname))
        reads.push(request.url())
    })
    await choose(page, "Website")
    await expect(panel(page)).toContainText("example/website")
    await choose(page, "Journal")
    await expect(panel(page).getByRole("heading", { name: "Journal" })).toBeVisible()
    await choose(page, "Website")
    await panel(page).getByRole("link", { name: "Open the project's page" }).click()
    await expect(page.getByRole("heading", { name: "Website" })).toBeVisible()
    await expect(tab(page, "Tickets")).toHaveAttribute("aria-selected", "true")
    expect(reads).toHaveLength(1)
  })
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("a project picked opens its page", async ({ page }) => {
    await open(page)
    await expect(panel(page)).toHaveCount(0)
    await choose(page, "Website")
    await expect(page).toHaveURL(/view=console\/projects\/read/)
    await expect(page.getByRole("heading", { name: "Website" })).toBeVisible()
    await expect(panel(page)).toHaveCount(0)
  })
})

test.describe("at 1440 × 960", () => {
  test.use({ viewport: { width: 1440, height: 960 } })

  test("the panel shows a ticket's title and “New ticket” without scrolling", async ({ page }) => {
    await open(page)
    await choose(page, "Journal")
    const create = panel(page).getByRole("link", { name: "New ticket", exact: true })
    await expect(create).toBeInViewport()
    await create.click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("group").filter({ hasText: "Project" }).getByRole("combobox")).toContainText("Journal")
    await dialog.getByLabel("Title").fill("In the panel's first screen")
    await dialog.getByRole("button", { name: "Launch the ticket" }).click()
    await expect(dialog).toBeHidden()

    // Journal rather than Website: the statistics of Website are tested on a
    // project with no ticket in the period.
    await page.reload()
    await choose(page, "Journal")
    const title = panel(page).getByText("In the panel's first screen").filter({ visible: true }).first()
    await expect(title).toBeInViewport()
    await expect(create).toBeInViewport()
    await expect(panel(page).locator('[data-slot="statistics-band"]')).toHaveCount(0)
  })
})
