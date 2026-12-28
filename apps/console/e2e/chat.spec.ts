import { expect, test, type Page } from "@playwright/test"

/* The conversation with the workspace: what Ponos says and does as it streams,
 * the turn kept that way, and Stop.
 *
 * The session is `e2e/console.ts`'s own `claude`, which reads a file, runs a
 * command that fails and answers — or, asked to go slowly, starts a command
 * that would run for ten minutes. One conversation for the whole server, so the
 * tests here take their turns one after another — on a server of their own
 * (the "chat" project of `playwright.config.ts`), so that no other test opens a
 * console with one of these turns still running in it. Last, what an answer
 * touched on the board: on « make-a-ticket » that `claude` writes through the
 * console's HTTP API, naming its conversation in `X-Ponos-Chat` — the server saw
 * the write, nothing is read off the words — and the ticket is a card under the
 * answer, kept with the exchange, which opens it. On « draw-a-workflow » it writes
 * through the MCP server, with the key its turn was lent.
 */

test.describe.configure({ mode: "serial" })

const FIELD = "Ask the workspace, or type >status"

async function openConsole(page: Page) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await page.getByRole("button", { name: "Open the console" }).click()
  await expect(page.getByRole("textbox", { name: FIELD })).toBeVisible()
}

async function startOver(page: Page) {
  const made = page.waitForResponse((response) => response.url().endsWith("/api/chat/new"))
  await page.getByRole("button", { name: "Start a new conversation" }).click()
  await made
  await expect(page.locator("[data-slot=said]")).toHaveCount(0)
}

/** How many times the conversation already says it — once it is drawn: read any
 * sooner, a slow machine counts none of what the tests before this one left. */
async function alreadySaid(page: Page, text: string) {
  await expect(page.locator("[data-slot=said]").first()).toBeVisible()
  return page.getByText(text).count()
}

async function ask(page: Page, text: string) {
  const field = page.getByRole("textbox", { name: FIELD })
  await field.fill(text)
  await field.press("Enter")
}

test("a turn streams what Ponos says and does, then the answer, and is kept that way", async ({ page }) => {
  await openConsole(page)
  // Tried again after a failure further down, the server still holds what the first try said.
  await startOver(page)
  await ask(page, "what is on the board?")

  // Ponos at work, and what it does as it does it: each tool a card, its state on it.
  await expect(page.locator("[data-slot=working] ponos-robot")).toBeVisible()
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
  const turn = page.locator("[data-slot=said][data-role=workspace]").last()
  await expect(turn.getByText("Let me look.")).toBeVisible()
  const read = turn.locator("[data-slot=chat-tool-call]").filter({ hasText: "Reads a file" })
  await expect(read).toBeVisible()

  await expect(page.getByText("Done. The board has 13 tickets.")).toBeVisible()
  await expect(page.locator("[data-slot=working]")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
  // Signed by Ponos, with its face.
  await expect(turn).toContainText(/^\s*Ponos/)
  await expect(turn.locator("ponos-robot").first()).toBeVisible()
  // A tool that answered is done, one that failed says so — with what it answered.
  await expect(read).toHaveAttribute("data-status", "done")
  const check = turn.locator("[data-slot=chat-tool-call][data-status=error]")
  await expect(check).toHaveCount(1)
  // A step stays folded, even failed: the badge says so, the command and what it answered wait inside.
  await expect(check).toContainText("Failed")
  await expect(check.getByRole("button", { expanded: false })).toBeVisible()
  await check.getByRole("button").click()
  await expect(check).toContainText("python3 -m app.check")
  await expect(check).toContainText("boom")
  // The cost to the cent, the exact figure a hover away; the span says what it measures.
  await expect(turn.locator("[data-slot=said-footer]")).toContainText("answered in")
  await expect(turn.locator("[data-slot=said-footer]")).toContainText("$0.01")
  await expect(turn.locator("[data-slot=said-footer]").getByTitle("$0.0123")).toBeVisible()

  // Read again from the server, the conversation is drawn as it was watched.
  await page.reload()
  await page.getByRole("button", { name: "Open the console" }).click()
  const kept = page.locator("[data-slot=said][data-role=workspace]").last()
  await expect(kept.getByText("Done. The board has 13 tickets.")).toBeVisible()
  await expect(kept.locator("[data-slot=chat-tool-call]")).toHaveCount(2)
  await expect(kept.locator("[data-slot=said-footer]").getByTitle("$0.0123")).toHaveText("$0.01")
  await expect(page.locator("[data-slot=said][data-role=you]").last()).toContainText("what is on the board?")
})

test("Stop ends the turn, says so, and the conversation carries on", async ({ page }) => {
  await openConsole(page)
  // The card no longer shows `claude --resume`: the session is read where the
  // drawer reads it, and has to be the same one once Stop has come and gone.
  const sessionOf = async () => (await (await page.request.get("/api/chat")).json()).session_id as string
  const session = await sessionOf()
  expect(session).toBeTruthy()

  await ask(page, "take it slowly")
  const sleeping = page.locator("[data-slot=chat-tool-call][data-status=running]").filter({ hasText: "Waits ten minutes" })
  await expect(sleeping).toBeVisible({ timeout: 10_000 })
  const stop = page.getByRole("button", { name: "Stop" })
  await stop.click()
  // The double click: the second lands on a button already stopping, or gone.
  await stop.click({ timeout: 1_000 }).catch(() => {})

  await expect(page.getByText("stopped by you")).toBeVisible()
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: FIELD })).toBeFocused()
  // The command it was in is not left running on the page.
  const stopped = page.locator("[data-slot=said][data-role=stopped]").last()
  await expect(stopped.locator("[data-slot=chat-tool-call]").filter({ hasText: "Waits ten minutes" })).toHaveAttribute(
    "data-status",
    "error"
  )

  await ask(page, "just the count, then")
  await expect(page.getByText("Resumed, and done. The board has 13 tickets.")).toBeVisible()
  expect(await sessionOf()).toBe(session)
})

