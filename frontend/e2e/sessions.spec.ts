import { expect, test, type Page } from "@playwright/test"

/* The conversations: every one kept, found again and carried on.
 *
 * The conversation is `e2e/console.py`'s own `claude`. One console holds one
 * open session, so these tests take their turns one after another, on the
 * server the ideas page's tests have to themselves (`playwright.config.ts`).
 */

test.describe.configure({ mode: "serial" })

const FIELD = "Ask the workspace, or type >status"

async function openConsole(page: Page) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await page.getByRole("button", { name: "Open the console" }).click()
  await expect(page.getByRole("textbox", { name: FIELD })).toBeVisible()
}

async function ask(page: Page, text: string) {
  const field = page.getByRole("textbox", { name: FIELD })
  await field.fill(text)
  await field.press("Enter")
}

/* The page lays the conversations out side by side, and keeps the layout in
 * the browser: each test starts from the default one, two empty panels. */
async function openSessions(page: Page) {
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("react-resource-view:tiles:")) localStorage.removeItem(key)
  })
  await page.getByRole("link", { name: "Conversations" }).first().click()
  await expect(page.locator("[data-slot=tiles]")).toBeVisible()
}

const panel = (page: Page, index: number) => page.locator("[data-tile]").nth(index)
const rowOf = (page: Page, words: string) => page.locator("[data-tiles-row]").filter({ hasText: words })

test("a conversation is listed under Conversations, titled by its first message, and reopened in a panel", async ({ page }) => {
  await openConsole(page)
  await ask(page, "what is on the board?")
  await expect(page.getByText("Done. The board has 13 tickets.")).toBeVisible()
  await page.keyboard.press("Escape")

  await openSessions(page)
  const row = rowOf(page, "what is on the board?")
  await expect(row).toBeVisible()
  await expect(row).toContainText("Default model")

  // A click opens it in the first empty panel, where it goes on.
  await row.getByRole("button", { name: "Open what is on the board?", exact: true }).click()
  const first = panel(page, 0)
  await expect(first.getByText("Done. The board has 13 tickets.")).toBeVisible()
  const field = first.getByRole("textbox", { name: FIELD })
  await field.fill("just the count, then")
  await field.press("Enter")
  await expect(first.getByText("Resumed, and done. The board has 13 tickets.")).toBeVisible()

  // After two exchanges the light model summarises the conversation: the new title
  // reaches the open panel's header and the list without a reload.
  await expect(rowOf(page, "Counting the tickets on the board")).toHaveCount(1)
})

test("the identifier of a conversation is copied from its row and from its panel", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await openConsole(page)
  await page.keyboard.press("Escape")
  await openSessions(page)
  const row = page.locator("[data-session]").filter({ hasText: "Counting the tickets on the board" })
  const id = await row.getAttribute("data-session")
  expect(id).toMatch(/^[0-9a-f]{12}$/)

  await row.getByRole("button", { name: "Copy the identifier of this conversation" }).click()
  await page.getByRole("menuitem", { name: "Copy the identifier", exact: true }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(id)

  await rowOf(page, "Counting the tickets on the board")
    .getByRole("button", { name: "Open Counting the tickets on the board", exact: true })
    .click()
  const tile = page.locator("[data-session-tile]")
  await tile.getByRole("button", { name: "Copy the identifier of this conversation" }).click()
  await page.getByRole("menuitem", { name: "Copy a sentence to read it" }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `Read the conversation ${id} (ponos chat ${id})`
  )
})

