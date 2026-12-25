/** The two doors of an export: `test_transfer.py`, each console given its own archive and the other's. */

import { beforeAll, expect, test } from "vitest"

import { needed } from "../src/server/guard.ts"
import { home, seed } from "./support.ts"
import { Twins } from "./twins.ts"

const TOKEN = "a-token-somebody-chose"
const at = home("", { PONOS_WEB_TOKEN: TOKEN })
seed(at)

let twins: Twins
beforeAll(async () => {
  twins = await Twins.of(at, { Authorization: `Bearer ${TOKEN}` })
}, 60_000)

test("an export is read back by both, previewed, and imported once it is confirmed", async () => {
  const headers = { Authorization: `Bearer ${TOKEN}`, "X-Ponos": "1", "Content-Type": "application/json" }
  const answers = await Promise.all(
    (["python", "built"] as const).map((side) =>
      fetch(`${twins.address(side)}/api/export`, { method: "POST", headers, body: JSON.stringify({ categories: ["tickets", "goals"] }) }),
    ),
  )
  for (const { headers: said, status } of answers) {
    expect([status, said.get("Content-Type")]).toEqual([200, "application/zip"])
    expect(said.get("Content-Disposition")).toMatch(/^attachment; filename="ponos-export-[\d-]+\.zip"$/)
  }
  await twins.post("/api/export", { categories: ["vault"] }, 400)
  await twins.post("/api/export", { categories: "tickets" }, 400)
  // Each program is given both archives: its own, and the other's.
  const archives = await Promise.all(answers.map(async (one) => Buffer.from(await one.arrayBuffer())))
  for (const body of archives) {
    const { built } = await twins.ask("POST", "/api/import?categories=tickets", { body })
    expect(built.body).toMatchObject({ applied: false, available: ["goals", "tickets"], chosen: ["tickets"] })
    await twins.ask("POST", "/api/import", { body })
    await twins.ask("POST", "/api/import?mode=replace&apply=true", { body }, 400)
    await twins.ask("POST", "/api/import?mode=other", { body }, 400)
    await twins.ask("POST", "/api/import?apply=perhaps", { body }, 400)
    await twins.ask("POST", "/api/import?apply=true", { body })
  }
  await twins.ask("POST", "/api/import", { body: "not a zip" }, 400)
  twins.expectSameTables("images")
})

test("only an administrator exports or imports", () => {
  expect(["/api/export", "/api/import"].map((route) => needed("POST", route))).toEqual(["admin", "admin"])
})
