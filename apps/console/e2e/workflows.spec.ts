import { expect, test, type Page } from "@playwright/test"

/* A workflow to its end, on a console with a daemon beside it (`console.ts`,
 * mode `workflows`): « prompt → if → two prompts », the branch the if chose
 * followed and the other marked skipped, each prompt an ordinary ticket. */

test.beforeEach(async ({ page }) => {
  await page.goto("/?token=e2e")
})

/** From the list, a new workflow begun from nothing, or from a model by its id. */
async function begin(page: Page, start: string) {
  await page.getByRole("link", { name: "New workflow" }).or(page.getByRole("button", { name: "New workflow" })).first().click()
  await page.locator(`[data-start="${start}"]`).click()
}

test("an execution goes to its end by the branch its if chose", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/?view=console/workflows/list")
  const card = page.locator('[data-slot="workflows-item"]', { hasText: "Release notes" })
  await card.locator('[data-slot="workflow-launch"]').click()

  const run = page.locator('[data-slot="workflow-run"]')
  await expect(run).toHaveAttribute("data-status", "done", { timeout: 90_000 })
  // On the graph, and nowhere else: where each stands, and the way out of the if.
  const node = (id: string) => page.locator(`[data-node-id="${id}"]`)
  await expect(page.locator("[data-node-id]")).toHaveCount(4)
  await expect(node("c").locator('[data-status="done"]')).toBeVisible()
  await expect(node("d").locator('[data-status="skipped"]')).toBeVisible()
  await expect(node("b")).toContainText("→ Yes")
  await expect(node("a").locator('[data-slot="workflow-step-cost"]')).toHaveText(/\$0\.0/)
  await expect(page.locator('[data-slot="workflow-run-progress"]')).toHaveText("3 of 3 steps")
  await expect(page.locator('[data-slot="workflow-run-hand"]')).toContainText("Launched by hand")

  // A step opened: why it chose, then what a ticket was handed and gave; none for the one that did not run.
  await nodeOf(page, /Does the note/).click()
  const window = windowOf(page)
  await expect(window.locator('[data-slot="workflow-step-choice"]')).toContainText("The text announces a release.")
  await window.getByRole("button", { name: "Next node" }).click()
  await expect(window.locator('[data-slot="workflow-step-brief"]')).toContainText("Write the post.")
  await expect(window.locator('[data-slot="workflow-step-context"]')).toContainText("Draft the note")
  await expect(window.locator('[data-slot="workflow-step-result"]')).toContainText("Version 2 is out.")
  await expect(window.locator('[data-slot="workflow-step-ticket"]')).toBeVisible()
  await window.getByRole("button", { name: "Next node" }).click()
  await expect(window.locator('[data-slot="workflow-step"]')).toHaveAttribute("data-status", "skipped")
  await expect(window.locator('[data-slot="workflow-step-ticket"]')).toHaveCount(0)
  await window.press("Escape")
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
  await begin(page, "blank")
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
  await begin(page, "blank")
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
  await card.getByRole("button", { name: /^More actions/ }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const asked = page.getByRole("alertdialog", { name: "Delete “Weekly digest”?" })
  await asked.getByRole("button", { name: "Delete the workflow" }).click()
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
async function written(page: Page, name: string, more: object = {}, its: object = {}): Promise<string> {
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
  const answer = await page.request.post("/api/workflows", { headers: { "X-Ponos": "1" }, data: { name, project, nodes, edges, ...its } })
  expect(answer.ok()).toBe(true)
  return (await answer.json()).id
}

/* The list: its cards, what a new workflow starts from, and the search. */

const LIST = "/?view=console/workflows/list"
const WEBSITE = "0000000000000000000000000000f00e"
const cardOf = (page: Page, name: string) =>
  page.locator('[data-slot="workflows-item"]').filter({ has: page.getByRole("link", { name, exact: true }) })
const shown = (page: Page, path: string) => page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith(path))

test("a model is launched as it stands once its project is chosen, and goes to its end", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto(LIST)
  await begin(page, "review")
  await expect(page).toHaveURL(/&start=review$/)
  await expect(page.locator("[data-node-id]")).toHaveCount(2)
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Write, then review")
  await expect(page.locator('[data-slot="workflow-problems"]')).toHaveCount(0)
  await capture(page, "workflow-model")
  await page.getByRole("combobox").filter({ hasText: "Choose a project" }).click()
  await page.getByRole("option", { name: "Journal" }).click()
  await page.locator('[data-slot="workflow-launch"]').click()
  await expect(page.locator('[data-slot="workflow-run"]')).toHaveAttribute("data-status", "done", { timeout: 90_000 })

  // The list says it: the card has the look of the model, and its first execution.
  await page.goto(LIST)
  const card = cardOf(page, "Write, then review")
  await expect(card.locator('[data-slot="workflow-badge"] .lucide-pen-line')).toBeVisible()
  await expect(card).toContainText("A first draft, then a second look")
  await expect(card.locator('[data-slot="workflow-last-runs"] [data-status="done"]')).toHaveCount(1)
})

