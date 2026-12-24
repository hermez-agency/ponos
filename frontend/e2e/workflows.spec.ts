import { expect, test } from "@playwright/test"

/* A workflow to its end, on a console with a daemon beside it (`console.py`,
 * mode `workflows`): « prompt → if → two prompts », the branch the if chose
 * followed and the other marked skipped, each prompt an ordinary ticket. */

test.beforeEach(async ({ page }) => {
  await page.goto("/?token=e2e")
})

test("an execution goes to its end by the branch its if chose", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/?view=console/workflows/list")
  const card = page.locator('[data-slot="workflows-item"]', { hasText: "Release notes" })
  await card.locator('[data-slot="workflow-launch"]').click()

  const run = page.locator('[data-slot="workflow-run"]')
  await expect(run).toHaveAttribute("data-status", "done", { timeout: 90_000 })
  const steps = page.locator('[data-slot="workflow-step"]')
  await expect(steps).toHaveCount(4)
  await expect(steps.filter({ hasText: "Write the post" })).toHaveAttribute("data-status", "done")
  await expect(steps.filter({ hasText: "Write the memo" })).toHaveAttribute("data-status", "skipped")
  await expect(steps.filter({ hasText: "Does the note" })).toContainText("The text announces a release.")
  // A ticket for each prompt that ran, linked; none for the one that did not.
  await expect(steps.filter({ hasText: "Draft the note" }).getByRole("link")).toBeVisible()
  await expect(steps.filter({ hasText: "Write the memo" }).getByRole("link")).toHaveCount(0)
  // The same on the graph itself.
  await expect(page.locator('[data-status="skipped"]').first()).toBeVisible()
  if (process.env.PONOS_CAPTURES) {
    await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-run.png`, fullPage: true })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-run-phone.png`, fullPage: true })
  }
})

test("a workflow is drawn, saved, refused at the launch while unfinished, and deleted", async ({ page }) => {
  await page.goto("/?view=console/workflows/list")
  await page.getByRole("link", { name: "New workflow" }).or(page.getByRole("button", { name: "New workflow" })).first().click()
  await page.getByRole("textbox", { name: "Name" }).fill("Weekly digest")
  await page.getByRole("button", { name: "Add a node: Prompt" }).click()
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-new.png`, fullPage: true })
  await page.getByRole("button", { name: "Save" }).click()

  await page.goto("/?view=console/workflows/list")
  const card = page.locator('[data-slot="workflows-item"]', { hasText: "Weekly digest" })
  // Saved unfinished, refused at the launch: its node has no text.
  await card.locator('[data-slot="workflow-launch"]').click()
  await expect(page.getByText("has no text")).toBeVisible()
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-list.png`, fullPage: true })
  await card.getByRole("button", { name: "Remove" }).or(card.getByRole("link", { name: "Remove" })).click()
  const asked = page.getByRole("dialog", { name: "Delete the workflow" })
  await asked.getByRole("button", { name: "Continue" }).click()
  await expect(card).toHaveCount(0)
})
