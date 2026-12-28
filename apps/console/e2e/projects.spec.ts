import { expect, test, type Page } from "@playwright/test"

/* A project in the list is a link to its page, the whole card of it.
 *
 * It was a name to click on a card most of which did nothing, and a button
 * under it to open the page. What is tested is the way a user goes: a click
 * anywhere on the card, a middle click for a tab, Tab then Enter — and, from
 * the page, its settings, a field changed, Save.
 */

const LIST = "/?view=console/projects/list&variant=cards"

async function open(page: Page, path = LIST) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto(path)
  await expect(page.getByText("Website").first()).toBeVisible()
}

const card = (page: Page, name: string) => page.locator("[data-project-card]", { hasText: name })
const identity = (page: Page) => page.locator('[data-card="project-identity"]')
const code = (page: Page) => page.locator('[data-card="project-code"]')
const save = (card: ReturnType<typeof identity>) => card.getByRole("button", { name: "Save", exact: true })
const reportLine = (page: Page) => page.locator('[data-slot="project-report-line"]')

/** The page of a project: its address, and its name in the header. */
async function onThePageOf(page: Page, name: string) {
  await expect(page).toHaveURL(/view=console\/projects\/read/)
  await expect(page.getByRole("heading", { name })).toBeVisible()
}

async function openWebsiteSettings(page: Page) {
  await card(page, "Website").click()
  await onThePageOf(page, "Website")
  await page.getByRole("tab", { name: "Settings", exact: true }).click()
  await expect(identity(page).getByLabel("Name", { exact: true })).toHaveValue("Website")
}