test("a workflow is duplicated with its settings and its icons, without its executions", async ({ page }) => {
  const its = { icon: "rocket", color: "green", description: "Said once.", project: WEBSITE }
  const id = await written(page, "The original", { icon: "star", color: "blue", effort: "high" }, its)
  await page.request.post(`/api/workflows/${id}/launch`, { headers: { "X-Ponos": "1" }, data: {} })
  await page.goto(LIST)
  await expect(cardOf(page, "The original").locator('[data-slot="workflow-last-runs"] [data-status]')).toHaveCount(1)
  await cardOf(page, "The original").getByRole("button", { name: /^More actions/ }).click()
  await expect(page.getByRole("menuitem")).toHaveCount(3)
  const answer = shown(page, `/api/workflows/${id}/duplicate`)
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  const copy = await (await answer).json()
  expect(copy).toMatchObject({ ...its, name: "The original (copy)", runs: [], schedules: [] })
  const first = await (await page.request.get(`/api/workflows/${id}`)).json()
  expect([copy.nodes, copy.edges]).toEqual([first.nodes, first.edges])
  // Opened where its name is changed.
  await expect(page).toHaveURL(new RegExp(`/update/${copy.id}$`))
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("The original (copy)")
  await page.goto(LIST)
  await expect(cardOf(page, "The original (copy)")).toContainText("Never launched")
})

test("a workflow is given its own icon, colour and line, which its card wears", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  const id = await written(page, "Without a look", {}, { project: WEBSITE })
  await page.goto(editor + id)
  await page.getByRole("button", { name: "Icon and color" }).click()
  await page.getByRole("button", { name: "Purple" }).click()
  const picker = page.locator('[data-slot="workflow-icon-picker"]')
  await picker.getByRole("searchbox", { name: "Search an icon" }).fill("rocket")
  await capture(page, "workflow-look")
  await picker.locator('[data-icon="rocket"]').click()
  await page.getByRole("textbox", { name: "Description" }).fill("Says what is out.")
  const saved = shown(page, `/api/workflows/${id}`)
  await page.getByRole("button", { name: "Save" }).click()
  expect(await (await saved).json()).toMatchObject({ icon: "rocket", color: "purple", description: "Says what is out." })
  await page.goto(LIST)
  await expect(cardOf(page, "Without a look")).toContainText("Says what is out.")
  await expect(cardOf(page, "Without a look").locator('[data-slot="workflow-badge"] .lucide-rocket')).toBeVisible()
})

test("the list is searched, and read one project at a time, in the address", async ({ page }) => {
  await written(page, "Findable by a word", {}, { project: WEBSITE, description: "Quinoa." })
  await page.goto(LIST)
  await expect(cardOf(page, "Release notes")).toBeVisible()
  await page.getByPlaceholder("Search a workflow").fill("QUINOA")
  await expect(cardOf(page, "Findable by a word")).toBeVisible()
  await expect(page.locator('[data-slot="workflows-item"]')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('[data-slot="workflows-item"]')).toHaveCount(1)
  await page.getByPlaceholder("Search a workflow").fill("quinoa and nothing else")
  await expect(page.getByText("No workflow matches")).toBeVisible()
  await page.getByRole("button", { name: "Clear the search" }).last().click()
  await expect(cardOf(page, "Release notes")).toBeVisible()
  await page.getByRole("combobox").filter({ hasText: "All projects" }).click()
  await page.getByRole("option", { name: "Website" }).click()
  await expect(cardOf(page, "Release notes")).toHaveCount(0)
  await expect(cardOf(page, "Findable by a word")).toBeVisible()
})

