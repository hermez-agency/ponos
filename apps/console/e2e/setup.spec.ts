import { generateKeyPairSync } from "node:crypto"
import { createServer, type Server } from "node:http"
import { expect, test } from "@playwright/test"

/* The first connection, on a console nobody has claimed.
 *
 * One walk, in order, because claiming is a gesture that happens once: the
 * account closes the door behind it, every step after it is reachable, and the
 * summary says what the console runs on — a board of files here, a `claude`
 * that is signed in as nobody. From this machine the installation code is not
 * asked; from outside it is, which `test/door.test.ts` holds the server to.
 */

test.use({ viewport: { width: 1280, height: 900 }, locale: "en-GB", timezoneId: "UTC" })

/** GitHub, as far as connecting an App goes: the two pages somebody says yes
 * on, each leading back where the manifest said, and the API the console asks. */
function standInGithub(): Server {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
  })
  let manifest = { redirect_url: "", setup_url: "" }
  let installed = false
  return createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://github")
    const state = url.searchParams.get("state") ?? ""
    const json = (body: unknown) => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(body))
    const page = (label: string, href: string) =>
      response.writeHead(200, { "Content-Type": "text/html" }).end(`<a href="${href.replaceAll("&", "&amp;")}">${label}</a>`)
    if (url.pathname === "/settings/apps/new") {
      let posted = ""
      request.on("data", (chunk) => (posted += chunk))
      request.on("end", () => {
        manifest = JSON.parse(new URLSearchParams(posted).get("manifest") ?? "{}")
        page("Create GitHub App", `${manifest.redirect_url}?code=abc123&state=${state}`)
      })
    } else if (url.pathname === "/apps/ponos-e2e/installations/new") {
      page("Install", `/install?state=${state}`)
    } else if (url.pathname === "/install") {
      installed = true
      response.writeHead(302, { Location: `${manifest.setup_url}?installation_id=7&setup_action=install&state=${state}` }).end()
    } else if (url.pathname === "/app-manifests/abc123/conversions") {
      json({ id: 42, slug: "ponos-e2e", name: "Ponos — e2e", owner: { login: "example" }, pem: privateKey })
    } else if (url.pathname === "/app/installations") {
      json(installed ? [{ id: 7, account: { login: "example" }, repository_selection: "all" }] : [])
    } else {
      response.writeHead(404).end("{}")
    }
  })
}

let github: Server
test.beforeAll(async () => {
  github = standInGithub()
  await new Promise<void>((resolve) => github.listen(Number(process.env.PONOS_E2E_GITHUB_PORT), resolve))
})
test.afterAll(() => {
  github.close()
})