test.describe("at 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("a click anywhere on a card opens the project's page", async ({ page }) => {
    await open(page)
    const box = (await card(page, "Website").boundingBox())!
    // The bottom right corner: neither the name nor the picture.
    await page.mouse.click(box.x + box.width - 12, box.y + box.height - 12)
    await onThePageOf(page, "Website")
  })

  test("a card is a real link: a middle click opens the project in a tab", async ({ page }) => {
    await open(page)
    await expect(card(page, "Website")).toHaveAttribute("href", /projects\/read/)
    const [tab] = await Promise.all([
      page.context().waitForEvent("page"),
      card(page, "Website").click({ button: "middle" }),
    ])
    await tab.waitForLoadState()
    expect(tab.url()).toMatch(/projects\/read/)
    // And the list stays where it was.
    expect(new URL(page.url()).searchParams.get("view")).toBe("console/projects/list")
  })

  test("a card is reached from the keyboard, and Enter opens it", async ({ page }) => {
    await open(page)
    await card(page, "Journal").focus()
    await expect(card(page, "Journal")).toBeFocused()
    await page.keyboard.press("Enter")
    await onThePageOf(page, "Journal")
  })

  test("a card says its kind, its repository and its tickets, and has no button under it", async ({ page }) => {
    await open(page)
    const website = card(page, "Website")
    await expect(website.getByText("Code", { exact: true })).toBeVisible()
    await expect(website.getByText("example/website")).toBeVisible()
    // No path is set: nothing is said about where the clone is.
    await expect(website.getByText("wherever the clone is")).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Open", exact: true })).toHaveCount(0)
    await expect(page.locator("[data-project-card] button, [data-project-card] a")).toHaveCount(0)
    await expect(page.getByRole("link", { name: "Open", exact: true })).toHaveCount(0)
    for (const name of ["Website", "Newsletter", "Journal"])
      await expect(card(page, name).getByText(/\d+ tickets?/)).toBeVisible()
  })

  test("“+ Ticket” on a card opens a new ticket for that project, and not the project", async ({ page }) => {
    await open(page)
    const sent: Record<string, unknown>[] = []
    await page.route("**/api/tickets", async (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      sent.push(route.request().postDataJSON())
      await route.fulfill({ json: { id: "0000000000000000000000000000f0aa", title: "From a card" } })
    })
    // One with no repository too: its tickets come back as a document.
    // Named after its project, as each card has one.
    await card(page, "Journal").locator("xpath=..").getByRole("link", { name: "New ticket for Journal" }).click()
    // Over the projects, not the project's page: the address names the list, then the form.
    expect(new URL(page.url()).searchParams.get("view")).toBe("console/projects/list/tickets/create")
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("combobox", { name: "Project" })).toContainText("Journal")
    await dialog.getByLabel("Title").fill("From a card")
    await dialog.getByRole("button", { name: "Launch the ticket" }).click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]).toMatchObject({ title: "From a card", type: "" })
    expect(sent[0].project).toBeTruthy()
  })

  test("a project without a repository says it in one line, behind its own icon", async ({ page }) => {
    await open(page)
    const journal = card(page, "Journal")
    await expect(journal.getByText("Writing", { exact: true })).toBeVisible()
    await expect(journal.getByText("Produces documents")).toBeVisible()
    await expect(journal.getByText("📝")).toBeVisible()
  })

  test("the cards of a row are as tall as each other", async ({ page }) => {
    await open(page)
    const heights = await page
      .locator("[data-project-card]")
      .evaluateAll((cards) => cards.map((one) => Math.round(one.getBoundingClientRect().height)))
    // The three of the board, and « Unknown », which every board has.
    expect(heights.length).toBe(4)
    expect(new Set(heights).size).toBe(1)
  })

  test("a row of the table opens the project's page, wherever it is clicked", async ({ page }) => {
    await open(page, `${LIST}&variant=table`)
    const row = page.locator("[data-project-row]", { hasText: "Website" })
    await expect(row).toHaveAttribute("href", /projects\/read/)
    const box = (await row.boundingBox())!
    // Short of “+ Ticket” and the “…” menu, which are the two places on the row that are not the link.
    await page.mouse.click(box.x + box.width - 130, box.y + box.height / 2)
    await onThePageOf(page, "Website")
  })

  test("the old address of the form, alone or over the list, opens the settings", async ({ page }) => {
    const id = "0000000000000000000000000000cafe"
    for (const view of [`console/projects/update/${id}`, `console/projects/list/projects/update/${id}`]) {
      await open(page, `/?view=${view}`)
      await expect(page).toHaveURL(new RegExp(`view=console/projects/read/${id}&tab=settings`))
      await expect(page.getByRole("tab", { name: "Settings", exact: true })).toHaveAttribute("aria-selected", "true")
      await expect(identity(page).getByLabel("Name", { exact: true })).toHaveValue("Website")
      await expect(page.locator('[data-slot="drawer-popup"]')).toHaveCount(0)
    }
  })

  test("the settings say the short id, and copy the whole one", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    // Not in the header any more: in Settings, “The project”.
    await expect(page.locator('[data-slot="project-id"]')).toHaveCount(0)
    await page.getByRole("tab", { name: "Settings", exact: true }).click()
    const said = identity(page).locator('[data-slot="project-id"]')
    await expect(said).toHaveText(/#0000cafe/)
    await expect(page.getByText("#0000000000000000000000000000cafe")).toHaveCount(0)
    await said.getByRole("button", { name: "Copy the full id" }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("0000000000000000000000000000cafe")
  })

  test("the type, the description and the site are changed in the settings", async ({ page }) => {
    await open(page)
    await openWebsiteSettings(page)
    // Writing: nothing left to say about where its code is.
    await identity(page).getByRole("button", { name: "Writing" }).click()
    await expect(code(page)).toHaveCount(0)
    await expect(identity(page).getByText("its repository and its local folder are forgotten", { exact: false })).toBeVisible()
    await identity(page).getByRole("button", { name: "Code" }).click()
    await expect(code(page).getByLabel("GitHub repository")).toHaveValue("example/website")

    // The name is needed, and an address is a whole one.
    await identity(page).getByLabel("Name", { exact: true }).fill(" ")
    await identity(page).getByLabel("Site").fill("not an address")
    await save(identity(page)).click()
    await expect(identity(page).getByText("A project needs a name.")).toBeVisible()
    await expect(identity(page).getByText("Write the whole address, from https://.")).toBeVisible()

    await identity(page).getByLabel("Name", { exact: true }).fill("Website")
    await identity(page).getByLabel("Description").fill("What journalists download.")
    await identity(page).getByLabel("Site").fill("https://example.com")
    await save(identity(page)).click()
    await expect(save(identity(page))).toBeDisabled()

    await page.reload()
    await expect(identity(page).getByLabel("Description")).toHaveValue("What journalists download.")
    await expect(identity(page).getByLabel("Site")).toHaveValue("https://example.com")
    await expect(identity(page).getByRole("button", { name: "Code" })).toHaveAttribute("aria-pressed", "true")
  })

  test("the GitHub repository is read, opened and changed in the settings", async ({ page }) => {
    await open(page)
    await openWebsiteSettings(page)
    const field = code(page).getByLabel("GitHub repository")
    const link = code(page).getByRole("link", { name: "Open the repository" })
    await expect(field).toHaveValue("example/website")
    await expect(link).toHaveAttribute("href", "https://github.com/example/website")

    await field.fill("not a repository")
    await expect(link).toHaveCount(0)
    await save(code(page)).click()
    await expect(code(page).getByText("Write it as owner/repo, or paste the clone URL.")).toBeVisible()

    // What the "New project" window says of it as it is typed, and then the header.
    await field.fill("example/other")
    await expect(code(page).getByText("Not cloned on this machine yet: it will be at the first ticket.")).toBeVisible()
    await save(code(page)).click()
    await expect(save(code(page))).toBeDisabled()
    const header = page.locator('[data-slot="project-repository"]')
    await expect(header).toHaveText("example/other")
    await page.reload()
    await expect(field).toHaveValue("example/other")

    // Neither a repository nor a folder is a writing project, which its type says: refused.
    await field.fill("")
    await save(code(page)).click()
    await expect(code(page).getByRole("alert")).toBeVisible()

    await field.fill("example/website")
    await save(code(page)).click()
    await expect(header).toHaveText("example/website")
  })

  test("a writing project has no code card until its type says so", async ({ page }) => {
    await open(page)
    await card(page, "Journal").click()
    await onThePageOf(page, "Journal")
    await page.getByRole("tab", { name: "Settings", exact: true }).click()
    await expect(identity(page).getByRole("button", { name: "Writing" })).toHaveAttribute("aria-pressed", "true")
    await expect(code(page)).toHaveCount(0)
    await identity(page).getByRole("button", { name: "Code" }).click()
    await expect(code(page).getByLabel("GitHub repository")).toHaveValue("")
    // The type alone is not something to save: it goes with the repository.
    await expect(save(identity(page))).toBeDisabled()
    await expect(identity(page).getByText("Say where its code is in the card below", { exact: false })).toBeVisible()
  })

  test("the project of the tickets without one has no type, no code, and says it stays", async ({ page }) => {
    await open(page)
    await card(page, "Unknown").click()
    await onThePageOf(page, "Unknown")
    await page.getByRole("tab", { name: "Settings", exact: true }).click()
    await expect(identity(page).getByRole("group", { name: "Type" })).toHaveCount(0)
    await expect(code(page)).toHaveCount(0)
    const away = page.locator('[data-card="project-put-away"]')
    await expect(away).toContainText("it can be neither archived nor deleted")
    await expect(away.getByRole("button")).toHaveCount(0)
  })

  test("a new name is said by the header at once, and by the list", async ({ page }) => {
    await open(page)
    await card(page, "Newsletter").click()
    await onThePageOf(page, "Newsletter")
    await page.getByRole("tab", { name: "Settings", exact: true }).click()
    const name = identity(page).getByLabel("Name", { exact: true })
    await expect(name).toHaveValue("Newsletter")
    await name.fill("Weekly letter")
    await save(identity(page)).click()
    await expect(page.getByRole("heading", { name: "Weekly letter" })).toBeVisible()
    await page.getByRole("link", { name: "Projects", exact: true }).last().click()
    await expect(card(page, "Weekly letter")).toBeVisible()
  })
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("the header has no menu, and the settings keep to the phone's width", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await expect(page.getByRole("link", { name: "New ticket", exact: true })).toBeVisible()
    await expect(page.locator("[data-project-menu]")).toHaveCount(0)
    await page.locator('[data-slot="project-more-tab"]').click()
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click()
    await expect(page.locator('[data-card="project-self-review"]')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scroll").toBeLessThanOrEqual(390)
  })

  test("three tabs, the list by default, and the rest behind More", async ({ page }) => {
    // Journal has a ticket on the e2e board; Website must keep none, the report's empty state reads it.
    await open(page)
    await card(page, "Journal").click()
    await onThePageOf(page, "Journal")
    const bar = page.locator('[data-slot="project-tabs-phone"]')
    await expect(bar.getByRole("tab")).toHaveText(["Tickets", "Ideas"])
    await expect(bar.getByRole("button", { name: /^More/ })).toBeVisible()
    for (const control of await bar.locator("> *").all()) {
      const box = (await control.boundingBox())!
      expect(box.height, "a target a thumb is sure of").toBeGreaterThanOrEqual(44)
      expect(await control.evaluate((node) => node.scrollWidth <= node.clientWidth), "no label is cut").toBe(true)
    }
    // The list, not the board's columns, and the status within reach.
    await expect(page.locator('[data-slot="table"]').getByRole("link", { name: "Write the journal entry" })).toBeInViewport()
    await expect(page.getByRole("button", { name: /^Status/ })).toBeInViewport()
    // The columns past the status are not on a phone's list, nor the menu that shows them.
    await expect(page.locator('[data-slot="ticket-fields"]')).toBeHidden()
    await expect(page.getByRole("link", { name: "New ticket", exact: true })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scroll").toBeLessThanOrEqual(390)
    // Nothing over the ticket at work: the report's line is under the list.
    const row = (await page.locator('[data-slot="table"]').boundingBox())!
    expect((await reportLine(page).boundingBox())!.y).toBeGreaterThan(row.y)
    // Every other tab is behind More, and still has its address.
    await page.locator('[data-slot="project-more-tab"]').click()
    await expect(page.getByRole("menuitem")).toHaveText(["Schedules", "Context", "Settings"])
    await page.getByRole("menuitem", { name: "Context", exact: true }).click()
    await expect(page).toHaveURL(/tab=context/)
    await page.goto(page.url().replace("tab=context", "tab=report"))
    // Asked for by its address, the report is what is read first.
    await expect(page.locator('[data-slot="statistics-band"]')).toBeInViewport()
  })

  test("a layout picked on purpose is kept over the phone's default", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await page.getByRole("tab", { name: "Columns" }).click()
    await expect(page.locator('[data-slot="table"]')).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole("tab", { name: "Columns" })).toHaveAttribute("aria-selected", "true")
  })

  test("the phone's default stays on the project: the board you come back to keeps its columns", async ({ page }) => {
    await open(page)
    await page.goto("/?view=console/tickets/list")
    await page.locator('[data-board-tab="ready"]').click()
    await page.locator('[data-slot="ticket-project"]').filter({ hasText: "Journal", visible: true }).first().click()
    await expect(page.locator('[data-slot="table"]').getByRole("link", { name: "Write the journal entry" })).toBeVisible()
    await page.goBack()
    await expect(page.locator('[data-board-tab="ready"]')).toBeVisible()
  })
})

