import { expect, test, type Locator, type Page } from "@playwright/test"

/* A blocked ticket's discussion, and the decision under a result, from its card and on itself.
 *
 * `e2e/console.py` writes tickets blocked on a report that names its kind of
 * stop — missing access, with two options; one whose session proposes to close
 * it as a duplicate — and one in review whose report says what to check. A
 * blocked card offers Unblock, which opens the ticket's window — one window,
 * nothing beside it — on its discussion: the question said once, in Ponos's
 * bubble, and under it the quick replies, each a click that answers and runs
 * it again. A card in review offers Decide, which opens its Result tab with the
 * decision unfolded at its foot — there is no Decide tab any more; a choice there
 * that needs words opens its field, and sending it moves the ticket and leaves
 * the instruction on it, where the next session reads it.
 */

const READ = "00000000000000000000000000b10c01"
const ACT = "00000000000000000000000000b10c02"
const CLOSE = "00000000000000000000000000b10c03"
const GIVE_UP = "00000000000000000000000000b10c04"
const PLAIN = "00000000000000000000000000b10c05"
const TYPED = "00000000000000000000000000b10c06"
const REVIEW = "00000000000000000000000000de1c01"
const LONG = "000000000000000000000000000abcde"
// Done, with a result written: the card the unfolded decision is dressed like.
const WRITTEN = "0000000000000000000000000000b0a7"

async function open(page: Page, path = "/") {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(path)
}

const ticketWindow = (page: Page) => page.locator("[data-ticket-window]")
const tab = (page: Page) => page.locator('[data-slot="ticket-decide-tab"]')
const resultTab = (page: Page) => page.locator('[data-slot="ticket-result-tab"]')
const block = (page: Page) => page.locator('[data-slot="ticket-decide-block"]')
const talkTab = (page: Page) => page.locator('[data-slot="ticket-talk-tab"]')
const panel = (page: Page) => page.locator('[data-slot="ticket-decision"]')
const question = (page: Page) => page.locator('[data-talk="question"]')
const replies = (page: Page) => page.locator('[data-slot="quick-replies"] button')

/** The card's button, clicked: the window opens, and nothing else opens. */
async function unblock(page: Page, id: string) {
  const button = page.locator(`[data-decide="${id}"]`)
  await button.scrollIntoViewIfNeeded()
  await button.click()
  await expect(ticketWindow(page)).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(1)
}

/** The same, on a blocked card: the window is on the discussion, and the question in it. */
async function answer(page: Page, id: string) {
  await unblock(page, id)
  await expect(talkTab(page)).toHaveAttribute("aria-selected", "true")
  await expect(question(page)).toBeVisible()
}

