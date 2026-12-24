import { DatabaseSync } from "node:sqlite"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { expect, test, type Browser, type Page } from "@playwright/test"

/* Two people on one console: a reader, and a member.
 *
 * `e2e/console.py accounts` serves a board of its own — two tickets in review
 * and a draft — in a directory named after its port, so that what a member
 * leaves on a ticket can be read where the board keeps it. The token is the
 * admin here: it draws the invitations, from the Accounts tab of the settings
 * as a person would, and each person takes theirs in a browser of their own.
 *
 * The accounts stay on the server once made, so each test invites people of
 * its own, under addresses no other run has used.
 */

const VALIDATED = "000000000000000000000000acc0de01"
const LOOKED_AT = "000000000000000000000000acc0de02"
const DRAFT = "000000000000000000000000acc0de03"
const ACCOUNTS = "/?view=console/settings/read/config/accounts"
const page_of = (id: string) => `/?view=console/tickets/read/${id}`

const base = () => String(test.info().project.use.baseURL)

/** The admin: the token, in the cookie the address would have left. */
async function asAdmin(page: Page) {
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: base() }])
}

/** A link drawn from the Accounts tab, for `role`. */
async function draw(page: Page, role: "Reader" | "Member" | "Admin"): Promise<string> {
  await page.goto(ACCOUNTS)
  const card = page.locator('[data-card="invite"]')
  await card.locator('[data-slot="account-role"]').click()
  await page.getByRole("option", { name: role, exact: true }).click()
  await card.locator('[data-slot="invite-draw"]').click()
  const link = card.locator('[data-slot="invite-link"]')
  await expect(link).toContainText("/invite?code=")
  return (await link.textContent()) ?? ""
}

/** Somebody taking a link, in a browser of their own: signed in once the form is sent. */
async function join_(browser: Browser, link: string, name: string, email: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: base() })
  const page = await context.newPage()
  await page.goto(link)
  await page.getByLabel(/^Name$/).fill(name)
  await page.getByLabel(/^Email$/).fill(email)
  await page.getByLabel(/^Password$/).fill("long enough for this")
  await page.getByRole("button", { name: "Create my account" }).click()
  await page.waitForURL((url) => !url.pathname.startsWith("/invite"))
  return page
}

const unique = (who: string) => `${who}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`

test.use({ viewport: { width: 1440, height: 900 } })

test("a reader sees the board and the tickets, is offered nothing to change them, and is refused by the API", async ({
  page,
  browser,
}) => {
  await asAdmin(page)
  const reader = await join_(browser, await draw(page, "Reader"), "Tom", unique("tom"))

  await reader.goto("/")
  await expect(reader.locator(`[data-ticket-card="${DRAFT}"]`)).toBeVisible()
  await expect(reader.locator(`[data-ticket-card="${LOOKED_AT}"]`)).toBeVisible()
  // Nothing to write, launch, pick, move or talk with.
  await expect(reader.getByRole("link", { name: /New ticket|Nouveau ticket/ })).toHaveCount(0)
  await expect(reader.locator('[data-slot="card-select"]')).toHaveCount(0)
  await expect(reader.locator('[data-slot="column-select"]')).toHaveCount(0)
  await expect(reader.locator(`[data-decide="${LOOKED_AT}"]`)).toHaveCount(0)
  await expect(reader.getByRole("button", { name: /^Open the console/ })).toHaveCount(0)
  await expect(reader.locator('[data-ticket-card] [data-slot="block-action"]')).toHaveCount(0)

  // On a ticket in review: what it brought back, and no way to decide on it.
  await reader.goto(page_of(LOOKED_AT))
  await expect(reader.getByRole("heading", { name: "A ticket a reader looks at" })).toBeVisible()
  await expect(reader.locator('[data-slot="ticket-decide-block"]')).toHaveCount(0)
  await expect(reader.locator('[data-slot="ticket-status"]')).toContainText("Waiting for a decision.")
  await expect(reader.locator('[data-slot="ticket-status"] button')).toHaveCount(0)
  await reader.locator('[data-slot="ticket-talk-tab"]').click()
  await expect(reader.getByText("Adds a share button under each article.")).toBeVisible()
  await expect(reader.locator('[data-slot="composer"]')).toHaveCount(0)

  // Neither are the settings in its menu.
  await expect(reader.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0)

  // And the API says no all the same, whatever the page would have offered.
  for (const [path, data] of [
    [`/api/tickets/${DRAFT}/status`, { column: "ready" }],
    [`/api/tickets/${LOOKED_AT}/decision`, { key: "validate" }],
    [`/api/tickets/${LOOKED_AT}/talk`, { text: "hello" }],
    ["/api/tickets", { title: "Mine" }],
    ["/api/settings", {}],
  ] as const) {
    const refused = await reader.request.post(path, { data, headers: { "X-Ponos": "1" } })
    expect(refused.status(), path).toBe(403)
  }
  expect((await reader.request.get("/api/accounts")).status()).toBe(403)
  const me = await (await reader.request.get("/api/me")).json()
  expect(me).toMatchObject({ name: "Tom", role: "reader" })
  await reader.context().close()
})

