import { expect, test, type Page } from "@playwright/test"

/* What the projects list opens on, and what it says when it has nothing.
 *
 * The two-column list opens on a project, not on a hint: the one looked at
 * last while it is still there, else the one worked on most recently. A click
 * is never overruled, and a phone — where a project picked is a page — is
 * never taken anywhere.
 */

const LIST = "/?view=console/projects/list"
const KEY = "ponos.lastProject"

const item = (page: Page, name: string) => page.locator("[data-project-item]", { hasText: name })
const panel = (page: Page) => page.locator("[data-project-panel]")

async function open(page: Page, path = LIST) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(path)
  await expect(item(page, "Website")).toBeVisible()
}

test.describe("at 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("a first visit opens on a project, and the one looked at is the one that comes back", async ({ page }) => {
    await open(page)
    await expect(panel(page)).toBeVisible()
    await expect(page.locator("[data-project-item][data-selected]")).toHaveCount(1)

    // Another than the one it opened on: a second click would put it away.
    const other = page.locator("[data-project-item]:not([data-selected])").first()
    const name = (await other.locator("span.truncate").first().textContent())!
    await other.click()
    await expect(panel(page).getByRole("heading", { name })).toBeVisible()
    await page.reload()
    await expect(item(page, name)).toHaveAttribute("aria-pressed", "true")
    await expect(panel(page).getByRole("heading", { name })).toBeVisible()
  })

  test("a project gone since is not restored: the list opens on one that is there", async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, "0000000000000000000000000000dead"), KEY)
    await open(page)
    await expect(panel(page)).toBeVisible()
    await expect(page.locator("[data-project-item][data-selected]")).toHaveCount(1)
  })

  test("a panel emptied on purpose stays empty", async ({ page }) => {
    await open(page)
    await page.locator("[data-project-item][data-selected]").click()
    await expect(panel(page)).toHaveCount(0)
    await item(page, "Website").scrollIntoViewIfNeeded()
    await expect(page.locator("[data-project-item][data-selected]")).toHaveCount(0)
  })

  test("the search and the first rows share the first screen, and a row is a name and one thing to read", async ({ page }) => {
    await open(page)
    const search = (await page.getByPlaceholder("Search a project").boundingBox())!
    const third = (await page.locator("[data-project-item]").nth(2).boundingBox())!
    expect(search.y).toBeLessThan(third.y)
    expect(third.y + third.height).toBeLessThanOrEqual(900)
    // « Code » is not said on every line.
    await expect(item(page, "Website").getByText("Code", { exact: true })).toHaveCount(0)
    await expect(item(page, "Website")).not.toContainText(/\d+ tickets?/)
  })

  test("the three views are one switch, named, and the layout can be changed", async ({ page }) => {
    await open(page)
    const switcher = page.getByRole("tablist", { name: "Project display" })
    await expect(switcher.getByRole("tab")).toHaveCount(3)
    await switcher.getByRole("tab", { name: "Cards" }).click()
    await expect(page.locator("[data-project-card]").first()).toBeVisible()
  })

  test("no match is not no project: the first says which filter, and takes them off", async ({ page }) => {
    await open(page)
    await page.getByPlaceholder("Search a project").fill("zzz")
    await expect(page.getByText("No project matches")).toBeVisible()
    await page.getByRole("button", { name: "Clear the filters" }).last().click()
    await expect(item(page, "Website")).toBeVisible()
  })
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("the list does not take anywhere on its own", async ({ page }) => {
    await open(page)
    await expect(page).toHaveURL(/view=console\/projects\/list/)
    await expect(panel(page)).toHaveCount(0)
  })
})
