import { expect, test, type Page } from "@playwright/test"

/* From one page to another: the link lights up before the page is made, and the
 * board, drawn in several goes (`lib/first-drawn.ts`), ends as it always was.
 *
 * On the board of `project-active.spec.ts`, whose Done holds more than a column
 * draws; nothing is written on it.
 */

const LONGEST = "done"

async function open(page: Page, query = "") {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(`/?view=console/tickets/list${query}`)
  await expect(cards(page)).toHaveCount(30)
}

const column = (page: Page) => page.locator(`[data-board-column="${LONGEST}"]`)
const cards = (page: Page) => column(page).locator("[data-ticket-card]")
const menu = (page: Page, name: string) => page.locator('[data-slot="sidebar"]').getByRole("link", { name })

test("the board ends with as many cards as ever, and Show more says what is left", async ({ page }) => {
  await open(page)
  const more = column(page).getByRole("button", { name: /^Show more/ })
  const said = await more.innerText()
  await menu(page, "Projects").click()
  await expect(page.locator("[data-project-item]").first()).toBeVisible()
  await menu(page, "Board").click()
  await expect(page.locator("[data-project-item]")).toHaveCount(0)
  await expect(cards(page)).toHaveCount(30)
  await expect(more).toHaveText(said)
  await more.click()
  await expect(cards(page)).not.toHaveCount(30)
})

test("the link is lit while the page before is still there", async ({ page }) => {
  await open(page)
  // Looked at in every change of the page: the one where the link is lit and the board not gone.
  await page.evaluate(() => {
    const seen = window as unknown as { early?: boolean }
    new MutationObserver(() => {
      const lit = [...document.querySelectorAll('[data-slot="sidebar"] li a[aria-current="page"]')]
      if (lit.some((link) => decodeURIComponent(link.getAttribute("href") ?? "").includes("projects/list")) && document.querySelector("[data-board-column]")
        && !document.querySelector("[data-project-item], [data-projects-aside]")) seen.early = true
    }).observe(document.body, { subtree: true, childList: true, attributes: true })
  })
  await menu(page, "Projects").click()
  await expect(page.locator("[data-project-item]").first()).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { early?: boolean }).early)).toBe(true)
})

test("a search and the place in the page are found again by going back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await open(page, "&q=old")
  await page.mouse.move(700, 100)
  await page.mouse.wheel(0, 150)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
  const place = await page.evaluate(() => window.scrollY)
  await menu(page, "Projects").click()
  await expect(page.locator("[data-project-item]").first()).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await expect(cards(page)).toHaveCount(30)
  expect(new URL(page.url()).searchParams.get("q")).toBe("old")
  await expect(page.locator('[data-slot="search-mark"]').first()).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(place)
})
