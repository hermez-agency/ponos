import { expect, test, type Page } from "@playwright/test"

/* The conversations: every one kept, found again and carried on.
 *
 * The conversation is `e2e/console.ts`'s own `claude`. One console holds one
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

test("an empty panel starts a conversation of its own, in that panel", async ({ page }) => {
  await openConsole(page)
  await page.keyboard.press("Escape")
  await openSessions(page)
  const created: string[] = []
  page.on("request", (request) => {
    if (request.url().endsWith("/api/chat/new")) created.push(request.url())
  })
  const start = (index: number) => panel(page, index).getByRole("button", { name: "New conversation" })

  // The second of two empty panels, not the first one a click on a row would take.
  await expect(panel(page, 1).getByText("Drop an item here")).toBeVisible()
  await start(1).dblclick()
  await expect(panel(page, 1).locator("[data-session-tile]")).toBeVisible()
  await expect(panel(page, 1)).toHaveAccessibleName("Panel 2: Untitled conversation")
  await expect(panel(page, 0).getByText("Drop an item here")).toBeVisible()
  await expect(page.locator("[data-session-tile]")).toHaveCount(1)
  expect(created).toHaveLength(1)

  // From the keyboard.
  await start(0).focus()
  await page.keyboard.press("Enter")
  await expect(panel(page, 0).locator("[data-session-tile]")).toBeVisible()
  await expect(page.locator("[data-session-tile]")).toHaveCount(2)
  expect(created).toHaveLength(2)
})

test("on a phone, an empty panel starts a conversation in its own tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("react-resource-view:tiles:")) localStorage.removeItem(key)
  })
  await page.goto("/?view=console/sessions/list")
  const tabs = page.locator("[data-slot=tiles] [role=tab]")
  await tabs.nth(2).click()
  const empty = page.locator("[data-empty-panel]")
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark")
    await page.screenshot({ path: test.info().outputPath(`empty-panel-phone-${theme}.png`), animations: "disabled" })
  }
  await empty.getByRole("button", { name: "New conversation" }).click()
  await expect(page.locator("[data-session-tile]")).toBeVisible()
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true")
  await expect(tabs).toHaveText(["List", "Panel 1", "Untitled conversation"])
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

/* -- full screen ----------------------------------------------------------- */

/** The page of the conversations with `count` new ones open in panels. */
async function openPanels(page: Page, count: number) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("react-resource-view:tiles:")) localStorage.removeItem(key)
  })
  await page.goto("/?view=console/sessions/list")
  for (let opened = 1; opened <= count; opened++) {
    await page.getByRole("link", { name: "New conversation" }).click()
    await expect(page.locator("[data-session-tile]")).toHaveCount(opened)
  }
}

const enter = (page: Page, index = 0) => panel(page, index).getByRole("button", { name: "Full screen", exact: true }).click()
const exit = (page: Page) => page.getByRole("button", { name: "Leave full screen", exact: true })
/** How many fields, links and buttons of the page can be reached outside of the panel in full screen. */
const reachable = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll("#root :is(a, button, input, textarea)")].filter(
        (one) => one.checkVisibility() && !one.closest("[inert], [data-chat-full]")
      ).length
  )
const boxOf = async (page: Page, index: number) => (await panel(page, index).boundingBox())!

test("on a phone the page's title is left to the screen readers, on a laptop it is drawn", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPanels(page, 1)
  const title = page.getByRole("heading", { name: "Conversations" })
  await expect(title).toHaveCount(1)
  const head = page.locator("[data-slot=list-header-title]")
  await expect.poll(async () => (await head.boundingBox())!.height).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(async () => (await head.boundingBox())!.height).toBeGreaterThan(20)
})

test("one panel of two goes full screen, comes back by the button, Escape and Back, and keeps its draft", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openPanels(page, 2)
  const field = panel(page, 1).getByRole("textbox", { name: FIELD })
  await field.fill("half a thought")
  await panel(page, 1).locator("input[type=file]").first().setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("kept") })
  await expect(panel(page, 1).getByText("notes.txt")).toBeVisible()
  await panel(page, 0).getByRole("textbox", { name: FIELD }).fill("the other one")
  const before = [await boxOf(page, 0), await boxOf(page, 1)]
  const address = page.url()

  const leave = [
    () => exit(page).click(),
    () => page.keyboard.press("Escape"),
    () => page.goBack(),
  ]
  for (const out of leave) {
    await enter(page, 1)
    await expect(exit(page)).toBeVisible()
    expect(await boxOf(page, 1)).toEqual({ x: 0, y: 0, width: 1440, height: 900 })
    // Nothing else is reached: neither the other panel, nor the menu, nor the search.
    expect(await reachable(page)).toBe(0)
    await expect(field).toHaveValue("half a thought")

    await out()
    await expect(exit(page)).toHaveCount(0)
    await expect.poll(async () => [await boxOf(page, 0), await boxOf(page, 1)]).toEqual(before)
    expect(page.url()).toBe(address)
    await expect(field).toHaveValue("half a thought")
    await expect(panel(page, 1).getByText("notes.txt")).toBeVisible()
    await expect(panel(page, 0).getByRole("textbox", { name: FIELD })).toHaveValue("the other one")
    expect(await reachable(page)).toBeGreaterThan(10)
    // The entry of the history is gone with it: the next way in starts from the same place.
    await expect.poll(() => page.evaluate(() => "chatFull" in (window.history.state ?? {}))).toBe(false)
  }
})

