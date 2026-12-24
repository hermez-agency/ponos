import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { request } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { text } from "node:stream/consumers"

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
    stop: async () => {},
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

/** What the socket answers to one POST, as the console sends it. */
function posted(socketPath: string, path: string): Promise<[number | undefined, string]> {
  return new Promise((said, failed) => {
    const asking = request({ socketPath, path, method: "POST" }, (answer) => {
      text(answer).then((body) => said([answer.statusCode, body]), failed)
    })
    asking.on("error", failed)
    asking.end()
  })
}

test("a session to end is answered once it is gone, or with what went wrong", async () => {
  const socket = join(folder, "daemon.sock")
  const ticket = "a".repeat(32)
  const heard: string[] = []
  const server = await listen(socket, {
    wake: () => {},
    reload: () => {},
    stop: async (asked, action) => {
      await new Promise((next) => setTimeout(next, 20))
      if (action === "abandon") throw new Error("the folder is still there")
      heard.push(asked)
    },
  })
  const pausing = posted(socket, `/stop/${ticket}/pause`)
  expect(heard).toEqual([])
  expect(await pausing).toEqual([204, ""])
  expect(heard).toEqual([ticket])
  expect(await posted(socket, `/stop/${ticket}/abandon`)).toEqual([500, "the folder is still there"])
  for (const wrong of [`/stop/${ticket}/delete`, "/stop/../pause", "/stop"]) {
    expect((await posted(socket, wrong))[0]).toBe(404)
  }
  await new Promise((closed) => server.close(closed))
})