test("a member validates a ticket in review, and the comment on it says who", async ({ page, browser }) => {
  await asAdmin(page)
  // Back in review, should a run before this one have validated it.
  const back = await page.request.post(`/api/tickets/${VALIDATED}/status`, {
    data: { column: "review" },
    headers: { "X-Ponos": "1" },
  })
  expect(back.ok()).toBe(true)
  await expect
    .poll(async () => {
      const board = await (await page.request.get("/api/board")).json()
      return board.tickets.find((ticket: { id: string }) => ticket.id === VALIDATED)?.column
    })
    .toBe("review")

  const member = await join_(browser, await draw(page, "Member"), "Léa", unique("lea"))
  // The admin's list says who joined, and as what.
  await page.goto(ACCOUNTS)
  await expect(page.locator('[data-account] >> text="Léa"').first()).toBeVisible()

  // Not the settings: those are an admin's.
  expect((await member.request.post("/api/settings", { data: {}, headers: { "X-Ponos": "1" } })).status()).toBe(403)
  // Nor the vault, not even its list.
  expect((await member.request.get("/api/vault")).status()).toBe(403)
  expect((await member.request.post("/api/vault", { data: { name: "X_TOKEN" }, headers: { "X-Ponos": "1" } })).status()).toBe(403)

  await member.goto(page_of(VALIDATED))
  await member.locator('[data-slot="ticket-decide-open"]').click()
  await member
    .locator('[data-slot="ticket-decision"]')
    .getByRole("button", { name: "Validate", exact: true })
    .click()
  await expect
    .poll(async () => {
      const board = await (await member.request.get("/api/board")).json()
      return board.tickets.find((ticket: { id: string }) => ticket.id === VALIDATED)?.column
    })
    .toBe("validated")

  // What the board keeps: the line that says where the answer came from names her.
  const port = new URL(base()).port
  const database = new DatabaseSync(join(tmpdir(), `ponos-e2e-accounts-${port}`, "state", "ponos", "ponos.db"), { readOnly: true })
  const kept = (database.prepare("SELECT text FROM ticket_comments WHERE ticket = ? ORDER BY id").all(VALIDATED) as { text: string }[])
    .map((row) => row.text)
    .join("\n")
  database.close()
  expect(kept).toContain("Answered from the console by Léa.")
  expect(kept).toContain("Decision: validated.")

  // And the ticket's own history, from the console, says it too.
  await member.goto(page_of(VALIDATED))
  // Under the journal, on Activity, with what the sessions said.
  await member.locator('[data-slot="ticket-live-tab"]').click()
  const audit = member.locator('[data-slot="ticket-audit"]')
  await expect(audit).toContainText("Léa")
  await expect(audit).toContainText("validated it")
  await member.context().close()
})

test("a member changes, diagnoses and archives a project from its settings; the rest is an admin's, and a reader has no such tab", async ({
  page,
  browser,
}) => {
  await asAdmin(page)
  const name = `Shared ${Date.now()}`
  const made = await page.request.post("/api/projects", {
    data: { name, kind: "code", repository: "example/shared" },
    headers: { "X-Ponos": "1" },
  })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  const settings = `/?view=console/projects/read/${id}&tab=settings`
  const project = async () => await (await page.request.get(`/api/projects/${id}`)).json()
  const own = ["project-validation", "project-vault", "project-guards", "project-setup"]

  // The admin has every card; a folder kept in the settings is theirs to write.
  await page.goto(settings)
  for (const card of ["project-identity", "project-code", ...own, "project-diagnostic", "project-put-away"])
    await expect(page.locator(`[data-card="${card}"]`)).toBeVisible()
  await expect(page.getByRole("button", { name: "Delete the project" })).toBeVisible()

  const member = await join_(browser, await draw(page, "Member"), "Noa", unique("noa"))
  const asked: string[] = []
  member.on("response", (response) => {
    if (response.status() === 403) asked.push(response.url())
  })
  await member.goto(settings)
  const code = member.locator('[data-card="project-code"]')
  await code.getByLabel("GitHub repository").fill("example/renamed")
  await code.getByRole("button", { name: "Save" }).click()
  await expect(member.locator('[data-slot="project-repository"]')).toHaveText("example/renamed")
  await expect(member.getByRole("link", { name: "Diagnose", exact: true })).toBeVisible()
  for (const card of own) await expect(member.locator(`[data-card="${card}"]`)).toHaveCount(0)
  await expect(member.getByRole("button", { name: "Delete the project" })).toHaveCount(0)
  await member.getByRole("button", { name: "Archive the project" }).click()
  await expect(member.getByRole("button", { name: "Unarchive" })).toBeVisible()
  expect((await project()).shelved).toBe(true)
  await member.getByRole("button", { name: "Unarchive" }).click()
  await expect(member.getByRole("button", { name: "Archive the project" })).toBeVisible()

  // A folder an admin set in the settings: seen, and not a member's to change.
  const set = await page.request.post(`/api/projects/${id}/settings`, {
    data: { path: { value: "/srv/shared" } },
    headers: { "X-Ponos": "1" },
  })
  expect(set.ok()).toBe(true)
  await member.reload()
  await expect(code.getByLabel("Local folder")).toHaveValue("/srv/shared")
  await expect(code.getByLabel("Local folder")).not.toBeEditable()
  await code.getByLabel("GitHub repository").fill("example/shared")
  await code.getByRole("button", { name: "Save" }).click()
  await expect(member.locator('[data-slot="project-repository"]')).toHaveText("example/shared")
  expect(await project()).toMatchObject({ configured: "/srv/shared", repository: "example/shared" })
  expect(asked, "a member is offered nothing the server refuses").toEqual([])
  await member.context().close()

  const reader = await join_(browser, await draw(page, "Reader"), "Ada", unique("ada"))
  await reader.goto(settings)
  await expect(reader.getByRole("tab", { name: "Tickets", exact: true })).toHaveAttribute("aria-selected", "true")
  await expect(reader.getByRole("tab", { name: "Settings", exact: true })).toHaveCount(0)
  await expect(reader.locator('[data-slot="project-settings"]')).toHaveCount(0)
  await expect(reader.locator('[data-slot="project-report-line"]')).toBeVisible()
  await reader.context().close()
})

