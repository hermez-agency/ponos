import { expect, test } from "@playwright/test"

/* The version at the top right, the day a newer one is waiting.
 *
 * `e2e/console.py` leaves a check behind that found a commit newer than this
 * checkout, so the badge offers it. What is tested stops at the dialog: the
 * update itself is `web/upgrade.py`'s, held by `tests/run.py` — and clicking
 * it here would point `git reset` at the checkout running the tests.
 */

test.use({ viewport: { width: 1440, height: 900 } })

test("a newer version turns the version into a button that asks before updating", async ({ page }) => {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")

  const badge = page.getByRole("button", { name: /→ ffffffff, click to update/ })
  await expect(badge).toBeVisible()
  await expect(badge).toContainText("Update")
  // How many commits behind, and — on hover — which.
  await expect(badge).toContainText("2")
  await badge.hover()
  await expect(page.getByRole("tooltip", { name: /A second change/ })).toContainText("A first change")
  await page.mouse.move(0, 0)

  // The version beside it names the commit it runs.
  const version = page.getByText(/^v\d+\.\d+\.\d+\+[0-9a-f]{7,}$/)
  await expect(version).toBeVisible()
  await version.hover()
  await expect(page.getByRole("tooltip", { name: /^[0-9a-f]{40} / })).toBeVisible()
  await page.mouse.move(0, 0)

  await badge.click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("heading", { name: "Update Ponos" })).toBeVisible()
  await expect(dialog).toContainText("→ ffffffff")
  if (process.env.PONOS_E2E_CONSOLE === "python") {
    await expect(dialog.getByRole("button", { name: "Update now" })).toBeVisible()
    // Asking is all a click does: cancelled, nothing has started.
    await dialog.getByRole("button", { name: "Cancel" }).click()
  } else {
    // A checkout is no installation the rewritten Ponos replaces: it says what to type instead.
    await expect(dialog).toContainText("ponos update")
    await expect(dialog.getByRole("button", { name: "Update now" })).toBeHidden()
    await dialog.getByRole("button", { name: "Close" }).last().click()
  }
  await expect(dialog).toBeHidden()
  await expect(badge).toBeVisible()
})
