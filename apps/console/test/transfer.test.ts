/** The two doors of an export. */

import { beforeAll, expect, test } from "vitest"

import { needed } from "../src/server/guard.ts"
import { home, seed } from "./support.ts"
import { Served } from "./desk.ts"

const TOKEN = "a-token-somebody-chose"
const at = home("", { PONOS_WEB_TOKEN: TOKEN })
seed(at)

let served: Served
beforeAll(async () => {
  served = await Served.on(at, { Authorization: `Bearer ${TOKEN}` })
}, 60_000)

test("an export is read back, previewed, and imported once it is confirmed", async () => {
  const headers = { Authorization: `Bearer ${TOKEN}`, "X-Ponos": "1", "Content-Type": "application/json" }
  const exported = await fetch(`${served.address}/api/export`, { method: "POST", headers, body: JSON.stringify({ categories: ["tickets", "goals"] }) })
  expect([exported.status, exported.headers.get("Content-Type")]).toEqual([200, "application/zip"])
  expect(exported.headers.get("Content-Disposition")).toMatch(/^attachment; filename="ponos-export-[\d-]+\.zip"$/)
  await served.post("/api/export", { categories: ["vault"] }, 400)
  await served.post("/api/export", { categories: "tickets" }, 400)
  const body = Buffer.from(await exported.arrayBuffer())
  const looked = await served.ask("POST", "/api/import?categories=tickets", { body })
  expect(looked.body).toMatchObject({ applied: false, available: ["goals", "tickets"], chosen: ["tickets"] })
  await served.ask("POST", "/api/import", { body })
  await served.ask("POST", "/api/import?mode=replace&apply=true", { body }, 400)
  await served.ask("POST", "/api/import?mode=other", { body }, 400)
  await served.ask("POST", "/api/import?apply=perhaps", { body }, 400)
  await served.ask("POST", "/api/import?apply=true", { body })
  await served.ask("POST", "/api/import", { body: "not a zip" }, 400)
  served.expectKeptTables("images")
})

test("only an administrator exports or imports", () => {
  expect(["/api/export", "/api/import"].map((route) => needed("POST", route))).toEqual(["admin", "admin"])
})