test("two conversations side by side: each says what is typed in it, and the layout is kept", async ({ page }) => {
  await openConsole(page)
  await page.keyboard.press("Escape")
  await openSessions(page)

  // Each new conversation opens in a panel of its own.
  await page.getByRole("link", { name: "New conversation" }).click()
  await expect(page.locator("[data-session-tile]")).toHaveCount(1)
  await page.getByRole("link", { name: "New conversation" }).click()
  await expect(page.locator("[data-session-tile]")).toHaveCount(2)

  const left = panel(page, 0)
  const right = panel(page, 1)
  const field = left.getByRole("textbox", { name: FIELD })
  await field.fill("left panel only")
  await field.press("Enter")
  await expect(left.getByText("Done. The board has 13 tickets.")).toBeVisible()
  await expect(right.getByText("left panel only")).toHaveCount(0)
  await expect(right.getByText("Done. The board has 13 tickets.")).toHaveCount(0)
  await expect(right.getByRole("textbox", { name: FIELD })).toBeEnabled()

  // Dropped on a second panel, a conversation already open is not opened twice.
  const row = rowOf(page, "left panel only")
  await page.getByRole("button", { name: "Add a panel" }).click()
  await expect(page.locator("[data-tile]")).toHaveCount(3)
  await row.dragTo(panel(page, 2))
  await expect(page.getByText("This conversation is already open in another panel")).toBeVisible()
  await expect(page.locator("[data-session-tile]")).toHaveCount(2)

  // Dropped on the edge of a panel, another conversation splits it.
  const before = await page.locator("[data-tile]").count()
  // The first test's, which no panel shows.
  const other = rowOf(page, "Counting the tickets on the board")
  const box = (await right.boundingBox())!
  await other.dragTo(right, { targetPosition: { x: box.width - 8, y: box.height / 2 } })
  await expect(page.locator("[data-tile]")).toHaveCount(before + 1)
  await expect(page.locator("[data-session-tile]")).toHaveCount(3)

  await page.reload()
  await expect(page.locator("[data-tile]")).toHaveCount(before + 1)
  await expect(panel(page, 0).getByText("left panel only")).toBeVisible()
})

test("on a phone, one panel at a time behind tabs, and Chat in the bottom bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // The drawer's bubble is not drawn on a phone: the cookie, and the board.
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("react-resource-view:tiles:")) localStorage.removeItem(key)
  })
  await page.getByRole("button", { name: "Chat", exact: true }).click()
  const tabs = page.locator("[data-slot=tiles] [role=tab]")
  await expect(tabs).toHaveText(["List", "Panel 1", "Panel 2"])

  await page.locator("[data-tiles-row]").first().getByRole("button", { name: /^Open / }).first().click()
  await expect(page.locator("[data-session-tile]")).toHaveCount(1)
  await expect(page.getByRole("textbox", { name: FIELD })).toBeVisible()
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true")
})

test("the model is chosen from the conversation, and only Claude's are offered without OpenRouter", async ({ page }) => {
  await openConsole(page)
  await page.locator("[data-model-picker]").click()
  const list = page.locator("[data-model-list]")
  await expect(list.getByText("Only the Claude models, until OpenRouter is configured.")).toBeVisible()
  await expect(list.getByRole("link", { name: "Set up OpenRouter" })).toBeVisible()
  for (const name of ["Opus", "Sonnet", "Haiku", "Fable"]) await expect(list.getByText(name, { exact: true })).toBeVisible()
  await list.getByText("Haiku", { exact: true }).click()
  await expect(page.locator("[data-model-picker]")).toHaveText(/Haiku/)
  expect((await (await page.request.get("/api/chat")).json()).model).toBe("haiku")
})