test("an admin unlocks the vault once, then keeps two keys without typing the password again", async ({ page, browser }) => {
  await asAdmin(page)
  // An account of its own: its browser's vault is its own, locked until its own password.
  const admin = await join_(browser, await draw(page, "Admin"), "Iris", unique("iris"))
  await admin.goto("/?view=console/context/read/context/vault")
  const locked = admin.locator('[data-card="vault-locked"]')
  await expect(locked).toContainText("The vault is locked")
  await expect(admin.locator('[data-card="vault-new"]')).toHaveCount(0)
  // The console's own token is not this account's password.
  await locked.locator('[data-slot="vault-unlock-password"]').fill("e2e")
  await locked.locator('[data-slot="vault-unlock"]').click()
  await expect(locked).toContainText("Wrong password.")
  // A wrong password makes the address wait a moment before the next attempt.
  await expect(async () => {
    await locked.locator('[data-slot="vault-unlock-password"]').fill("long enough for this")
    await locked.locator('[data-slot="vault-unlock"]').click()
    await expect(locked).toHaveCount(0, { timeout: 1000 })
  }).toPass({ timeout: 10_000 })

  const state = admin.locator('[data-slot="vault-state"]')
  await expect(state).toContainText("Unlocked · locks again after 15 min without action")
  const form = admin.locator('[data-card="vault-new"]')
  for (const name of ["E2E_FIRST_KEY", "E2E_SECOND_KEY"]) {
    await form.locator('[data-slot="vault-name"]').fill(name)
    await form.locator('[data-slot="vault-value"]').fill(`${name.toLowerCase()}_value_0123`)
    await expect(form.locator('input[type="password"]')).toHaveCount(1)
    await form.locator('[data-slot="vault-create"]').click()
    await expect(admin.locator(`[data-vault="${name}"]`)).toBeVisible()
    await expect(form.locator('[data-slot="vault-value"]')).toHaveValue("")
  }
  await expect(admin.locator('[data-slot="vault-relock"]')).toHaveCount(0)
  await expect(admin.locator('[data-slot="vault-unlock-password"]')).toHaveCount(0)

  // Locked behind the page's back — as fifteen minutes without action would: the form keeps
  // what was typed, the password is asked over it, and the entry is kept all the same.
  expect((await admin.request.post("/api/vault/lock", { headers: { "X-Ponos": "1" } })).ok()).toBe(true)
  await form.locator('[data-slot="vault-name"]').fill("E2E_THIRD_KEY")
  await form.locator('[data-slot="vault-value"]').fill("e2e_third_key_value_0123")
  await form.locator('[data-slot="vault-create"]').click()
  const relock = admin.locator('[data-slot="vault-relock"]')
  await expect(relock).toBeVisible()
  await expect(form.locator('[data-slot="vault-value"]')).toHaveValue("e2e_third_key_value_0123")
  await relock.locator('[data-slot="vault-unlock-password"]').fill("long enough for this")
  await admin.getByRole("button", { name: /^Unlock/ }).click()
  await expect(admin.locator('[data-vault="E2E_THIRD_KEY"]')).toBeVisible()
  await expect(relock).toHaveCount(0)
  await expect(form.locator('[data-slot="vault-value"]')).toHaveValue("")

  // Lock closes it at once: the page is the lock again.
  await state.locator('[data-slot="vault-lock"]').click()
  await expect(admin.locator('[data-card="vault-locked"]')).toBeVisible()
  await admin.reload()
  await expect(admin.locator('[data-card="vault-locked"]')).toBeVisible()
  await admin.context().close()
})