test.describe("the statistics of a project", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("the page asks for its own project, folds, and keeps to the phone's width", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await reportLine(page).click()
    const band = page.locator('[data-slot="statistics-band"]')
    await expect(band.getByRole("tab", { name: "7 days" })).toHaveAttribute("aria-selected", "true")

    const asked = page.waitForRequest(
      (request) => request.url().includes("/api/statistics") && request.url().includes("project=Website")
    )
    await band.getByRole("tab", { name: "30 days" }).click()
    expect(new URL((await asked).url()).searchParams.get("project")).toBe("Website")

    // The e2e board has no ticket of this project in the period: the empty state, not zeroed charts.
    await expect(band.getByText("No ticket of this project over this period.")).toBeVisible()
    await expect(band.getByText("Created, by project", { exact: true })).toHaveCount(0)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width, "no sideways scroll").toBeLessThanOrEqual(390)

    // Folded again: one line, which says the period picked.
    await reportLine(page).click()
    await expect(band).toHaveCount(0)
    await expect(reportLine(page)).toContainText("30 days")
  })
})

test.describe("the blocks of a project", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("are folded behind Show more on its page, as on the dashboard", async ({ page }) => {
    // The e2e board has no ticket of this project: give the page figures to draw.
    await page.route("**/api/statistics*", async (route) => {
      const answer = await route.fetch()
      const figures = await answer.json()
      figures.totals = { ...figures.totals, created: 2, closed: 1 }
      await route.fulfill({ response: answer, json: figures })
    })
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await reportLine(page).click()
    const band = page.locator('[data-slot="statistics-band"]')
    const panel = band.getByText("Blocks, by cause and week", { exact: true })
    await expect(band.getByText("Activity", { exact: true })).toBeVisible()
    await expect(panel).toHaveCount(0)

    await band.getByRole("button", { name: "Show more", exact: true }).click()
    await expect(panel.first()).toBeVisible()
    await page.reload()
    await expect(band.getByRole("button", { name: "Show less", exact: true })).toBeVisible()
    await expect(panel.first()).toBeVisible()

    await band.getByRole("button", { name: "Show less", exact: true }).click()
    await expect(panel).toHaveCount(0)
  })
})

