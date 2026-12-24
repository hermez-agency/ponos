import { expect, test, type Page } from "@playwright/test"

/* The runner's line, at every width somebody reads it at.
 *
 * It had one step, at 44rem of its own width: above it everything was forced on
 * one line and the notes cut mid-word, below it everything was piled up. What is
 * held here is what somebody sees, with the menu open and shut, in both
 * languages: nothing runs past the strip, nothing lies over its neighbour, no
 * word is cut — and the journal is an icon that still says its name.
 */

const WIDTHS = [360, 768, 1024, 1280, 1920]

/* A warning, so that the pill is in the line too: the most it has to hold. */
const WARNED = {
  checks: [
    {
      code: "projects.branch",
      group: "projects",
      state: "warn",
      title: "Default branch",
      said: "Default branch",
      params: {},
      cause: "",
      steps: [],
      url: "",
      evidence: "",
      notes: [],
      fix: null,
    },
  ],
  problems: 0,
  checked_at: new Date().toISOString(),
}

/** What is wrong with the strip as it is drawn: empty when nothing is. */
const faults = (page: Page) =>
  page.locator('[data-slot="runner-strip"]').evaluate((strip) => {
    const found: string[] = []
    const frame = strip.getBoundingClientRect()
    if (strip.scrollWidth > strip.clientWidth) found.push(`overflows by ${strip.scrollWidth - strip.clientWidth}px`)

    const shown = [...strip.querySelectorAll<HTMLElement>("*")].filter(
      (element) => !element.closest("svg") && element.getClientRects().length > 0
    )
    for (const element of shown) {
      const box = element.getBoundingClientRect()
      const said = element.textContent?.trim() || element.getAttribute("aria-label") || element.tagName
      if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5) found.push(`« ${said} » runs past the strip`)
      if (getComputedStyle(element).overflowX !== "visible" && element.scrollWidth > element.clientWidth)
        found.push(`« ${said} » is cut`)
    }

    // The pieces somebody tells apart: the figures and the buttons.
    const pieces = [...strip.querySelectorAll<HTMLElement>('[data-slot="runner-figure"], button, a')].filter(
      (element) => element.getClientRects().length > 0 && !element.querySelector('[data-slot="runner-figure"]')
    )
    pieces.forEach((one, index) => {
      const a = one.getBoundingClientRect()
      for (const other of pieces.slice(index + 1)) {
        const b = other.getBoundingClientRect()
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (across > 0.5 && down > 0.5) found.push(`« ${one.textContent} » lies over « ${other.textContent} »`)
      }
    })
    return found
  })

async function open(page: Page, language: string) {
  await page.route(/\/api\/health(\?.*)?$/, (route) => route.fulfill({ json: WARNED }))
  await page.addInitScript((chosen) => localStorage.setItem("ponos-language", chosen), language)
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await expect(page.getByTestId("health-pill")).toBeVisible()
  await expect(page.locator('[data-slot="runner-pause"]')).toBeVisible()
}

for (const language of ["en", "fr"]) {
  for (const width of WIDTHS) {
    test(`at ${width}px in ${language}, the runner's line holds together, menu open and shut`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await open(page, language)
      expect(await faults(page), "menu as it opens").toEqual([])

      const trigger = page.locator('[data-slot="sidebar-trigger"]').filter({ visible: true })
      // A phone has a bottom bar, no menu to shut.
      if (await trigger.count()) {
        await trigger.first().click()
        await expect.poll(() => faults(page), { message: "menu toggled" }).toEqual([])
      }
    })
  }
}

test("the journal is an icon that says its name, at any width", async ({ page }) => {
  await open(page, "en")
  const link = page.locator('[data-slot="journal-link"]')
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await expect(link).toHaveAccessibleName("Journal")
    await expect(link, `text shown at ${width}px`).toHaveText("")
  }
  await link.hover()
  await expect(page.getByRole("tooltip")).toHaveText("Journal")
})
