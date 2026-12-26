import { expect, test } from "@playwright/test"
const LONG = "000000000000000000000000000abcde"
const ID = "0000000000000000000000000000d7a1"
for (const part of [0, 1, 2, 3]) test(`loop ${part}`, async ({ page }) => {
  test.setTimeout(55_000)
  const id = part % 2 ? ID : "0000000000000000000000000000d7a2"
  test.skip(part > 1)
  await page.context().addCookies([{ name: "ponos_token", value: "e2e", url: test.info().project.use.baseURL }])
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
  await page.goto("/")
  let bad = 0
  const end = Date.now() + 45_000
  let n = 0
  while (Date.now() < end) {
    const to = n++ % 2 ? "blocked" : "ready"
    const r = await page.request.post(`/api/tickets/${id}/status`, { data: { status: to }, headers: { origin: test.info().project.use.baseURL! } })
    if (!r.ok()) { console.log("POST", r.status(), await r.text()); break }
    await page.reload()
    await expect(page.locator(`[data-ticket-card="${LONG}"]`)).toBeVisible()
    const where = () => page.evaluate((i) => document.querySelector(`[data-ticket-card="${i}"]`)?.closest("[data-board-column]")?.getAttribute("data-board-column"), id)
    try { await expect.poll(where, { timeout: 4000 }).toBe(to) } catch {
      bad++
      const api = (await (await page.request.get("/api/board")).json()).tickets.find((t: { id: string }) => t.id === id)
      console.log("STALE", to, await where(), JSON.stringify([api.status, api.sync]))
    }
  }
  console.log("DONE", part, n, "bad", bad)
})
