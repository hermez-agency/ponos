import { expect, test, type Page } from "@playwright/test"

/* A part of a page whose request is cut on the way — `net::ERR_NETWORK_CHANGED`
 * on a machine that changes networks. The Ideas page, where it was seen: its
 * cards are behind an `import()` of the console's, its list behind one of
 * react-resource-view's. What only a real browser shows is checked here: that
 * the build asks again, and that the browser then really does.
 */

// The worker would answer for the files, out of the test's reach.
test.use({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } })

const PARTS = ["**/assets/idea-cards-*.js", "**/assets/ListCard-*.js"]

async function open(page: Page, cuts: number) {
  const asked = new Map<string, number>()
  for (const part of PARTS)
    await page.route(part, (route) => {
      const url = route.request().url()
      const times = (asked.get(url) ?? 0) + 1
      asked.set(url, times)
      return times <= cuts ? route.abort("connectionfailed") : route.continue()
    })
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/?view=console/ideas/list")
  return asked
}

const failed = (page: Page) => page.getByRole("alert").filter({ hasText: "This page could not be displayed" })

test("a part cut once is asked for again, and the page is drawn", async ({ page }) => {
  const asked = await open(page, 1)
  await expect.poll(() => [...asked.values()].filter((times) => times > 1).length).toBeGreaterThan(0)
  await expect(page.getByRole("heading", { name: "Ideas" }).first()).toBeVisible()
  await page.waitForLoadState("networkidle").catch(() => {})
  await expect(failed(page)).toHaveCount(0)
})

test("a part that never arrives leaves the menu, without reloading, and Reload mends it", async ({ page }) => {
  let loads = 0
  page.on("load", () => loads++)
  await open(page, Infinity)
  await expect(failed(page)).toBeVisible()
  await expect(page.getByRole("link", { name: "Projects" }).first()).toBeVisible()
  expect(loads).toBe(1)

  for (const part of PARTS) await page.unroute(part)
  await page.getByRole("button", { name: "Reload" }).click()
  await expect(page.getByRole("heading", { name: "Ideas" }).first()).toBeVisible()
  await expect(failed(page)).toHaveCount(0)
})
