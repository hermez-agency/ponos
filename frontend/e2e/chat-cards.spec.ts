import { expect, test, type Page } from "@playwright/test"

/* What an answer touched on the board is drawn under it as a card — one for the
 * ticket the assistant created, which opens that ticket, and kept with the
 * exchange.
 *
 * The assistant is `e2e/console.py`'s own `claude`, which on « make-a-ticket »
 * writes through the console's HTTP API, naming its conversation in
 * `X-Ponos-Chat`: the server saw the write, nothing is read off the words. On
 * the chat's server, one conversation at a time, as `chat.spec.ts` is. */

test.describe.configure({ mode: "serial" })

const FIELD = "Ask the workspace, or type >status"

test("a ticket the assistant created is a card under its answer, which opens it", async ({ page }: { page: Page }) => {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await page.getByRole("button", { name: "Open the console" }).click()
  const made = page.waitForResponse((response) => response.url().endsWith("/api/chat/new"))
  await page.getByRole("button", { name: "Start a new conversation" }).click()
  await made

  const field = page.getByRole("textbox", { name: FIELD })
  await field.fill("make-a-ticket for me")
  await field.press("Enter")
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