test("Escape from the empty field stops the turn, and leaves the drawer open", async ({ page }) => {
  await openConsole(page)
  const stopped = await alreadySaid(page, "stopped by you")
  await ask(page, "slowly, please")
  await expect(
    page.locator("[data-slot=chat-tool-call][data-status=running]").filter({ hasText: "Waits ten minutes" })
  ).toBeVisible({ timeout: 10_000 })
  const field = page.getByRole("textbox", { name: FIELD })
  await field.focus()
  await field.press("Escape")
  await expect(page.getByText("stopped by you")).toHaveCount(stopped + 1)
  await expect(field).toBeVisible()
})

test("messages sent while Ponos answers wait, then are sent in order", async ({ page }) => {
  await openConsole(page)
  const field = page.getByRole("textbox", { name: FIELD })
  const answered = await alreadySaid(page, "Resumed, and done. The board has 13 tickets.")
  await ask(page, "hold-the-line")
  // Stop stays, and so does the arrow: the field is never locked.
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
  await expect(field).toBeEnabled()

  await ask(page, "first addition")
  await ask(page, "second addition")
  const waiting = page.locator("[data-slot=queued]")
  await expect(waiting).toHaveCount(2)
  await expect(waiting.first()).toContainText("first addition")
  await expect(waiting.last()).toContainText("second addition")
  await expect(waiting.first()).toContainText("waiting")
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()

  // A waiting message can be changed, and taken back; the page knows it from the server.
  await waiting.last().getByRole("button", { name: "Edit the waiting message" }).click()
  const edit = waiting.last().getByRole("textbox", { name: "Edit the waiting message" })
  await edit.fill("second addition, reworded")
  await edit.press("Enter")
  await expect(waiting.last()).toContainText("second addition, reworded")
  await page.reload()
  await page.getByRole("button", { name: "Open the console" }).click()
  await expect(waiting).toHaveCount(2)
  await expect(waiting.last()).toContainText("second addition, reworded")

  // Both are sent once the turn is over, one after the other, and both answered —
  // after the turn they waited for, which answers too.
  await expect(waiting).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByText("Resumed, and done. The board has 13 tickets.")).toHaveCount(answered + 3, {
    timeout: 30_000,
  })
  const mine = page.locator("[data-slot=said][data-role=you]")
  const texts = await mine.allInnerTexts()
  const sent = texts.filter((text) => /addition/.test(text))
  expect(sent[sent.length - 2]).toContain("first addition")
  expect(sent[sent.length - 1]).toContain("second addition, reworded")
})