test.describe("the page of a project", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true })

  test("opens on the tickets, and the tab picked survives a reload", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await expect(tab(page, "Tickets")).toHaveAttribute("aria-selected", "true")

    await tab(page, "Context").click()
    await expect(page.getByText("The brief of Website.")).toBeVisible()
    await expect(page).toHaveURL(/tab=context/)

    await page.reload()
    await expect(tab(page, "Context")).toHaveAttribute("aria-selected", "true")
    await expect(page.getByText("The brief of Website.")).toBeVisible()

    await tab(page, "Tickets").click()
    await expect(page).toHaveURL(/tab=tickets/)
  })

  test("the old address of the context tab, tab=brief, opens it and is rewritten", async ({ page }) => {
    await open(page, "/?view=console/projects/read/0000000000000000000000000000cafe&tab=brief")
    await onThePageOf(page, "Website")
    await expect(tab(page, "Context")).toHaveAttribute("aria-selected", "true")
    await expect(page).toHaveURL(/tab=context/)
  })

  test("the brief is edited in place, saved with Ctrl+S, and guarded while unsaved", async ({ page }) => {
    await open(page, "/?view=console/projects/read/0000000000000000000000000000cafe&tab=context")
    await onThePageOf(page, "Website")
    const edit = page.getByRole("tabpanel", { name: "Context" }).getByRole("button", { name: "Edit" }).first()
    await edit.click()
    const editor = page.locator('[data-slot="project-brief-editor"]')
    await expect(editor).toBeVisible()
    const save = editor.getByRole("button", { name: "Save", exact: true })
    await expect(save).toBeDisabled()

    // Nothing changed: Escape leaves.
    await page.keyboard.press("Escape")
    await expect(editor).toBeHidden()
    await edit.click()

    // A page of its own, not a field in a form: the gutter of the block handle stays.
    await expect(editor.locator(".ProseMirror")).toHaveCSS("padding-left", "52px")
    await editor.locator(".ProseMirror").click()
    await page.keyboard.press("Control+End")
    await page.keyboard.type(" Always in French.")
    await expect(editor.getByText("Unsaved changes")).toBeVisible()

    // Leaving the tab with something typed asks first, and staying keeps it.
    await tab(page, "Tickets").click()
    await expect(page.getByRole("alertdialog")).toBeVisible()
    await page.getByRole("button", { name: "Keep editing" }).click()
    await expect(editor).toBeVisible()

    await page.keyboard.press("Control+s")
    await expect(page.getByText("The brief is saved")).toBeVisible()
    await expect(editor).toBeHidden()
    await expect(page.getByText("Always in French.")).toBeVisible()

    // And it was written to the board, not just drawn.
    await page.reload()
    await expect(page.getByText("Always in French.")).toBeVisible()
  })

  test("a ticket made from the tickets tab is in its list, for this project", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await page.getByRole("link", { name: "New ticket" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    // The project is the page's: the form comes with it settled.
    await expect(dialog.getByRole("group").filter({ hasText: "Project" }).getByRole("combobox")).toContainText("Website")
    await dialog.getByLabel("Title").fill("Fix the footer of the site")
    await dialog.getByRole("button", { name: "Launch the ticket" }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText("Fix the footer of the site").filter({ visible: true }).first()).toBeVisible()
  })

  test("the tickets are the dashboard's list, in a board and in a table, kept to the project", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    // The board is shared with the other tests: this one brings its own ticket.
    await page.getByRole("link", { name: "New ticket" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByLabel("Title").fill("Rows of the table")
    await dialog.getByRole("button", { name: "Launch the ticket" }).click()
    await expect(dialog).toBeHidden()
    const layouts = page.getByRole("tablist").filter({ hasText: "List" })
    await expect(layouts).toBeVisible()

    await layouts.getByRole("tab", { name: "List" }).click()
    const heads = page.getByRole("columnheader")
    // The id is no column of its own: it follows the title, in its cell.
    for (const name of ["Ticket", "Status", "Priority", "Type", "Cost", "Last modified"])
      await expect(heads.filter({ hasText: name }).first()).toBeVisible()
    // The address stays the project's: the layout is remembered, not navigated to.
    await expect(page).toHaveURL(/projects\/read/)

    // Nothing of another project, and the layout is the dashboard's next time.
    await expect(page.locator('[data-slot="table-row"]', { hasText: "Elsewhere" })).toHaveCount(0)
    await page.getByRole("link", { name: /^Board/ }).click()
    await expect(page).toHaveURL(/variant=table/)
  })

  test("the page takes the width the dashboard does, tickets and brief alike", async ({ page }) => {
    const content = page.locator('[data-slot="admin-content"]')
    const widthOf = async () => Math.round((await content.boundingBox())!.width)
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await expect(content).toHaveAttribute("data-full-width", "true")
    const project = await widthOf()
    await tab(page, "Context").click()
    await expect(page.getByText("The brief of Website.")).toBeVisible()
    expect(await widthOf()).toBe(project)

    await page.goto("/?view=console/tickets/list")
    await expect(content).toHaveAttribute("data-full-width", "true")
    expect(await widthOf()).toBe(project)
  })

  test("a project with no clone says so, rather than saying where a clone would be", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await tab(page, "Settings").click()
    await expect(code(page).getByText("Not cloned on this machine yet")).toBeVisible()
    await expect(page.getByText("wherever the clone is")).toHaveCount(0)
  })
})