/** What an element is dressed in, as the browser drew it. */
const dress = (target: Locator) =>
  target.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      radius: style.borderRadius,
      border: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
    }
  })

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("a blocked card offers Unblock and nothing else", async ({ page }) => {
    await open(page)
    const button = page.locator(`[data-decide="${READ}"]`)
    await expect(button).toHaveText("Unblock")
    const card = page.locator("div.rounded-2xl.p-3", { has: button }).last()
    // Beside its public id, which only copies itself.
    await expect(card.getByRole("button")).toHaveText([/^T-\d+$/, "Unblock"])
    await expect(card.locator('[data-slot="block-action"]')).toHaveCount(0)
    // The cause is no badge of its own any more: the button is the only mark.
    await expect(card.locator('[data-slot="ticket-waiting"]')).toHaveCount(0)
  })

  test("Unblock opens one window on the discussion: the question once, and its quick replies", async ({ page }) => {
    await open(page)
    await answer(page, READ)
    // No tab of its own: the discussion wears the mark of a question waiting.
    await expect(tab(page)).toHaveCount(0)
    await expect(talkTab(page).locator('[data-slot="ticket-waiting-badge"]')).toBeVisible()
    // What is done, why it stops, then the question — said once, nowhere else.
    await expect(question(page)).toContainText("ticket/tailscale")
    await expect(question(page)).toContainText("I have no SSH access to the server")
    await expect(question(page).locator('[data-slot="talk-ask"]')).toHaveText("Which way do you prefer?")
    await expect(ticketWindow(page).getByText("Which way do you prefer?")).toHaveCount(1)
    // Already on the discussion: the button above it would only point at where you are.
    await expect(ticketWindow(page).locator(`[data-decide="${READ}"]`)).toHaveCount(0)
    // One reply per option, in its own words, and running it again as it is.
    await expect(replies(page)).toHaveText([
      "Give me an SSH key",
      "Install it yourself and tell me",
      "Run it again as it is",
    ])
    // One field, the composer's, and the rarer gestures behind ⋯.
    await expect(ticketWindow(page).getByRole("textbox")).toHaveCount(1)
    await expect(ticketWindow(page).getByRole("textbox", { name: "Answer Ponos or give it an instruction…" })).toBeVisible()
    // No "…" any more: what it held is in the rail, with the status.
    await expect(ticketWindow(page).locator('[data-slot="talk-menu"]')).toHaveCount(0)
    await expect(ticketWindow(page).locator('[data-slot="ticket-actions"]').getByRole("button")).toHaveText([
      "Run it again as it is",
    ])
    await expect(ticketWindow(page).locator('[data-slot="ticket-actions-end"]').getByRole("button")).toHaveText([
      "See the session",
      "Abandon the ticket",
    ])
    // The other tabs are a click away, and the button in the window's header comes back to it.
    await ticketWindow(page).locator('[data-slot="ticket-mission-tab"]').click()
    await expect(question(page)).toBeHidden()
    await ticketWindow(page).locator(`[data-decide="${READ}"]`).click()
    await expect(talkTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(question(page)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(ticketWindow(page)).toBeHidden()
  })

  test("a ticket that waits on nobody has no Decide tab, and an old Unblock address opens the discussion", async ({ page }) => {
    await open(page)
    await page.getByRole("link", { name: "A long ticket" }).click()
    await expect(ticketWindow(page).locator('[data-slot="ticket-mission-tab"]')).toBeVisible()
    await expect(tab(page)).toHaveCount(0)
    await open(page, `/?view=console/tickets/read/${LONG}&tab=unblock`)
    await expect(page.locator('[data-slot="ticket-mission-tab"]')).toBeVisible()
    await expect(tab(page)).toHaveCount(0)
    await expect(talkTab(page)).toHaveAttribute("aria-selected", "true")
  })

  test("on its page, the tab is in the address, and Unblock switches to the discussion", async ({ page }) => {
    await open(page, `/?view=console/tickets/read/${READ}&tab=unblock`)
    await expect(talkTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(question(page)).toContainText("Which way do you prefer?")
    await page.locator('[data-slot="ticket-mission-tab"]').click()
    await expect(page).toHaveURL(/[?&]tab=mission$/)
    await page.locator(`[data-decide="${READ}"]`).click()
    await expect(talkTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(page).toHaveURL(/[?&]tab=discussion$/)
  })

  test("a quick reply answers and runs it again, and the window closes on the board", async ({ page }) => {
    await open(page)
    await answer(page, ACT)
    await replies(page).filter({ hasText: "Install it yourself and tell me" }).click()
    await expect(page.getByText("“Choose the host” moved to Ready")).toBeVisible()
    // Unblocked: the window has nothing more to say, and the card is back on the board.
    await expect(ticketWindow(page)).toBeHidden()
    const said = (await (await page.request.get(`/api/tickets/${ACT}/talk`)).json()) as {
      messages: { text: string }[]
    }
    expect(said.messages[said.messages.length - 1].text).toContain("Decision: option 2, “Install it yourself and tell me”.")
  })

  test("a sentence typed under the question is its answer, and runs it again", async ({ page }) => {
    await open(page)
    await answer(page, TYPED)
    const field = ticketWindow(page).getByRole("textbox", { name: "Answer Ponos or give it an instruction…" })
    await field.fill("Use the key in 1Password.")
    await field.press("Control+Enter")
    await expect(page.getByText("“Pick the header” moved to Ready")).toBeVisible()
    await expect(ticketWindow(page)).toBeHidden()
    const said = (await (await page.request.get(`/api/tickets/${TYPED}/talk`)).json()) as {
      messages: { text: string }[]
    }
    const last = said.messages[said.messages.length - 1].text
    expect(last).toContain("Decision: an instruction.")
    expect(last).toContain("Use the key in 1Password.")
  })

  test("a proposal to close the ticket is accepted in one click, and files it as done", async ({ page }) => {
    await open(page)
    await answer(page, CLOSE)
    await expect(replies(page)).toHaveText(["Yes, close it", "No", "Run it again as it is"])
    await replies(page).filter({ hasText: "Yes, close it" }).click()
    await expect(page.getByText("“Close the duplicate” moved to Done")).toBeVisible()
    // Nothing to run: Ponos is not shown at work on it.
    await expect(ticketWindow(page).locator('[data-talk="working"]')).toHaveCount(0)
    const said = (await (await page.request.get(`/api/tickets/${CLOSE}/talk`)).json()) as {
      messages: { text: string }[]
    }
    expect(said.messages[said.messages.length - 1].text).toContain("Decision: yes, close it — moved to done.")
  })

  test("abandon is in the rail, asks first, and files the ticket as cancelled", async ({ page }) => {
    await open(page)
    await answer(page, GIVE_UP)
    await ticketWindow(page).getByRole("button", { name: "Abandon the ticket" }).click()
    const asking = page.getByRole("alertdialog")
    await expect(asking).toContainText("Abandon — move to cancelled")
    await asking.getByRole("button", { name: /^Abandon/ }).click()
    await expect(page.getByText("“Move the old backups” moved to Cancelled")).toBeVisible()
  })

  test("run it again as it is puts it back in Ready", async ({ page }) => {
    await open(page)
    await answer(page, PLAIN)
    await replies(page).filter({ hasText: "Run it again as it is" }).click()
    await expect(page.getByText("“Renew the certificate” moved to Ready")).toBeVisible()
  })

  test("a card in review says what it delivered, what to check, and how to decide", async ({ page }) => {
    await open(page)
    await unblock(page, REVIEW)
    // No tab of its own: the result, and the decision unfolded at its foot.
    await expect(tab(page)).toHaveCount(0)
    await expect(resultTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(resultTab(page).locator('[data-slot="ticket-decide-badge"]')).toBeVisible()
    await expect(block(page)).toHaveAttribute("data-state", "open")
    await expect(panel(page)).toContainText("Adds a share button under each article.")
    await expect(panel(page).getByRole("link", { name: /Pull request/ })).toHaveAttribute(
      "href",
      "https://github.com/example/website/pull/12"
    )
    await expect(panel(page).locator('[data-slot="decision-caveats"] li')).toHaveText([
      "not tried on Safari",
      "the screenshots on mobile are missing",
    ])
    for (const name of ["Validate", "Send back with an instruction", "Take the screenshots", "Reject"])
      await expect(panel(page).getByRole("button", { name, exact: true })).toBeVisible()
    // A ready-made instruction opens written out, for you to send or to change.
    await panel(page).getByRole("button", { name: "Take the screenshots", exact: true }).click()
    await expect(panel(page).getByRole("textbox")).toHaveValue(/Take the screenshots that were asked for/)
  })

  test("on the page of a ticket in review, Decide is the filled button beside its status, until the decision is open", async ({ page }) => {
    await open(page, `/?view=console/tickets/read/${REVIEW}`)
    const status = page.locator('[data-slot="ticket-status"]')
    await expect(status.locator('[data-slot="ticket-status-word"]')).toHaveText("In review")
    await expect(status).toContainText("Your decision is awaited.")
    // Four tabs, the result first and open, with the decision folded at its foot, in sight.
    await expect(page.getByRole("tablist").getByRole("tab")).toHaveText([/^Result/, "Mission", /^Discussion/, "Activity"])
    await expect(resultTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(block(page)).toHaveAttribute("data-state", "closed")
    await expect(block(page)).toBeInViewport()
    await expect(panel(page)).toHaveCount(0)
    const button = status.locator(`[data-decide="${REVIEW}"]`)
    await expect(button).toHaveAttribute("data-variant", "default")
    await button.click()
    await expect(block(page)).toHaveAttribute("data-state", "open")
    await expect(panel(page)).toBeInViewport()
    // Open already: the button would only point at where you are.
    await expect(button).toHaveCount(0)
    // An address written when Decide was a tab opens the same.
    await open(page, `/?view=console/tickets/read/${REVIEW}&tab=decide`)
    await expect(resultTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(block(page)).toHaveAttribute("data-state", "open")
    await page.screenshot({ path: "test-results/decide-desktop.png" })
  })
  for (const theme of ["light", "dark"] as const) {
    test(`the decision is dressed for its window, not for the page under it (${theme})`, async ({ page }) => {
      await page.addInitScript((chosen) => localStorage.setItem("ponos-theme", chosen), theme)
      await open(page, `/?view=console/tickets/read/${WRITTEN}`)
      const card = await dress(page.locator('[data-slot="ticket-result-body"]'))
      await open(page, `/?view=console/tickets/list/tickets/read/${REVIEW}`)
      await expect(ticketWindow(page)).toBeVisible()
      await expect(block(page)).toHaveAttribute("data-state", "closed")
      // Folded, over the result: not the page's ground, nothing read through it, and room at its sides.
      const folded = await dress(block(page))
      expect(folded.background).not.toBe((await dress(page.locator("body"))).background)
      // An alpha is written after a slash, or as a fourth number.
      expect(folded.background).not.toMatch(/\/|rgba/)
      expect(folded.padding[1]).not.toBe("0px")
      expect(folded.padding[3]).not.toBe("0px")
      // Unfolded, a card like the result's above it.
      await block(page).locator('[data-slot="ticket-decide-open"]').click()
      await expect(block(page)).toHaveAttribute("data-state", "open")
      expect(await dress(block(page))).toEqual(card)
    })
  }
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test("on the page of a ticket in review, the way to Decide is on the first screen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await open(page, `/?view=console/tickets/read/${REVIEW}`)
    const cue = page.locator(`[data-slot="ticket-status"] [data-decide="${REVIEW}"]`)
    await expect(cue).toBeInViewport({ ratio: 1 })
    // The decision, folded, held to the bottom of the screen over the result — above the phone's bar.
    await expect(tab(page)).toHaveCount(0)
    await expect(page.locator('[data-slot="ticket-result"]')).toBeVisible()
    await expect(block(page)).toHaveAttribute("data-state", "closed")
    await expect(block(page)).toBeInViewport({ ratio: 1 })
    // Once the page has settled: measured as it is still arriving, it stands under the bar.
    const bar = await page.locator("[data-slot=admin-mobile-nav]").boundingBox()
    await expect
      .poll(async () => {
        const folded = await block(page).boundingBox()
        return folded!.y + folded!.height
      })
      .toBeLessThanOrEqual(bar!.y + 1)
    await page.screenshot({ path: "test-results/decide-phone-folded.png" })
    await cue.tap()
    await expect(block(page)).toHaveAttribute("data-state", "open")
    await expect(panel(page)).toBeVisible()
    await expect(cue).toHaveCount(0)
    // A sheet along the bottom: the tabs stay in sight above it.
    await expect(resultTab(page)).toBeInViewport()
    const tabBox = await resultTab(page).boundingBox()
    const sheetBox = await block(page).boundingBox()
    expect(tabBox!.y + tabBox!.height).toBeLessThanOrEqual(sheetBox!.y)
    await page.screenshot({ path: "test-results/decide-phone-open.png" })
  })

  test("a pull request in review is decided on 375 px with its jobs and its files, without GitHub", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    // The board of the e2e has no GitHub behind it: what `gh` would have said, added to the server's answer.
    await page.route(`**/api/tickets/${REVIEW}/decision`, async (route) => {
      if (route.request().method() !== "GET") return route.continue()
      const answer = await (await route.fetch()).json()
      const url = "https://github.com/example/website/pull/12"
      await route.fulfill({
        json: {
          ...answer,
          checks: {
            state: "passed",
            link: `${url}/checks`,
            listed: [
              { name: "core (3.11)", bucket: "pass", link: `${url}/checks?1` },
              { name: "frontend", bucket: "pass", link: `${url}/checks?2` },
              { name: "image", bucket: "skipping", link: "" },
            ],
          },
          files: [
            { path: "src/components/share/share-button-under-each-article.tsx", additions: 84, deletions: 0 },
            { path: "src/lib/french.ts", additions: 3, deletions: 1 },
            { path: "CHANGELOG.md", additions: 2, deletions: 0 },
          ],
        },
      })
    })
    await open(page, `/?view=console/tickets/read/${REVIEW}`)
    await page.locator(`[data-slot="ticket-status"] [data-decide="${REVIEW}"]`).tap()
    const jobs = panel(page).locator('[data-slot="decision-checks"] li')
    await expect(jobs).toHaveCount(3)
    await expect(jobs.first()).toHaveAttribute("data-state", "passed")
    const files = panel(page).locator('[data-slot="decision-files"]')
    await expect(files.locator("li")).toHaveCount(3)
    await expect(files).toContainText("+89")
    // Nothing wider than the phone: a long path breaks, the line counts stay beside it.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await panel(page).screenshot({ path: "test-results/decide-phone.png" })
    await expect(panel(page).getByRole("button", { name: "Validate", exact: true })).toBeVisible()
  })

  test("Unblock opens the ticket's window on its discussion, the replies read in full", async ({ page }) => {
    await open(page)
    // Brought to the middle of the screen first: left at its edge, the button
    // sits under the bottom bar, or on a card not yet drawn (content-visibility).
    // The first of two: a phone's dashboard opens on what waits (`to-handle.tsx`), over the board's Blocked column.
    const unblock = page.locator(`[data-decide="${READ}"]`).first()
    await unblock.evaluate((button) => button.scrollIntoView({ block: "center" }))
    await unblock.tap()
    await expect(page.getByRole("dialog")).toHaveCount(1)
    await expect(talkTab(page)).toHaveAttribute("aria-selected", "true")
    await expect(question(page)).toContainText("Which way do you prefer?")
    // Once the window has grown in: it opens from slightly smaller. Each reply
    // is a thumb high, inside the screen, and none of its words cut.
    const reply = replies(page).first()
    await expect.poll(async () => (await reply.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(32)
    for (const one of await replies(page).all()) {
      const box = await one.boundingBox()
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
      expect(await one.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true)
    }
  })
})