test("search looks in the titles and in what was said; delete asks for the box, and closes its panel", async ({ page }) => {
  await openConsole(page)
  await page.keyboard.press("Escape")
  await openSessions(page)

  const search = page.getByPlaceholder("Search the titles and what was said")
  await search.fill("zzz-nothing")
  await expect(page.getByText("No conversation matches.")).toBeVisible()
  await search.fill("13 tickets")
  const row = page.locator("[data-session]").filter({ hasText: "Counting the tickets on the board" })
  await expect(row).toContainText("found in the conversation")

  await row.getByRole("button", { name: /^More actions/ }).click()
  await page.getByRole("menuitem", { name: "Rename" }).click()
  await page.locator("[data-session-title]").fill("The board count")
  await page.getByRole("button", { name: /^Save/ }).click()
  await search.fill("")
  const renamed = page.locator("[data-session]").filter({ hasText: "The board count" })
  await expect(renamed).toBeVisible()

  await rowOf(page, "The board count").getByRole("button", { name: "Open The board count", exact: true }).click()
  await expect(page.locator("[data-session-tile]")).toHaveCount(1)
  await renamed.getByRole("button", { name: /^More actions/ }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const confirm = page.getByRole("button", { name: "Delete the conversation" })
  await expect(confirm).toBeDisabled()
  await page.locator("[data-confirm-delete]").click()
  await confirm.click()
  await expect(renamed).toHaveCount(0)
  await expect(page.locator("[data-session-tile]")).toHaveCount(0)
})

test("a new conversation starts from the drawer, on the same model, and the old one is in the history", async ({ page }) => {
  await openConsole(page)
  await page.locator("[data-new-chat]").click()
  await page.locator("[data-model-picker]").click()
  // Under Claude: the earlier tests' conversations may have put it under « Recently used » too.
  await page.locator("[data-model-list]").getByRole("group", { name: "Claude" }).getByText("Haiku", { exact: true }).click()
  await ask(page, "first of two")
  await expect(page.getByText("Done. The board has 13 tickets.", { exact: true })).toBeVisible()

  await page.keyboard.press("Control+Shift+O")
  await expect(page.getByText("Done. The board has 13 tickets.", { exact: true })).toHaveCount(0)
  await expect(page.locator("[data-model-picker]")).toHaveText(/Haiku/)

  await page.locator("[data-talk-history]").click()
  await page.getByRole("menuitem", { name: /first of two/ }).click()
  await expect(page.getByText("Done. The board has 13 tickets.", { exact: true })).toBeVisible()

  await page.locator("[data-new-chat]").hover()
  await expect(page.getByRole("tooltip", { name: "Start a new conversation · Ctrl+Shift+O" })).toBeVisible()
})

/* The panels go down to the bottom of the page, whatever its height: react-resource-view
 * caps its tiles at 44rem, and a tall screen showed a band of nothing under them. The
 * floor is the window's, or the top of the bar along the bottom on a phone; the list on
 * the side goes as far down as the panels, and the message field sits at the foot. Each
 * size is looked at in both themes, and leaves a screenshot in the test's output. */
test("the panels reach the bottom of the window, laptop, tall screen or phone, list and field included", async ({ page }) => {
  await openConsole(page)
  // A conversation of its own: the drawer reopens the last one, whose answer is already
  // there, and an Escape pressed while the turn runs stops it instead of closing the drawer.
  // The button does not wait for the server: the field is drawn again once the new
  // conversation is there, and what was typed before went with the old one.
  const started = page.waitForResponse((response) => response.url().endsWith("/api/chat/new"))
  await page.locator("[data-new-chat]").click()
  await started
  await expect(page.getByText("Done. The board has 13 tickets.", { exact: true })).toHaveCount(0)
  await ask(page, "reach the bottom")
  await expect(page.getByText("Done. The board has 13 tickets.", { exact: true })).toBeVisible()
  await expect(page.getByText(/^answered in /)).toBeVisible()
  await page.keyboard.press("Escape")
  await openSessions(page)
  await rowOf(page, "reach the bottom").getByRole("button", { name: "Open reach the bottom", exact: true }).click()
  await expect(page.locator("[data-session-tile]")).toHaveCount(1)

  const bottom = (selector: string) => page.locator(selector).first().evaluate((node) => node.getBoundingClientRect().bottom)
  const floor = () =>
    page.evaluate(() => {
      const nav = document.querySelector("[data-slot=admin-mobile-nav]")?.getBoundingClientRect()
      return nav && nav.height > 0 ? nav.top : window.innerHeight
    })
  for (const [name, size] of [
    ["laptop", { width: 1366, height: 768 }],
    ["tall", { width: 1920, height: 1400 }],
    ["phone", { width: 390, height: 844 }],
  ] as const) {
    await page.setViewportSize(size)
    const phone = size.width < 768
    // On a phone, one panel at a time: the conversation's tab.
    if (phone) await page.locator("[data-slot=tiles] [role=tab]").filter({ hasText: "reach the bottom" }).click()
    // Between the floor and a few pixels above it: neither a band of nothing, nor under the bar.
    const gap = async () => (await floor()) - (await bottom("[data-slot=tiles]"))
    await expect.poll(async () => { const left = await gap(); return left >= -1 && left < 24 }).toBe(true)
    // The list on the side ends where the panels end.
    if (!phone)
      expect(Math.abs((await bottom("[data-slot=tiles] aside")) - (await bottom("[data-tile]")))).toBeLessThanOrEqual(1)
    // The message field stays at the foot of the panel.
    await expect(panel(page, 0).getByRole("textbox", { name: FIELD })).toBeInViewport()
    expect(await bottom("[data-session-tile] textarea")).toBeGreaterThan((await floor()) - 80)
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark")
      await page.screenshot({ path: test.info().outputPath(`conversations-${name}-${theme}.png`), animations: "disabled" })
    }
  }
})
