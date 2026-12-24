import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, expect, test } from "vitest"

import { listen, type Order, tell } from "../src/control.ts"

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "ponos-daemon-"))
})
afterEach(() => rmSync(folder, { recursive: true }))

test("the daemon hears an order, on a socket nobody else can open", async () => {
  const socket = join(folder, "daemon.sock")
  writeFileSync(socket, "left by a daemon that died")
  const heard: string[] = []
  const server = await listen(socket, {
    wake: () => heard.push("wake"),
    reload: () => heard.push("reload"),
  })
  expect(statSync(socket).mode & 0o777).toBe(0o600)
  expect(await tell(socket, "wake")).toBe(true)
  expect(await tell(socket, "reload")).toBe(true)
  expect(await tell(socket, "toString" as Order)).toBe(false)
  expect(heard).toEqual(["wake", "reload"])
  await new Promise((closed) => server.close(closed))
})

test("an order nobody hears is said to be so", async () => {
  expect(await tell(join(folder, "daemon.sock"), "wake")).toBe(false)
})
