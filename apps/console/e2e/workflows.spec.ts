import { expect, test, type Page } from "@playwright/test"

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
  // The window is over the bar at this width: it has the button too, while there is something to save.
  await page.locator("[data-workflow-window]").getByRole("button", { name: "Save" }).click()
  const { id, nodes } = await (await saved).json()
  const chosen = { kind: "external", effort: "high", validation: "forced" }
  expect(nodes[0]).toMatchObject(chosen)

  await page.goto(`/?view=console/workflows/update/${id}`)
  const step = page.locator("[data-node-id]").getByRole("button", { name: /Invite six people/ })
  await step.focus()
  await step.press("ArrowDown")
  await step.click()
  await expect(settings.getByRole("button", { name: "Never" })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("textbox", { name: "Title" }).fill("Six invitations")
  // Undone with the rest of the graph, and done again.
  await settings.getByRole("button", { name: "Always" }).click()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(settings.getByRole("button", { name: "Never" })).toHaveAttribute("aria-pressed", "true")
  const changed = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith(`/api/workflows/${id}`))
  await page.locator("[data-workflow-window]").getByRole("button", { name: "Save" }).click()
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
  await page.locator("[data-workflow-window]").press("Escape")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.locator('[data-slot="workflow-saved"]')).toHaveText("Everything is saved")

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

/* The editor: the window of a node, its icon, the address that names it, and what is said before « Launch ». */

