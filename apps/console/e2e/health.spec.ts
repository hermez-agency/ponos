import { expect, test, type Page, type Route } from "@playwright/test"

/* The installation's health, on the dashboard.
 *
 * The checks themselves are the server's (`health/`, held by the daemon's tests);
 * here the answer is given, so that what is checked is what somebody sees: what
 * stops tickets (`stopping`, `lib/health.ts`) is a band over the board, folded
 * on one line, unfolded one line per problem with a detail of its own (cause,
 * steps); everything else is the pill of the runner's line, whose panel holds
 * the same lines — a fix is asked for before it is made — and both go when the
 * recheck is green. A green board draws neither. Set `PONOS_E2E_SHOTS` to a
 * folder to keep a capture of each state.
 */

const check = (code: string, state: "ok" | "warn" | "error", extra: Record<string, unknown> = {}) => ({
  code,
  group: code.split(".")[0],
  state,
  title: code,
  said: code,
  params: {},
  cause: "",
  steps: [],
  url: "",
  evidence: "",
  notes: [],
  fix: null,
  ...extra,
})

const RED = {
  checks: [
    check("board.tickets", "ok", { title: "Board", said: "The board is ponos.db: {{count}} ticket(s).", params: { count: "12" } }),
    check("machine.stray", "error", {
      title: "Left running",
      said: "{{count}} process(es) left running in the worktree {{name}}.",
      params: { count: "2", name: "ponos-1a2b3c4d" },
      cause: "A session ended and left its servers behind.",
      notes: [
        { name: "vite", said: ["a development server, on port 5173"] },
        { name: "pytest", said: ["a test run nobody waits for any more"] },
      ],
      fix: {
        action: "stray_processes",
        label: "Stop",
        confirm: "Stop the {{count}} process(es) left running in the worktree {{name}}?",
        missing: "",
        target: "ponos-1a2b3c4d",
      },
    }),
    check("github.repository", "error", {
      title: "GitHub rights on {{repository}}",
      said: "The GitHub App does not reach {{repository}}.",
      params: { repository: "acme/site" },
      cause: "The App is installed without this repository, or on another account.",
      steps: ["Install the GitHub App on this repository: choose it in the installation's list."],
      url: "https://github.com/apps/ponos/installations/new",
    }),
    check("claude.login", "error", {
      title: "Claude connection",
      said: "Claude Code is not signed in.",
      cause: "No account was connected to the CLI on this machine.",
      steps: ["In a terminal on this machine, run `claude auth login` and follow the link."],
    }),
    check("projects.branch", "warn", {
      title: "Default branch of {{project}}",
      said: "The default branch of {{project}} is not known: {{branch}} is assumed.",
      params: { project: "Website", branch: "main" },
    }),
    check("machine.disk", "ok", { title: "Disk space", said: "{{free}} MB free.", params: { free: "90000" } }),
  ],
  problems: 3,
  checked_at: new Date().toISOString(),
}
const GREEN = { checks: RED.checks.map((one) => ({ ...one, state: "ok", fix: null })), problems: 0, checked_at: RED.checked_at }

/* The pill's panel, opened: the warnings and the errors that do not stop tickets. */
async function panel(page: Page) {
  await page.getByTestId("health-pill").click()
  const list = page.getByTestId("health-list")
  await expect(list).toBeVisible()
  return list
}

async function open(page: Page, answers: unknown[], fixed: string[] = [], unfolded = true) {
  let asked = 0
  // "Recheck" asks with `?fresh=true`, which a glob ending in the path would miss.
  await page.route(/\/api\/health(\?.*)?$/, (route: Route) =>
    route.fulfill({ json: answers[Math.min(asked++, answers.length - 1)] })
  )
  await page.route("**/api/health/fix", (route: Route) => {
    fixed.push(route.request().postData() ?? "")
    return route.fulfill({ json: { done: "2 process(es) stopped", ...GREEN } })
  })
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  // Folded is the default; a test that wants the lines asks for them.
  if (unfolded) await page.addInitScript(() => localStorage.setItem("ponos-health-open", "open"))
  await page.goto("/")
  // Any card: a phone's board draws one column at a time, and "A long ticket" is in Ready.
  await expect(page.locator("[data-ticket-card]").filter({ visible: true }).first()).toBeVisible()
}

const shot = async (page: Page, name: string) => {
  if (process.env.PONOS_E2E_SHOTS) await page.screenshot({ path: `${process.env.PONOS_E2E_SHOTS}/${name}.png` })
}

