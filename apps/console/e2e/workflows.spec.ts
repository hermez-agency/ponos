import { expect, test } from "@playwright/test"

/* A workflow to its end, on a console with a daemon beside it (`console.ts`,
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

test("a ticket launches a workflow, and each links to the other", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/?view=console/tickets/read/0000000000000000000000000000f10a")
  await page.locator('[data-slot="ticket-workflow-launch"]').click()
  await page.locator('[data-slot="ticket-workflow-dialog"]').getByRole("button", { name: /Translation/ }).click()

  const run = page.locator('[data-slot="workflow-run"]')
  await expect(run).toHaveAttribute("data-status", "done", { timeout: 90_000 })
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/run-from-ticket.png`, fullPage: true })
  await page.locator('[data-slot="workflow-run-ticket"]').getByRole("link").click()
  const listed = page.locator('[data-slot="ticket-workflow-run"]')
  await expect(listed).toContainText("Translation")
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/ticket-workflows.png` })
})

test("a recurrence is told to launch a workflow, and launches it", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/?view=console/schedules/list")
  await page.getByRole("link", { name: "New schedule" }).or(page.getByRole("button", { name: "New schedule" })).first().click()
  const form = page.locator("[data-recurrence-form]")
  await form.getByRole("textbox", { name: "Ticket title" }).fill("Weekly translation")
  await form.getByRole("button", { name: "A workflow" }).click()
  await form.getByRole("button", { name: "Translation" }).click()
  // What a ticket is born with is not asked of a workflow.
  await expect(form.getByText("What Ponos must do every time")).toHaveCount(0)
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/schedule-new.png` })
  await page.getByRole("button", { name: "Create the schedule" }).click()

  const row = page.locator("[data-schedule-item]", { hasText: "Weekly translation" })
  await row.getByRole("button", { name: "Run now" }).click()
  await page.getByRole("button", { name: "Open the execution" }).click()
  const run = page.locator('[data-slot="workflow-run"]')
  await expect(run).toHaveAttribute("data-status", "done", { timeout: 90_000 })
  await page.locator('[data-slot="workflow-run-schedule"]').getByRole("link", { name: "Weekly translation" }).click()
  await expect(page.locator("[data-schedule-page] [data-schedule-workflow]")).toHaveText("Translation")
  await expect(page.locator("[data-schedule-page] [data-schedule-last-run]").first()).toHaveAttribute("data-schedule-last-run", "done")
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/schedule-page.png`, fullPage: true })
})

test("a step is given its ticket's settings, which moving and renaming it keep", async ({ page }) => {
  await page.goto("/?view=console/workflows/list")
  await page.getByRole("link", { name: "New workflow" }).or(page.getByRole("button", { name: "New workflow" })).first().click()
  await page.getByRole("textbox", { name: "Name" }).fill("Invitations")
  await page.getByRole("button", { name: "Add a node: Prompt" }).click()
  await page.getByRole("textbox", { name: "Text" }).fill("Invite six people.")
  const settings = page.locator('[data-slot="workflow-node-settings"]')
  await settings.getByRole("button", { name: "External action" }).click()
  await settings.getByRole("combobox", { name: "Effort" }).click()
  await page.getByRole("option", { name: "High effort", exact: true }).click()
  await settings.getByRole("button", { name: "Never" }).click()
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-settings.png`, fullPage: true })
  const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/api/workflows"))
  await page.getByRole("button", { name: "Save" }).click()
  const { id, nodes } = await (await saved).json()
  const chosen = { kind: "external", effort: "high", validation: "forced" }
  expect(nodes[0]).toMatchObject(chosen)

  await page.goto(`/?view=console/workflows/update/${id}`)
  const step = page.locator("[data-node-id]").getByRole("button", { name: /Invite six people/ })
  await step.click()
  await expect(settings.getByRole("button", { name: "Never" })).toHaveAttribute("aria-pressed", "true")
  await step.press("ArrowDown")
  await page.getByRole("textbox", { name: "Title" }).fill("Six invitations")
  // Undone with the rest of the graph, and done again.
  await settings.getByRole("button", { name: "Always" }).click()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(settings.getByRole("button", { name: "Never" })).toHaveAttribute("aria-pressed", "true")
  const changed = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith(`/api/workflows/${id}`))
  await page.getByRole("button", { name: "Save" }).click()
  const [after] = (await (await changed).json()).nodes
  expect(after).toMatchObject({ ...chosen, title: "Six invitations" })
  expect(after.position.y).not.toBe(nodes[0].position.y)

  // Read, without a control to change them.
  await page.goto(`/?view=console/workflows/read/${id}`)
  await page.locator("[data-node-id]").getByRole("button", { name: /Six invitations/ }).click()
  await expect(settings).toContainText("External action")
  await expect(settings.getByRole("button")).toHaveCount(0)
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-settings-read.png`, fullPage: true })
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