test("Stop keeps the waiting messages: they are sent, or thrown away", async ({ page }) => {
  await openConsole(page)
  await ask(page, "take it slowly")
  await expect(
    page.locator("[data-slot=chat-tool-call][data-status=running]").filter({ hasText: "Waits ten minutes" })
  ).toBeVisible({ timeout: 10_000 })
  await ask(page, "kept after the stop")
  const waiting = page.locator("[data-slot=queued]")
  await expect(waiting).toHaveCount(1)
  const stopped = await alreadySaid(page, "stopped by you")
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(page.getByText("stopped by you")).toHaveCount(stopped + 1)

  // Nothing went on its own; the choice is offered, and another tab sees it too.
  const held = page.locator("[data-slot=queue-held]")
  await expect(held).toContainText("1 message is waiting")
  await expect(waiting).toHaveCount(1)
  const fresh = await (await page.request.get("/api/chat")).json()
  expect(fresh.held).toBe(true)
  expect(fresh.queue.map((item: { text: string }) => item.text)).toEqual(["kept after the stop"])

  await held.getByRole("button", { name: "Send" }).click()
  await expect(waiting).toHaveCount(0)
  await expect(page.getByText("Resumed, and done. The board has 13 tickets.").last()).toBeVisible()

  // And thrown away, the other way.
  await ask(page, "take it slowly again")
  await expect(
    page.locator("[data-slot=chat-tool-call][data-status=running]").filter({ hasText: "Waits ten minutes" })
  ).toBeVisible({ timeout: 10_000 })
  await ask(page, "never sent")
  await expect(waiting).toHaveCount(1)
  await page.getByRole("button", { name: "Stop" }).click()
  await held.getByRole("button", { name: "Discard" }).click()
  // Asked first: what is thrown away cannot be brought back.
  const confirm = page.getByRole("alertdialog")
  await expect(confirm).toContainText("Throw the waiting message away?")
  await expect(waiting).toHaveCount(1)
  await confirm.getByRole("button", { name: /Discard/ }).click()
  await expect(page.getByText("Messages discarded")).toBeVisible()
  await expect(waiting).toHaveCount(0)
  await expect(held).toHaveCount(0)
  await expect(page.getByText("never sent")).toHaveCount(0)
})

test("two conversations answer at once, and Stop reaches only its own", async ({ page }) => {
  await openConsole(page)
  const sleeping = page.locator("[data-slot=chat-tool-call][data-status=running]").filter({ hasText: "Waits ten minutes" })
  const stop = page.getByRole("button", { name: "Stop" })
  const history = page.locator("[data-talk-history]")
  const goTo = async (title: string) => {
    await history.click()
    await page.getByRole("menuitem").filter({ hasText: title }).click()
    await expect(page.locator("[data-slot=said][data-role=you]").first()).toContainText(title)
  }

  // A is answering…
  await startOver(page)
  await ask(page, "slowly alpha")
  await expect(sleeping).toBeVisible({ timeout: 10_000 })

  // …and B is started beside it: a new conversation is never refused for A's turn.
  await startOver(page)
  await ask(page, "slowly bravo")
  await expect(sleeping).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText(/a turn is in flight/)).toHaveCount(0)

  const busy = async () =>
    ((await (await page.request.get("/api/chat/sessions")).json()).sessions as { title: string; busy: boolean }[])
      .filter((session) => session.busy)
      .map((session) => session.title)
      .sort()
  expect(await busy()).toEqual(["slowly alpha", "slowly bravo"])

  // The list says which are answering; A, caught up where it went on without us.
  await history.click()
  await expect(page.locator("[data-session-flag=busy]")).toHaveCount(1)
  await page.getByRole("menuitem").filter({ hasText: "slowly alpha" }).click()
  await expect(page.locator("[data-slot=said][data-role=you]").first()).toContainText("slowly alpha")
  await expect(sleeping).toBeVisible()
  await expect(stop).toBeVisible()

  // Stop on A leaves B running.
  await stop.click()
  await expect(page.getByText("stopped by you")).toBeVisible()
  await expect(stop).toHaveCount(0)
  expect(await busy()).toEqual(["slowly bravo"])
  await goTo("slowly bravo")
  await expect(sleeping).toBeVisible()
  await expect(stop).toBeVisible()
  await stop.click()
  await expect(page.getByText("stopped by you")).toBeVisible()
  await expect(stop).toHaveCount(0)
  expect(await busy()).toEqual([])

  // Both answer: each resumes its own session.
  await ask(page, "just the count, bravo")
  await expect(page.getByText("Resumed, and done. The board has 13 tickets.")).toBeVisible()
  await goTo("slowly alpha")
  await ask(page, "just the count, alpha")
  await expect(page.getByText("Resumed, and done. The board has 13 tickets.")).toBeVisible()
})

test("a command runs while a turn answers", async ({ page }) => {
  await openConsole(page)
  await ask(page, "slowly, then a command")
  await expect(
    page.locator("[data-slot=chat-tool-call][data-status=running]").filter({ hasText: "Waits ten minutes" })
  ).toBeVisible({ timeout: 10_000 })
  await ask(page, ">status")
  await expect(page.getByText("ponos status")).toBeVisible()
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
})

