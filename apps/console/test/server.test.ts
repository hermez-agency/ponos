import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"

import { afterAll, beforeAll, expect, test } from "vitest"

/** The built console, in its own process, as it will be run — `pnpm run build` first. */
let server: ChildProcess
let address: string

beforeAll(async () => {
  server = spawn(process.execPath, ["server.ts"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  })
  if (!server.stdout) throw new Error("no output to read the address from")
  const [said] = (await once(server.stdout, "data")) as [Buffer]
  address = said.toString().trim()
})
afterAll(() => server.kill())

test("the page is drawn on the server, and its script is served", async () => {
  const page = await fetch(address)
  const html = await page.text()
  expect(page.status).toBe(200)
  // From `@ponos/chat`: the workspace's packages reach the page.
  expect(html).toContain("The TypeScript console is being written.")
  const script = /\/assets\/[\w-]+\.js/.exec(html)?.[0]
  expect(script).toBeDefined()
  expect((await fetch(new URL(script ?? "", address))).headers.get("content-type")).toContain("javascript")
})

test("a healthcheck is answered as the Python console answers it", async () => {
  expect(await (await fetch(new URL("/healthz", address))).json()).toEqual({ ok: true })
})