test.describe("the settings of a project", () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  // Website rather than Newsletter: another test renames Newsletter meanwhile.
  const WEBSITE = "/?view=console/projects/read/0000000000000000000000000000cafe"
  const own = (page: Page) => page.getByRole("switch", { name: "Its own review setting" })
  const codeSwitch = (page: Page) => page.getByRole("switch", { name: "Code tickets" })
  // `open` waits for Website, which neither of these pages names.
  const go = async (page: Page, path: string) => {
    await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
    await page.goto(path)
  }

  test("follow the global switches until the project has its own, which outlive a reload", async ({ page }) => {
    await go(page, `${WEBSITE}&tab=settings`)
    await onThePageOf(page, "Website")
    await expect(page.getByRole("tab", { name: "Settings", exact: true })).toHaveAttribute("aria-selected", "true")

    // Off: the four global switches, as they stand, and the way to change them.
    await expect(own(page)).toHaveAttribute("aria-checked", "false")
    await expect(page.getByText("Off: this project follows the global settings.")).toBeVisible()
    for (const label of ["Code tickets", "Publication tickets", "Writing tickets", "External action tickets"])
      await expect(page.getByRole("switch", { name: label })).toBeDisabled()
    await expect(codeSwitch(page)).toHaveAttribute("aria-checked", "false")
    await expect(page.getByRole("link", { name: "Change them in the global settings" })).toBeVisible()
    // The same « ? » as the global card, with the same sentence behind it.
    await page.getByRole("button", { name: "More about “Code tickets”" }).click()
    await expect(page.getByText("A merge GitHub refuses leaves the ticket in review")).toBeVisible()
    await page.keyboard.press("Escape")

    // On: started from the global values, then a switch of its own.
    await own(page).click()
    await expect(own(page)).toHaveAttribute("aria-checked", "true")
    await expect(codeSwitch(page)).toBeEnabled()
    await expect(codeSwitch(page)).toHaveAttribute("aria-checked", "false")
    await codeSwitch(page).click()
    await expect(codeSwitch(page)).toHaveAttribute("aria-checked", "true")

    await page.reload()
    await expect(own(page)).toHaveAttribute("aria-checked", "true")
    await expect(codeSwitch(page)).toHaveAttribute("aria-checked", "true")

    // The global card names it, and leads back to it.
    await go(page, "/?view=console/settings/read/config/execution")
    const line = page.locator('[data-slot="own-validation"]')
    await expect(line).toContainText("A project can have its own review setting")
    await line.getByRole("link", { name: "Website" }).click()
    await onThePageOf(page, "Website")
    await expect(own(page)).toHaveAttribute("aria-checked", "true")

    // Off again: the global switch shows, and the project's is forgotten.
    await own(page).click()
    await expect(own(page)).toHaveAttribute("aria-checked", "false")
    await expect(codeSwitch(page)).toHaveAttribute("aria-checked", "false")
    await expect(codeSwitch(page)).toBeDisabled()
  })

  test("choose the browser of its external tickets, and see the sites its profile is signed in to", async ({ page }) => {
    await go(page, `${WEBSITE}&tab=settings`)
    await onThePageOf(page, "Website")
    const card = page.locator('[data-card="project-browser"]')
    const choice = card.locator('[data-slot="project-browser-choice"]')
    await expect(choice).toHaveValue("ponos")
    await expect(card.getByText("Follows the general settings.")).toBeVisible()
    await expect(card.getByText("No site yet.")).toBeVisible()

    await choice.selectOption("chrome")
    await expect(card.getByText("This project's own choice, whatever the general settings say.")).toBeVisible()
    await page.reload()
    await expect(page.locator('[data-card="project-browser"] [data-slot="project-browser-choice"]')).toHaveValue("chrome")

    // Back to the file's word: the project says nothing of its own any more.
    await page.locator('[data-card="project-browser"] [data-slot="project-browser-choice"]').selectOption("ponos")
    await expect(page.locator('[data-card="project-browser"]').getByText("Follows the general settings.")).toBeVisible()
  })

  test("declare what its diagnostics may read, and send their fix tickets straight to Ready", async ({ page }) => {
    await go(page, `${WEBSITE}&tab=settings`)
    await onThePageOf(page, "Website")
    const card = () => page.locator('[data-card="project-diagnostic"]')
    const ready = () => card().getByRole("switch", { name: "Fix tickets straight to Ready" })
    await expect(ready()).toHaveAttribute("aria-checked", "false")
    await expect(card().getByRole("button", { name: "Save" })).toBeDisabled()

    await card().getByLabel("Admin MCP servers").fill("lead-finder, umami")
    await card().getByLabel("Production addresses").fill("https://website.example")
    await card().getByRole("button", { name: "Add a host" }).click()
    await card().getByLabel("SSH address").fill("deck@steamdeck.local")
    await card().getByLabel("What it is").fill("the console")
    await card().getByRole("button", { name: "Save" }).click()
    await expect(card().getByRole("button", { name: "Save" })).toBeDisabled()

    await page.reload()
    await expect(card().getByLabel("Admin MCP servers")).toHaveValue("lead-finder, umami")
    await expect(card().getByLabel("SSH address")).toHaveValue("deck@steamdeck.local")
    await ready().click()
    await expect(ready()).toHaveAttribute("aria-checked", "true")
    await expect(card().getByText("They start as soon as the diagnostic is closed", { exact: false })).toBeVisible()
    // The switch saved with what was saved of the rest, and nothing of it lost.
    await page.reload()
    await expect(ready()).toHaveAttribute("aria-checked", "true")
    await expect(card().getByLabel("Production addresses")).toHaveValue("https://website.example")

    // An address that is not one is refused, and said.
    await card().getByLabel("Production addresses").fill("ftp://website.example")
    await card().getByRole("button", { name: "Save" }).click()
    await expect(page.getByText("is not an http or https address", { exact: false })).toBeVisible()
  })

  test("set its repository path and its vault keys without touching the TOML", async ({ page }) => {
    await go(page, `${WEBSITE}&tab=settings`)
    await onThePageOf(page, "Website")
    const path = () => code(page)
    const pathInput = () => path().getByLabel("Local folder")
    const vault = () => page.locator('[data-card="project-vault"]')
    const vaultInput = () => vault().getByRole("textbox", { name: "Keys", exact: true })

    await expect(pathInput()).toHaveValue("")
    await pathInput().fill("~/workspace/website")
    await path().getByRole("button", { name: "Save" }).click()
    await expect(path().getByRole("button", { name: "Save" })).toBeDisabled()
    await page.reload()
    await expect(pathInput()).toHaveValue("~/workspace/website")
    // One folder, on the project's page: nothing left in the settings an admin alone writes.
    const id = "0000000000000000000000000000cafe"
    expect((await (await page.request.get(`/api/projects/${id}/settings`)).json()).path.value).toBe("")
    expect((await (await page.request.get(`/api/projects/${id}`)).json()).path).toBe("~/workspace/website")

    await expect(vaultInput()).toHaveValue("")
    await vaultInput().fill("NPM_TOKEN = hermez/npm")
    await vault().getByRole("button", { name: "Save" }).click()
    await expect(vault().getByRole("button", { name: "Save" })).toBeDisabled()
    await page.reload()
    await expect(vaultInput()).toHaveValue("NPM_TOKEN = hermez/npm")

    // Both back to nothing: the project holds no word of its own any more.
    await vaultInput().fill("")
    await vault().getByRole("button", { name: "Save" }).click()
    await expect(vault().getByRole("button", { name: "Save" })).toBeDisabled()
    await pathInput().fill("")
    await path().getByRole("button", { name: "Save" }).click()
    await expect(path().getByRole("button", { name: "Save" })).toBeDisabled()
    await page.reload()
    await expect(pathInput()).toHaveValue("")
    await expect(vaultInput()).toHaveValue("")
  })
})