test("a red installation draws the stop as a band and the rest in the pill, and a green one draws nothing", async ({ page }) => {
  await open(page, [RED, GREEN])
  const band = page.getByTestId("health-band")
  await expect(band).toBeVisible()
  // Only what stops tickets: Claude is signed out.
  await expect(band.getByTestId("health-check")).toHaveCount(1)
  await expect(band.locator('[data-code="claude.login"]')).toBeVisible()
  await expect(band.locator('[data-code="board.tickets"]')).toHaveCount(0)
  await shot(page, "health-red")

  const pill = page.getByTestId("health-pill")
  await expect(pill).toHaveAttribute("aria-label", "3 warnings")
  await expect(pill).toHaveAttribute("data-tone", "amber")
  const list = await panel(page)
  await expect(list.getByTestId("health-check")).toHaveCount(3)
  await expect(list.locator('[data-code="machine.stray"]').getByTestId("health-fix")).toBeVisible()
  const repository = list.locator('[data-code="github.repository"]')
  await expect(repository.getByRole("link", { name: "Open the link" })).toHaveAttribute("href", /installations\/new/)
  await shot(page, "health-panel")

  // The steps and the cause are behind each problem's own toggle.
  await page.keyboard.press("Escape")
  const login = band.locator('[data-code="claude.login"]')
  await expect(login.getByTestId("health-detail")).toBeHidden()
  await login.getByTestId("health-detail-toggle").click()
  await expect(login.getByTestId("health-detail")).toContainText("claude auth login")
  await shot(page, "health-detail")

  await band.getByTestId("health-recheck").click()
  await expect(page.getByTestId("health-band")).toHaveCount(0)
  await expect(page.getByTestId("health-pill")).toHaveCount(0)
  await shot(page, "health-green")
})

test("a fix is made only once it is confirmed", async ({ page }) => {
  const fixed: string[] = []
  await open(page, [RED], fixed)
  const list = await panel(page)
  const stray = list.locator('[data-code="machine.stray"]')
  await stray.getByTestId("health-fix").click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("ponos-1a2b3c4d")
  await shot(page, "health-confirm")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  // Gone, not closing: a second click under its fading overlay finds nothing.
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  expect(fixed).toEqual([])

  await stray.getByTestId("health-fix").click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Stop" }).click()
  await expect(page.getByTestId("health-band")).toHaveCount(0)
  await expect(page.getByTestId("health-pill")).toHaveCount(0)
  expect(fixed).toHaveLength(1)
  expect(JSON.parse(fixed[0])).toEqual({ action: "stray_processes", target: "ponos-1a2b3c4d", confirmed: true })
})

test("a green installation draws neither the band nor the pill", async ({ page }) => {
  await open(page, [GREEN])
  await expect(page.getByTestId("health-band")).toHaveCount(0)
  await expect(page.getByTestId("health-pill")).toHaveCount(0)
})

test("the pill opens by keyboard, in the runner's line", async ({ page }) => {
  await open(page, [RED])
  const pill = page.getByTestId("health-pill")
  await expect(page.locator('[data-slot="runner-strip"]').getByTestId("health-pill")).toBeVisible()
  await pill.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByTestId("health-list").getByTestId("health-check")).toHaveCount(3)
})

test("the band is one line by default, opens by keyboard and the choice is kept", async ({ page }) => {
  await open(page, [RED], [], false)
  const band = page.getByTestId("health-band")
  const toggle = band.getByTestId("health-toggle")
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await expect(band.getByTestId("health-check")).toHaveCount(0)
  await expect(band.getByTestId("health-recheck")).toBeVisible()
  expect((await band.boundingBox())?.height).toBeLessThan(80)
  await shot(page, "health-folded")

  await toggle.focus()
  await page.keyboard.press("Enter")
  await expect(band.getByTestId("health-check")).toHaveCount(1)
  await page.reload()
  await expect(page.getByTestId("health-band").getByTestId("health-check")).toHaveCount(1)
  await page.getByTestId("health-toggle").click()
  await expect(page.getByTestId("health-band").getByTestId("health-check")).toHaveCount(0)
})

test("unfolded, the band pushes the statistics down instead of covering them", async ({ page }) => {
  await open(page, [RED])
  const band = page.getByTestId("health-band")
  await expect(band.getByTestId("health-check")).toHaveCount(1)
  const statistics = page.locator('[data-slot="statistics-band"]')
  await expect(statistics).toBeVisible()
  const list = (await band.boundingBox())!
  const below = (await statistics.boundingBox())!
  expect(list.y + list.height).toBeLessThanOrEqual(below.y)
})