test("while there is no workflow, the page puts the models forward", async ({ page }) => {
  // The board of the others has some: it is the answer that is empty.
  await page.route("**/api/workflows", (route) => route.fulfill({ json: { workflows: [] } }))
  await page.goto(LIST)
  await expect(page.getByText("No workflow yet")).toBeVisible()
  await expect(page.locator("[data-start]")).toHaveCount(5)
  await page.locator('[data-start="diagnose"]').click()
  await expect(page.locator("[data-node-id]")).toHaveCount(4)
  // Back is the choice again, and nothing was written.
  await page.goBack()
  await expect(page.locator("[data-start]")).toHaveCount(5)
})

test("an execution is followed until it fails, resumed at the step that failed, and goes to its end", async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1600, height: 900 })
  // The stand-in session asks a question the first time it is sent this, and answers the second.
  const text = `Write the post. ask-once-${Date.now().toString(36)}`
  const id = await written(page, "Taken up again", { text, kind: "writing" })
  const reads: string[] = []
  page.on("request", (request) => {
    if (/\/api\/workflow-runs\/\w+$/.test(request.url())) reads.push(request.url())
  })
  await page.goto(`/?view=console/workflows/read/${id}`)
  await page.locator('[data-slot="workflow-launch"]').click()

  // Never reloaded: what follows arrives by the console's stream.
  const run = page.locator('[data-slot="workflow-run"]')
  const node = (name: string) => page.locator(`[data-node-id="${name}"]`)
  await expect(run).toHaveAttribute("data-status", "running")
  await expect(node("a").locator('[data-status="done"]')).toBeVisible({ timeout: 45_000 })
  await expect(node("c")).toContainText("Waits for your answer", { timeout: 45_000 })
  await expect(page.locator('[data-slot="workflow-run-bar"]').getByRole("status")).toHaveText("Waiting for you")
  // Nothing moves while it waits, and nothing is asked.
  const read = reads.length
  await page.waitForTimeout(4000)
  expect(reads.length).toBe(read)
  await capture(page, "execution-waits")

  await page.locator('[data-slot="workflow-run-waits"]').getByRole("button", { name: "Open the step" }).click()
  const window = windowOf(page)
  await expect(window.locator('[data-slot="workflow-step-state"]')).toContainText("It waits for your answer")
  await expect(window.locator('[data-slot="workflow-step-act"]')).toHaveAttribute("href", /&tab=discussion$/)
  await expect(window.locator('[data-slot="workflow-step-resume"]')).toHaveCount(0)

  // Its ticket is cancelled, elsewhere: the execution stops on it, before our eyes.
  const { steps } = await (await page.request.get(`/api/workflow-runs/${reads.at(-1)?.split("/").at(-1)}`)).json()
  const { ticket } = steps.find((step: { node: string }) => step.node === "c")
  const cancelled = await page.request.post(`/api/tickets/${ticket}/status`, { headers: { "X-Ponos": "1" }, data: { column: "cancelled" } })
  expect(cancelled.ok(), await cancelled.text()).toBe(true)
  await expect(run).toHaveAttribute("data-status", "failed", { timeout: 30_000 })
  await expect(window.locator('[data-slot="workflow-step-state"]')).toContainText("The execution stopped here")
  await capture(page, "execution-failed")

  await window.getByRole("button", { name: "Resume at this step" }).click()
  const asked = page.locator('[data-slot="workflow-resume"]')
  await expect(asked).toContainText("Write the post")
  await expect(asked).not.toContainText("Draft the note")
  await expect(page.locator('[data-slot="workflow-resume-warning"]')).toContainText("a message already sent is sent twice")
  const failed = page.url().replace(/&node=.*/, "")
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Resume", exact: true }).click()

  // Another execution, which kept what was done and says which it resumes.
  await expect(page).not.toHaveURL(failed)
  await expect(page.locator('[data-slot="workflow-run-from"]')).toContainText("at “Write the post”")
  await expect(node("a")).toContainText("Kept")
  await expect(node("b")).toContainText("Kept")
  await expect(run).toHaveAttribute("data-status", "done", { timeout: 60_000 })
  await expect(node("c")).not.toContainText("Kept")
  await capture(page, "execution-resumed")

  // Each leads to the other, and the failed one stays as it ended.
  await page.locator('[data-slot="workflow-run-from"]').getByRole("link").click()
  await expect(run).toHaveAttribute("data-status", "failed")
  await expect(page.locator('[data-slot="workflow-run-by"]')).toContainText("Finished")
  await page.locator('[data-slot="workflow-run-by"]').getByRole("link").click()
  await expect(run).toHaveAttribute("data-status", "done")
})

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
  // The page read stays until the editor is made, and its bar says the same.
  await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0)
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