/* What a project is opened for, on a laptop's first screen: its tickets.
 *
 * The header is short — the mark and the name, where its tickets stand, a link
 * to the repository, "New ticket" — and the tabs lead straight to one line, the
 * list's search and the tickets. The line is the report, folded: its height is
 * kept before its figures answer, so the board does not jump, and the goals and
 * the charts are fetched once it is unfolded. */
test.describe("the first screen of a project", () => {
  test.use({ viewport: { width: 1440, height: 960 } })

  const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true })

  test("shows a ticket's title and “New ticket”, and the figures move nothing", async ({ page }) => {
    const goals: string[] = []
    page.on("request", (request) => {
      if (/goal-cards|statistics-band/.test(new URL(request.url()).pathname)) goals.push(request.url())
    })
    // The figures answer late: the line is there before them, as tall.
    let answer = () => {}
    const late = new Promise<void>((resolve) => (answer = resolve))
    await page.route("**/api/statistics*", async (route) => {
      await late
      await route.fallback()
    })
    await open(page)
    await card(page, "Journal").click()
    await onThePageOf(page, "Journal")
    const create = page.getByRole("link", { name: "New ticket", exact: true })
    await expect(create).toBeInViewport()
    // The header's button is the dashboard's dialog, the project already in its field.
    await create.click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("group").filter({ hasText: "Project" }).getByRole("combobox")).toContainText("Journal")
    await dialog.getByLabel("Title").fill("On the first screen")
    await dialog.getByRole("button", { name: "Launch the ticket" }).click()
    await expect(dialog).toBeHidden()

    // The dashboard's charts are not this page's: what is fetched from here on is.
    goals.length = 0
    // As somebody opening it later finds it. Journal rather than Website: the
    // statistics of Website are tested on a project with no ticket in the period.
    await page.reload()
    await onThePageOf(page, "Journal")
    const title = page.getByText("On the first screen").filter({ visible: true }).first()
    await expect(title).toBeInViewport()
    await expect(create).toBeInViewport()
    // Under the tabs, one line, the list's search, then the tickets: no block of figures between.
    await expect(page.locator('[data-slot="statistics-band"]')).toHaveCount(0)
    await expect(page.locator('[data-slot="project-cover"]')).toHaveCount(0)
    // Once the page has slid in: its cards are there before the end of it.
    await page.waitForFunction(() => !document.getAnimations().some((one) => one.playState === "running" && Number.isFinite(one.effect?.getComputedTiming().endTime)))
    const where = (await title.boundingBox())!.y
    const figures = page.locator('[data-slot="project-report-figures"]')
    await expect(figures).toHaveCount(0)
    answer()
    await expect(figures).toContainText("7 days")
    await expect(figures).toContainText("created")
    expect((await title.boundingBox())!.y, "the tickets do not move").toBe(where)
    expect(goals, "the goals and the charts wait for the line to be unfolded").toEqual([])
  })

  test("the report holds the figures, their periods and the export, and its address opens it", async ({ page }) => {
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await expect(tab(page, "Report")).toHaveCount(0)
    await reportLine(page).click()
    await expect(page).toHaveURL(/tab=report/)
    const band = page.locator('[data-slot="statistics-band"]')
    await expect(band.getByRole("tab", { name: "30 days" })).toBeVisible()
    await expect(band.getByRole("link", { name: "Export (CSV)" })).toHaveAttribute("href", /\/api\/spending\.csv\?.*project=Website/)
    // A reload, or the address pasted elsewhere, comes back to it.
    await page.reload()
    await expect(tab(page, "Tickets")).toHaveAttribute("aria-selected", "true")
    await expect(reportLine(page)).toHaveAttribute("aria-expanded", "true")
    await expect(band).toBeVisible()
    await reportLine(page).click()
    await expect(band).toHaveCount(0)
    await expect(page).toHaveURL(/tab=tickets/)
  })

  test("the settings hold the image and the diagnostic, and the header no menu", async ({ page }) => {
    await open(page)
    await openWebsiteSettings(page)
    await expect(page.locator("[data-project-menu]")).toHaveCount(0)

    await page.getByRole("button", { name: "Change the image" }).click()
    const pictures = page.getByRole("dialog", { name: "Change the image" })
    await expect(pictures.getByRole("tab", { name: "Cover" })).toBeVisible()
    await pictures.getByRole("button", { name: "Cancel" }).click()
    await expect(pictures).toBeHidden()

    // A diagnostic of this project: the dialog comes with both settled.
    await page.getByRole("link", { name: "Diagnose", exact: true }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("group").filter({ hasText: "Project" }).getByRole("combobox")).toContainText("Website")
    await expect(page).toHaveURL(/diagnostic/)
  })

  test("what the health checks know is wrong with it is said in its header, with its diagnosis", async ({ page }) => {
    const problem = {
      code: "projects.remote",
      group: "projects",
      state: "error",
      title: "Remote of {{project}}",
      said: "The remote of {{project}} cannot be reached.",
      params: { project: "Website" },
      cause: "No network, a repository that moved, or credentials git does not have.",
      steps: ["In the repository, run `git ls-remote origin` and fix what it prints."],
      url: "",
      evidence: "fatal: could not read from remote repository",
      notes: [],
      fix: null,
    }
    // Another project's, and a mere "cloned at its first ticket": neither is this one's problem.
    const elsewhere = { ...problem, params: { project: "Journal" } }
    const notYet = {
      ...problem,
      code: "projects.path",
      state: "warn",
      title: "Local copy of {{project}}",
      said: "No local copy of {{project}} yet: it is cloned when its first ticket starts.",
      cause: "",
      steps: [],
      evidence: "",
    }
    await page.route("**/api/health*", (route) =>
      route.fulfill({ json: { checks: [problem, elsewhere, notYet], problems: 2, checked_at: "2026-12-18T10:00:00Z" } })
    )
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    const said = page.locator('[data-slot="project-problems"]')
    await expect(said).toHaveText("1 known problem")
    await said.click()
    const list = page.locator('[data-slot="project-problems-list"]')
    await expect(list.getByText("The remote of Website cannot be reached.")).toBeVisible()
    await expect(list.getByText("Journal")).toHaveCount(0)
  })

  test("a project nothing is known to be wrong with says nothing of it", async ({ page }) => {
    await page.route("**/api/health*", (route) =>
      route.fulfill({ json: { checks: [], problems: 0, checked_at: "2026-12-18T10:00:00Z" } })
    )
    await open(page)
    await card(page, "Website").click()
    await onThePageOf(page, "Website")
    await expect(page.getByRole("link", { name: "New ticket", exact: true })).toBeVisible()
    await expect(page.locator('[data-slot="project-problems"]')).toHaveCount(0)
  })
})