test("the detail of a problem names each thing once, and the raw error only there", async ({ page }) => {
  await open(page, [RED])
  const list = await panel(page)
  const stray = list.locator('[data-code="machine.stray"]')
  await stray.getByTestId("health-detail-toggle").focus()
  await page.keyboard.press("Enter")
  const detail = stray.getByTestId("health-detail")
  await expect(detail.getByRole("listitem")).toHaveCount(2)
  await expect(detail).toContainText("vite")
})

for (const width of [1440, 375]) {
  test(`folded at ${width}px, the band sits above the runner's line instead of covering it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await open(page, [RED], [], false)
    const band = page.getByTestId("health-band")
    await expect(band.getByTestId("health-toggle")).toHaveAttribute("aria-expanded", "false")
    const strip = page.locator('[data-slot="runner-strip"]')
    await expect(strip).toBeVisible()
    const boxes = await page.evaluate(() =>
      ['[data-testid="health-band"] [data-slot="collapsible"]', '[data-slot="runner-strip"]'].map((selector) => {
        const { top, bottom } = document.querySelector(selector)!.getBoundingClientRect()
        return { top, bottom }
      })
    )
    expect(boxes[0].bottom).toBeLessThanOrEqual(boxes[1].top)
    // Readable, and nothing laid over it takes the click.
    await expect(strip).toContainText("sessions")
    await strip.getByText("sessions").click({ trial: true, timeout: 2_000 })
    await shot(page, `health-folded-${width}`)
  })
}

test("in French, the checks' own sentences arrive with the band, fetched apart", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ponos-language", "fr"))
  const fetched: string[] = []
  page.on("request", (request) => {
    if (/health-french-[^/]+\.js$/.test(request.url())) fetched.push(request.url())
  })
  await open(page, [RED])
  // One error stops tickets; the others are counted in the pill, not in the band.
  await expect(page.getByTestId("health-toggle")).toContainText("1 point à corriger pour que les tickets partent")
  await expect(page.getByTestId("health-pill")).toHaveAttribute("aria-label", "3 avertissements")
  const list = await panel(page)
  await expect(list.locator('[data-code="machine.stray"]')).toContainText(
    "2 processus laissés en marche dans le worktree ponos-1a2b3c4d."
  )
  expect(fetched).toHaveLength(1)
})

test("warnings alone never say the tickets are stopped: a grey pill, no band", async ({ page }) => {
  const warned = { ...RED, checks: RED.checks.filter((one) => one.state !== "error"), problems: 0 }
  await open(page, [warned])
  const pill = page.getByTestId("health-pill")
  await expect(pill).toHaveAttribute("aria-label", "1 warning")
  await expect(pill).toHaveAttribute("data-tone", "grey")
  await expect(page.getByTestId("health-band")).toHaveCount(0)
})

test("a channel in error is a thing to fix in amber, not a stop of the tickets", async ({ page }) => {
  const slack = check("machine.notify", "error", { params: { channel: "Slack" } })
  const warned = RED.checks.filter((one) => one.state !== "error")
  await open(page, [{ ...RED, checks: [slack, ...warned], problems: 1 }])
  await expect(page.getByTestId("health-pill")).toHaveAttribute("data-tone", "amber")
  await expect(page.getByTestId("health-band")).toHaveCount(0)
})

test("the pill shows what the server itself found: a schedule nobody fired, nothing merely said", async ({ page }) => {
  // Not answered here: the console's own checks, on its board of files, whose
  // "Weekly digest" has been due for weeks — what `ponos doctor` used to be
  // alone to say.
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  await page.goto("/")
  await expect(page.getByTestId("health-pill")).toBeVisible({ timeout: 30_000 })
  const list = await panel(page)
  const late = list.locator('[data-code="board.schedule"]')
  await expect(late).toBeVisible()
  await expect(late).toHaveAttribute("data-state", "error")
  await expect(late).toContainText("Weekly digest")
  await expect(list.locator('[data-code="board.schedule"]')).toHaveCount(1)
  // A setting said rather than judged is `doctor`'s grey line, never one of these.
  await expect(list.locator('[data-state="info"], [data-state="ok"]')).toHaveCount(0)
  await shot(page, "health-server")
})