test("the first connection goes from the account to the summary", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "First connection" })).toBeVisible()
  // The language first: the one step nobody has to be signed in for.
  await expect(page.getByTestId("setup-language")).toBeVisible()
  await expect(page.getByTestId("language-en")).toHaveAttribute("aria-checked", "true")
  // The theme too, applied as it is clicked — and kept by the console after it.
  await page.getByTestId("theme-light").click()
  await expect(page.locator("html")).not.toHaveClass(/dark/)
  await page.keyboard.press("ArrowRight")
  await expect(page.locator("html")).toHaveClass(/dark/)
  await expect(page.getByTestId("theme-dark")).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByTestId("setup-access")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Who opens this console" })).toBeFocused()
  // What was typed outlives a step back and a reload; a password does not.
  await page.getByLabel("Email").fill("me@example.com")
  await page.getByLabel("Password", { exact: true }).fill("one I remember")
  await page.getByRole("button", { name: "Back", exact: true }).click()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByLabel("Email")).toHaveValue("me@example.com")
  await page.reload()
  await expect(page.getByLabel("Email")).toHaveValue("me@example.com")
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("")
  await expect(page.getByLabel("Installation code")).toHaveCount(0)

  await page.getByLabel("Email").fill("me@example.com")
  await page.getByLabel("Password", { exact: true }).fill("short")
  await page.getByLabel("The same password again").fill("short")
  await page.getByRole("button", { name: "Claim the console" }).click()
  await expect(page.getByText("A password of 8 characters at the least.")).toBeVisible()

  await page.getByLabel("Password", { exact: true }).fill("one I remember")
  await page.getByLabel("The same password again").fill("one I remember")
  await page.getByRole("button", { name: "Claim the console" }).click()

  // Claimed: the account is no longer a step, and the provider comes next.
  await expect(page.getByTestId("setup-provider")).toBeVisible()
  await expect(page.getByRole("button", { name: /Access/ })).toHaveCount(0)
  await expect(page).toHaveURL(/step=provider/)
  const cards = page.getByRole("radiogroup", { name: "Claude provider" }).getByRole("radio")
  await expect(cards).toHaveCount(3)
  await page.getByTestId("provider-cli").click()
  await expect(page.getByTestId("provider-cli")).toHaveAttribute("aria-checked", "true")
  await expect(page.getByTestId("provider-cli-login").getByText("claude auth login")).toBeVisible()
  // Asked at once: installed but signed in as nobody, the sign-in — and a key, for who would rather not.
  await expect(page.getByRole("status")).toContainText("not signed in")
  await expect(page.getByRole("button", { name: "Use an Anthropic API key" })).toBeVisible()
  // The e2e `claude` is signed in as nobody: written all the same, and said — the step stays.
  const written = page.waitForResponse((response) => response.url().endsWith("/api/setup/provider"))
  await page.getByRole("button", { name: "Continue" }).click()
  await written
  await expect(page.getByRole("status")).toContainText("not signed in")
  await expect(page.getByTestId("setup-provider")).toBeVisible()

  await page.getByRole("button", { name: "Later" }).click()
  await expect(page.getByTestId("setup-github")).toBeVisible()
  // Out to GitHub and back: to this step, not to the Settings.
  // This machine's `gh` already answers: the app is then among the other ways.
  await page.getByText("Other ways to do it").click()
  await page.getByRole("button", { name: "Connect GitHub", exact: true }).click()
  await page.getByRole("link", { name: "Create GitHub App" }).click()
  await page.getByRole("link", { name: "Install" }).click()
  await expect(page).toHaveURL(/\/setup\?step=github&github=install$/)
  await expect(page.getByTestId("github-arrived")).toHaveText("GitHub is connected.")
  // What was chosen before leaving is still there.
  await page.getByRole("list", { name: "Steps" }).getByRole("button", { name: /Claude provider/ }).click()
  await expect(page.getByTestId("provider-cli")).toHaveAttribute("aria-checked", "true")
  await expect(page).not.toHaveURL(/github=/)
  await page.goto("/setup?step=github&github=install")
  await expect(page.getByTestId("github-arrived")).toBeVisible()
  if (process.env.PONOS_CAPTURES) await page.screenshot({ path: `${process.env.PONOS_CAPTURES}/setup-github-retour.png`, fullPage: true })
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByTestId("setup-project")).toBeVisible()
  await expect(page.getByTestId("setup-projects-known")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByTestId("setup-context")).toBeVisible()
  await page.getByRole("list", { name: "Steps" }).getByRole("button", { name: /Channels/ }).click()
  await expect(page.getByTestId("setup-channels")).toBeVisible()
  await expect(page.getByLabel("Bot token", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled()
  await page.getByRole("button", { name: "Later" }).click()
  // The first ticket is offered, not played: this `claude` is signed in as nobody.
  await expect(page.getByTestId("setup-demo")).toBeVisible()
  await expect(page.getByTestId("demo-start")).toBeVisible()
  await page.getByRole("button", { name: "Later" }).click()

  const summary = page.getByTestId("summary-rows")
  await expect(summary).toBeVisible({ timeout: 30_000 })
  for (const row of ["machine", "provider", "model", "board", "github", "projects", "context", "channels", "environment"])
    await expect(summary.locator(`[data-row="${row}"]`)).toHaveCount(1)
  await expect(page.getByRole("heading", { name: "Ponos is almost ready" })).toBeVisible()
  const provider = summary.locator('[data-row="provider"]')
  await expect(provider).toHaveAttribute("data-state", "missing")
  await expect(provider).toContainText("Claude Code CLI (subscription)")
  await expect(summary.locator('[data-row="board"]')).toHaveAttribute("data-state", "ok")
  await expect(summary.locator('[data-row="board"]')).toContainText("Board kept by Ponos")
  await expect(summary.locator('[data-row="environment"]')).toContainText("Machine — Ponos")

  // Each line leads to the step that changes it.
  await provider.getByRole("button", { name: "Claude provider" }).click()
  await expect(page.getByTestId("setup-provider")).toBeVisible()
  await expect(page.getByTestId("provider-cli")).toHaveAttribute("aria-checked", "true")

  // Each step is marked by its lines, read once: going from one to another asks nothing again.
  const steps = page.getByRole("list", { name: "Steps" })
  await expect(steps.getByRole("button", { name: /First ticket/ })).toHaveAttribute("data-state", "missing")
  await expect(steps.getByRole("button", { name: /Claude provider/ })).toHaveAttribute("data-state", "missing")
  let reads = 0
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/setup/summary") reads += 1
  })
  await steps.getByRole("button", { name: /GitHub/ }).click()
  await expect(page.getByTestId("setup-github")).toBeVisible()
  await steps.getByRole("button", { name: /Summary/ }).click()
  await expect(page.getByTestId("summary-rows")).toBeVisible()
  expect(reads).toBe(0)

  // Claimed, the page leads back to the console.
  await expect(page.getByRole("link", { name: "Back to the console" })).toHaveAttribute("href", "/")

  // And the console opens, signed in by the account the first step made.
  await page.goto("/setup?step=summary")
  await page.getByRole("link", { name: "Open the board" }).click()
  await expect(page).toHaveURL(/view=console\/tickets\/list/)
  await expect(page.getByRole("heading", { name: "First connection" })).toHaveCount(0)
  await expect(page.locator("html")).not.toHaveClass(/dark/)
})