test("a ticket the assistant created is a card under its answer, which opens it", async ({ page }) => {
  await openConsole(page)
  await startOver(page)
  await ask(page, "make-a-ticket for me")
  await expect(page.getByText("Done. I created the ticket.")).toBeVisible({ timeout: 20_000 })

  const answer = page.locator("[data-slot=said][data-role=workspace]").last()
  const card = answer.locator("[data-slot=touched-card]")
  await expect(card).toHaveCount(1)
  await expect(card).toContainText("Written by the assistant")
  await expect(card).toContainText(/[A-Z]+-\d+/)
  await expect(card.locator("[data-slot=touched-action]")).toHaveText("created")

  // Kept with the exchange: the conversation read again from the server shows it.
  await page.reload()
  await page.getByRole("button", { name: "Open the console" }).click()
  const kept = page.locator("[data-slot=said][data-role=workspace]").last().locator("[data-slot=touched-card]")
  await expect(kept).toHaveCount(1)

  // It opens the ticket it names.
  await kept.click()
  await expect(page).toHaveURL(/tickets/)
  await expect(page.getByText("Written by the assistant").first()).toBeVisible()
})

test("a workflow the assistant wrote is a card under its answer, and opens on a graph whose nodes are apart", async ({ page }) => {
  await openConsole(page)
  await startOver(page)
  await ask(page, "draw-a-workflow for me")
  await expect(page.getByText("Done. I drew the workflow.")).toBeVisible({ timeout: 20_000 })
  const card = page.locator("[data-slot=said][data-role=workspace]").last().locator("[data-slot=touched-card]")
  await expect(card).toHaveCount(1)
  await expect(card).toContainText("Workflow")
  await expect(card).toContainText("Drawn by the assistant")
  await expect(card.locator("[data-slot=touched-action]")).toHaveText("created")
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-card.png` })

  await card.click()
  await expect(page).toHaveURL(/workflows/)
  const nodes = page.locator("[data-node-id]")
  await expect(nodes).toHaveCount(7)
  const boxes = await nodes.evaluateAll((found) => found.map((node) => node.getBoundingClientRect().toJSON() as DOMRect))
  const over = boxes.flatMap((one, at) =>
    boxes.slice(at + 1).filter((other) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom)
  )
  expect(over).toEqual([])
  // Nothing to correct before it is launched.
  await expect(page.locator('[data-slot="workflow-launch"]').first()).toBeEnabled()
  if (process.env.PONOS_CAPTURES) {
    await page.reload()
    await expect(nodes).toHaveCount(7)
    await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/workflow-from-mcp.png`, fullPage: true })
  }
})

test("a failed turn is tried again, its answer copied, then made a ticket", async ({ page }) => {
  // What is written, not what a shared clipboard holds: other tests run in parallel.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) },
    })
  })
  await openConsole(page)
  await startOver(page)
  await ask(page, "fail-once, then count")

  // The turn that went wrong says why, and offers to send the same message again.
  const failed = page.locator("[data-slot=said][data-role=error]").last()
  await expect(failed.getByRole("alert")).toContainText("The model is overloaded.", { timeout: 20_000 })
  await failed.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByText("Done. The board has 13 tickets.")).toBeVisible({ timeout: 20_000 })
  // The failed exchange is replaced, not followed: one message of yours, one answer.
  await expect(page.locator("[data-slot=said][data-role=error]")).toHaveCount(0)
  await expect(page.locator("[data-slot=said][data-role=you]")).toHaveCount(1)
  await expect(page.locator("[data-slot=said][data-role=workspace]")).toHaveCount(1)

  // Copied as its Markdown, with a tick that says so.
  const answer = page.locator("[data-slot=said][data-role=workspace]").last()
  await answer.hover()
  await answer.getByRole("button", { name: "Copy the message" }).click()
  await expect(answer.getByRole("button", { name: "Copied" })).toBeVisible()
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
  expect(copied).toContain("Done. The board has 13 tickets.")
  expect(copied).not.toContain("python3 -m app.check")

  // Made a ticket: the new ticket opens filled — its title, the answer and the way back to the conversation.
  await answer.getByRole("button", { name: "Make a ticket of this answer" }).click()
  await expect(page.getByRole("heading", { name: "New ticket" })).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Let me look")
  const back = page.getByRole("link", { name: "From the conversation “fail-once, then count”" })
  await expect(back).toHaveAttribute("href", /\/\?chat=[0-9a-f]{12}$/)
  await expect(page.getByText("Done. The board has 13 tickets.").last()).toBeVisible()

  // The link opens the conversation it came from.
  await page.goto((await back.getAttribute("href")) ?? "/")
  await expect(page.locator("[data-slot=said][data-role=workspace]").last()).toContainText("Done. The board has 13 tickets.")
  await expect(page).not.toHaveURL(/chat=/)
})

test("keys as fast as the browser takes them are all kept, without a React error", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  await openConsole(page)
  const field = page.getByRole("textbox", { name: FIELD })
  const typed = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".repeat(4)

  await field.pressSequentially(typed)

  await expect(field).toHaveValue(typed)
  expect(errors).toEqual([])
})
