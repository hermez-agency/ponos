import { expect, test, type Page } from "@playwright/test"

/* The header of a card names its project with the project's icon, and the name
 * is a link to the project's page: a click on it goes there without opening
 * the ticket, a click on the rest of the card still opens the ticket. The
 * sub-type comes after it, and the title does not say the project again. */

const HEADED = "00000000000000000000000000f007ed"

async function open(page: Page) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
}

async function check(page: Page) {
  const card = page.locator(`[data-ticket-card="${HEADED}"]`).filter({ visible: true }).first()
  await expect(card).toBeVisible()
  const head = card.locator('[data-slot="card-head"]')
  const link = head.locator('[data-slot="ticket-project"]')
  await expect(link).toContainText("Journal")
  await expect(link).toContainText("📝")
  await expect(link).toHaveAttribute("aria-label", /Journal/)
  await expect(link).toHaveAttribute("title", "Journal")

  // Clear of the bar along the bottom of a phone, which would take the click.
  // Cards further down are drawn lazily, so the page moves under the first scroll.
  await expect(async () => {
    await link.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }))
    const box = await link.boundingBox()
    const height = page.viewportSize()!.height
    expect(box && box.y > 0 && box.x > 0 && box.x + box.width < page.viewportSize()!.width && box.y + box.height < height - 40).toBe(true)
  }).toPass()
  const at = (await link.boundingBox())!
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  await expect(page).toHaveURL(/projects\/read\//)
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await page.goBack()
  await expect(card).toBeVisible()
  await card.getByRole("link", { name: "Write the journal entry", exact: true }).click()
  await expect(page.getByRole("dialog")).toBeVisible()
}

test("the project on a card has its icon and leads to its page, not to the ticket", async ({ page }) => {
  await open(page)
  await check(page)
})

test("the same on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await open(page)
  // A phone's board draws one column at a time, and opens on Blocked: the card is in Ready.
  await page.locator('[data-board-tab="ready"]').click()
  await check(page)
})

test("a card says its project, then its sub-type, above its title and nowhere else", async ({ page }) => {
  await open(page)
  const card = page.locator(`[data-ticket-card="${HEADED}"]`)
  const project = card.locator('[data-slot="ticket-project"]')
  const subtype = card.locator('[data-slot="ticket-subtype"]')
  const title = card.locator('[data-slot="card-title"]')
  await expect(project).toHaveCount(1)
  await expect(subtype).toHaveText("Improvement")
  await expect(card.locator('[data-slot="card-foot"]')).not.toContainText(/Journal|Improvement/)
  // Saved with the project's name in front, before titles were created without it.
  await expect(title.getByRole("link")).toHaveText("Write the journal entry")

  // However long the project's name, one line, the sub-type on the card, and
  // the box in the corner clear of both.
  await card.scrollIntoViewIfNeeded()
  await project.locator("span").last().evaluate((element) => (element.textContent = "A project with a very long name ".repeat(4)))
  for (const width of [200, 260, 340]) {
    await card.evaluate((element, px) => ((element.parentElement as HTMLElement).style.width = `${px}px`), width)
    await card.hover()
    const [p, s, box, t] = await Promise.all(
      [project, subtype, card.locator('[data-slot="card-select"]'), title].map(async (one) => (await one.boundingBox())!)
    )
    expect(p.x + p.width, `at ${width}px`).toBeLessThanOrEqual(s.x)
    expect(s.x + s.width, `at ${width}px`).toBeLessThanOrEqual(box.x)
    expect(Math.abs(p.y + p.height / 2 - (s.y + s.height / 2)), `at ${width}px`).toBeLessThan(3)
    expect(box.y + box.height, `at ${width}px`).toBeLessThanOrEqual(t.y)
  }
})

test("a card without a sub-type says its project alone — « Unknown » for a ticket of none", async ({ page }) => {
  await open(page)
  const head = page.locator('[data-ticket-card="00000000000000000000000000c1c104"] [data-slot="card-head"]')
  await expect(head.locator('[data-slot="ticket-project"]')).toHaveAttribute("title", "Unknown")
  await expect(head.locator('[data-slot="ticket-subtype"]')).toHaveCount(0)
})