test("in full screen Escape closes the open menu first, then leaves without stopping the answer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openPanels(page, 1)
  const tile = panel(page, 0)
  const field = tile.getByRole("textbox", { name: FIELD })
  await field.fill("take it slowly in full screen")
  await field.press("Enter")
  await expect(tile.getByRole("button", { name: "Stop" })).toBeVisible()
  await enter(page)

  await tile.locator("[data-model-picker]").click()
  await expect(page.locator("[data-model-list]")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator("[data-model-list]")).toHaveCount(0)
  await expect(exit(page)).toBeVisible()

  // From the empty field, where Escape stops the answer once out of full screen.
  await field.focus()
  await page.keyboard.press("Escape")
  await expect(exit(page)).toHaveCount(0)
  await expect(tile.getByRole("button", { name: "Stop" })).toBeVisible()
  await expect(tile.getByText("stopped by you")).toHaveCount(0)
  await field.focus()
  await page.keyboard.press("Escape")
  await expect(tile.getByText("stopped by you")).toBeVisible()
})

test("on a phone, full screen covers the bars, stays above the keyboard, and Back stays on the conversation", async ({ page }) => {
  for (const size of [{ width: 360, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size)
    await openPanels(page, 1)
    const field = page.getByRole("textbox", { name: FIELD })
    await field.fill("from my phone")
    await enter(page)
    await expect(exit(page)).toBeVisible()
    expect(await boxOf(page, 0)).toEqual({ x: 0, y: 0, ...size })
    await expect(page.locator("[data-slot=admin-mobile-nav]")).toBeHidden()
    await expect(page.locator("[data-model-picker]")).toBeInViewport()

    // A keyboard makes what is seen shorter, not the window.
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport, "height", { value: 420, configurable: true })
      window.visualViewport!.dispatchEvent(new Event("resize"))
    })
    await expect.poll(async () => (await boxOf(page, 0)).height).toBe(420)
    const box = (await field.boundingBox())!
    expect(box.y + box.height).toBeLessThan(420)

    await page.goBack()
    await expect(exit(page)).toHaveCount(0)
    await expect(field).toHaveValue("from my phone")
    await expect(page.locator("[data-slot=admin-mobile-nav]")).toBeVisible()
  }
})

test("what is being read stays under the eyes, in full screen and back", async ({ page }) => {
  const start = Date.parse("2026-11-01T09:00:00Z")
  const messages = Array.from({ length: 40 }, (_, index) => ({
    id: `read-${index}`,
    role: index % 2 ? "assistant" : "user",
    parts: [{ type: "text", content: `Message ${index}. ${"A sentence long enough to wrap in a narrow panel. ".repeat(6)}` }],
    createdAt: new Date(start + index * 60_000).toISOString(),
  }))
  await page.route(/\/api\/chat\/[^/]+\/agui$/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ json: { messages, activeRun: null, interrupts: null } })
      : route.fallback()
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await openPanels(page, 2)
  const log = panel(page, 0).getByRole("log")
  await expect(log.getByText("Message 39.")).toBeInViewport()

  // At the end, it stays at the end.
  const left = () => log.evaluate((node) => node.scrollHeight - node.scrollTop - node.clientHeight)
  await enter(page)
  await expect.poll(left).toBeLessThan(2)
  await exit(page).click()
  await expect.poll(left).toBeLessThan(2)

  // Higher up, the message at the top is still the one at the top.
  const reading = () =>
    log.evaluate((node) => {
      const top = node.getBoundingClientRect().top
      return [...node.querySelectorAll("[data-slot=said]")].find((one) => one.getBoundingClientRect().bottom > top)?.textContent?.match(/Message \d+/)?.[0]
    })
  await log.getByText("Message 20.").evaluate((node) => node.scrollIntoView({ block: "start" }))
  await page.waitForTimeout(200)
  const read = await reading()
  await enter(page)
  await expect(exit(page)).toBeVisible()
  await expect.poll(reading).toBe(read)
  await exit(page).click()
  await expect(exit(page)).toHaveCount(0)
  await expect.poll(reading).toBe(read)
})