const editor = "/?view=console/workflows/update/"
const windowOf = (page: Page) => page.locator("[data-workflow-window]")
const nodeOf = (page: Page, name: RegExp) => page.locator("[data-node-id]").getByRole("button", { name }).first()
const capture = async (page: Page, name: string) => {
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/${name}.png` })
}

/** A workflow of the test's own, written as one from before the icons is: without any. */
async function written(page: Page, name: string, more: object = {}): Promise<string> {
  const nodes = [
    { id: "a", type: "prompt", title: "Draft the note", text: "Draft the release note.", model: "sonnet", effort: "high" },
    { id: "b", type: "if", text: "Does it announce a release?" },
    { id: "c", type: "prompt", title: "Write the post", text: "Write the post.", kind: "publication", ...more },
    { id: "d", type: "prompt", title: "Write the memo", text: "Write the memo." },
  ]
  const edges = [
    { source: "a", target: "b", output: "next" },
    { source: "b", target: "c", output: "yes" },
    { source: "b", target: "d", output: "no" },
  ]
  // In the project of the workflows already there, whose tickets the daemon beside runs.
  const project = "0000000000000000000000000000f00d"
  const answer = await page.request.post("/api/workflows", { headers: { "X-Ponos": "1" }, data: { name, project, nodes, edges } })
  expect(answer.ok()).toBe(true)
  return (await answer.json()).id
}

test("a node opens in the window beside the graph, which the address names", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  const id = await written(page, "Beside the graph")
  await page.goto(editor + id)
  await nodeOf(page, /Draft the note/).click()
  const window = windowOf(page)
  await expect(window).toHaveAttribute("role", "complementary")
  await expect(window.getByRole("textbox", { name: "Text" })).toHaveValue("Draft the release note.")
  await expect(page).toHaveURL(/&node=a$/)

  // Walked, by its buttons and by the arrows; then another node clicked beside it.
  await window.getByRole("button", { name: "Next node" }).click()
  await expect(window.getByRole("textbox", { name: "Condition" })).toHaveValue("Does it announce a release?")
  await expect(page).toHaveURL(/&node=b$/)
  await window.press("ArrowUp")
  await expect(page).toHaveURL(/&node=a$/)
  await window.getByRole("textbox", { name: "Text" }).fill("Draft it, then read it again.")
  await nodeOf(page, /Does it announce/).click()
  await expect(page).toHaveURL(/&node=b$/)
  await expect(window).toHaveCount(1)
  // What was written stays in the draft.
  await window.press("ArrowUp")
  await expect(window.getByRole("textbox", { name: "Text" })).toHaveValue("Draft it, then read it again.")

  // Escape closes it, and the node has the focus again; one step back is the page without it.
  await window.press("Escape")
  await expect(window).toHaveCount(0)
  await expect(page).not.toHaveURL(/node=/)
  await expect(nodeOf(page, /Draft the note/)).toBeFocused()
  await nodeOf(page, /Draft the note/).press("Enter")
  await expect(window).toBeVisible()
  await expect(page).toHaveURL(/&node=a$/)
  await page.goBack()
  await expect(window).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`update/${id}$`))
  await page.goForward()
  await expect(window).toBeVisible()
  await window.getByRole("button", { name: "Close" }).click()
  await expect(window).toHaveCount(0)

  // Back pressed before the page has drawn the address it just wrote is still Back.
  await page.evaluate(() => {
    const { history } = globalThis
    const push = history.pushState
    history.pushState = (...given) => {
      history.pushState = push
      push.apply(history, given)
      history.back()
      document.documentElement.dataset.wentBack = "yes"
    }
  })
  await nodeOf(page, /Draft the note/).click()
  await expect(page.locator("html")).toHaveAttribute("data-went-back", "yes")
  await expect(window).toHaveCount(0)
  await expect(page).not.toHaveURL(/node=/)

  // A link to a node that is not there is a link to the workflow.
  await page.goto(`/?view=console/workflows/read/${id}&node=gone`)
  await expect(nodeOf(page, /Draft the note/)).toBeVisible()
  await expect(page).not.toHaveURL(/node=/)
  await expect(window).toHaveCount(0)
})

test("a node is given an icon and a colour, undone, saved, and found on the node still opened", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  const id = await written(page, "Recognised")
  await page.goto(editor + id)
  await nodeOf(page, /Write the post/).click()
  const window = windowOf(page)
  const drawing = (name: string) => page.locator(`[data-node-id="c"] .lucide-${name}`)
  // Without a choice, the icon of the ticket it makes.
  await expect(drawing("megaphone")).toBeVisible()

  await window.getByRole("button", { name: "Choose an icon" }).click()
  const picker = page.locator('[data-slot="workflow-icon-picker"]')
  await picker.getByRole("searchbox", { name: "Search an icon" }).fill("fusée")
  await capture(page, "workflow-icon-search")
  await picker.locator('[data-icon="rocket"]').click()
  await expect(picker).toHaveCount(0)
  await expect(drawing("rocket")).toBeVisible()
  await window.getByRole("button", { name: "Blue" }).click()
  await expect(window.getByRole("button", { name: "Blue" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator('[data-slot="workflow-saved"]')).toHaveText("Not saved")

  // Undone one at a time, with the rest of the graph.
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(window.getByRole("button", { name: "Blue" })).toHaveAttribute("aria-pressed", "false")
  await expect(drawing("rocket")).toBeVisible()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(drawing("megaphone")).toBeVisible()
  await page.getByRole("button", { name: "Redo" }).click()
  await expect(drawing("rocket")).toBeVisible()

  // An emoji, by its English name or pasted.
  await window.getByRole("button", { name: "Next node" }).click()
  await window.getByRole("button", { name: "Choose an icon" }).click()
  await picker.getByRole("searchbox").fill("🦊")
  await picker.getByRole("searchbox").press("Enter")
  await expect(page.locator('[data-node-id="d"] [data-slot="workflow-node-badge"]')).toHaveText("🦊")

  const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith(`/api/workflows/${id}`))
  await window.getByRole("button", { name: "Save" }).click()
  const { nodes } = await (await saved).json()
  expect(nodes.map(({ icon = "", color = "" }) => [icon, color])).toEqual([["", ""], ["", ""], ["rocket", ""], ["🦊", ""]])
  await expect(page.locator('[data-slot="workflow-saved"]')).toHaveText("Everything is saved")

  await page.reload()
  await expect(window.getByRole("textbox", { name: "Title" })).toHaveValue("Write the memo")
  await expect(drawing("rocket")).toBeVisible()
  await window.getByRole("button", { name: "Close" }).click()
  await expect(page).not.toHaveURL(/node=/)

  // The server has the last word on what an icon is.
  const refused = await page.request.post(`/api/workflows/${id}`, { headers: { "X-Ponos": "1" }, data: { nodes: [{ id: "a", type: "prompt", icon: "unicorn" }], edges: [] } })
  expect(refused.status()).toBe(400)
  expect(await refused.text()).toContain("unknown icon “unicorn”")
})

test("a node is duplicated and deleted from its window", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  const id = await written(page, "Twice", { icon: "star", color: "green" })
  await page.goto(`${editor}${id}&node=c`)
  const window = windowOf(page)
  const cards = page.locator("[data-node-id]")
  await expect(cards).toHaveCount(4)
  await window.getByRole("button", { name: "Duplicate the node" }).click()
  await expect(cards).toHaveCount(5)
  // The copy is what is opened, with the look of its original.
  await expect(page).not.toHaveURL(/&node=c$/)
  await expect(page).toHaveURL(/&node=\w+$/)
  await expect(window.getByRole("textbox", { name: "Title" })).toHaveValue("Write the post")
  await expect(window.getByRole("button", { name: "Green" })).toHaveAttribute("aria-pressed", "true")
  await window.getByRole("button", { name: "Delete this node" }).click()
  await expect(window).toHaveCount(0)
  await expect(cards).toHaveCount(4)
  await expect(page).not.toHaveURL(/node=/)
})

test("what keeps a workflow from being launched is said first, and leads to its node", async ({ page }) => {
  test.setTimeout(75_000)
  await page.setViewportSize({ width: 1600, height: 900 })
  const id = await written(page, "Unfinished", { text: "", kind: "writing" })
  // Read, as it is changed: the same bar says the same.
  await page.goto(`/?view=console/workflows/read/${id}`)
  const problems = page.locator('[data-slot="workflow-problems"]')
  const launch = page.locator('[data-slot="workflow-launch"]')
  await expect(problems).toHaveText("1 problem")
  await expect(launch).toBeDisabled()
  await expect(launch).toHaveCSS("opacity", "0.5")
  await page.getByRole("link", { name: "Edit" }).click()
  await expect(problems).toHaveText("1 problem")
  // It looks it too, and stays so under the pointer, which is told why.
  await expect(launch).toBeDisabled()
  await expect(launch).toHaveCSS("opacity", "0.5")
  await expect(launch).toHaveCSS("cursor", "not-allowed")
  await expect(launch).toHaveAttribute("title", "Fix what keeps it from being launched first.")
  const idle = await launch.evaluate((button) => getComputedStyle(button).backgroundColor)
  await launch.hover()
  await page.waitForTimeout(300)
  expect(await launch.evaluate((button) => getComputedStyle(button).backgroundColor)).toBe(idle)
  await problems.click()
  await capture(page, "workflow-problems")
  await page.getByRole("button", { name: /3\. Write the post/ }).click()
  const window = windowOf(page)
  await expect(window.getByRole("textbox", { name: "Title" })).toHaveValue("Write the post")
  await window.getByRole("textbox", { name: "Text" }).fill("Write the post.")
  await expect(problems).toHaveCount(0)
  await window.press("Escape")

  // A node linked from nothing is a second start: refused too, and said in the package's words.
  await page.getByRole("button", { name: "Add a node: Prompt" }).click()
  await window.getByRole("textbox", { name: "Text" }).fill("Alone.")
  await expect(problems).toHaveText("1 problem")
  await window.getByRole("button", { name: "Delete this node" }).click()
  await expect(problems).toHaveCount(0)
  await expect(launch).toHaveCSS("opacity", "1")

  // Launched as it is on the page: saved first.
  await launch.click()
  await expect(page.locator('[data-slot="workflow-run"]')).toHaveAttribute("data-status", "done", { timeout: 45_000 })
  const kept = await (await page.request.get(`/api/workflows/${id}`)).json()
  expect(kept.nodes[2].text).toBe("Write the post.")
})

test("on a phone, a step opens in a window of the whole screen, and closes back to the list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const id = await written(page, "In the hand")
  await page.goto(editor + id)
  const steps = page.locator("[data-step]")
  await expect(steps).toHaveCount(4)
  await capture(page, "workflow-steps-phone")
  await steps.getByRole("button", { name: /Write the post/ }).click()
  const window = windowOf(page)
  await expect(window.getByRole("textbox", { name: "Title" })).toHaveValue("Write the post")
  await expect.poll(async () => (await window.boundingBox())?.width).toBe(390)
  await expect(page).toHaveURL(/&node=c$/)
  await window.getByRole("button", { name: "Choose an icon" }).click()
  await page.getByRole("searchbox").fill("rocket")
  await page.locator('[data-icon="rocket"]').click()
  await capture(page, "workflow-window-phone")
  await window.getByRole("button", { name: "Next node" }).click()
  await expect(window.getByRole("textbox", { name: "Title" })).toHaveValue("Write the memo")
  await window.getByRole("button", { name: "Close" }).click()

  await expect(window).toHaveCount(0)
  await expect(page).not.toHaveURL(/node=/)
  await expect(steps).toHaveCount(4)
  await expect(page.locator('[data-step="c"] .lucide-rocket')).toBeVisible()
  await expect(steps.getByRole("button", { name: /Write the memo/ })).toBeFocused()
  const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith(`/api/workflows/${id}`))
  await page.getByRole("button", { name: "Save" }).click()
  const answer = await saved
  expect(answer.status(), await answer.text()).toBe(200)

  // Reloaded on a node, it is opened the same way; Back closes what a link did not open.
  await page.goto(`${editor}${id}&node=c`)
  await expect(window.getByRole("textbox", { name: "Title" })).toHaveValue("Write the post")
  await window.press("Escape")
  await expect(steps).toHaveCount(4)
})
