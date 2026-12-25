/** What the *MCP* tab says of an address it tried: each way it can fail, from a server that fails so. */

import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { Http } from "@ponos/core/agent"
import { afterAll, beforeAll, expect, test } from "vitest"

import { listedServers, probe } from "../src/server/mcp-servers.ts"

/** Asked again, as every request is, before it is said: without the pauses. */
const http = new Http({ pause: async () => {} })
const STATUSES: Readonly<Record<string, number>> = { "/mcp": 401, "/mute/mcp": 401, "/moved/mcp": 421, "/open/mcp": 200 }

async function listening(one: Server): Promise<string> {
  await new Promise<void>((up) => void one.listen(0, "127.0.0.1", up))
  return `http://127.0.0.1:${(one.address() as AddressInfo).port}`
}

let server: Server
let base = ""
/** What the server believes its address to be, and what it answers instead of saying so. */
let [resource, broken] = ["", ""]

beforeAll(async () => {
  server = createServer(({ method, url = "" }, answer) => {
    if (method === "GET") return void answer.end(broken || JSON.stringify({ resource: resource || `${base}/mcp` }))
    const headers = url === "/mcp" ? { "WWW-Authenticate": `Bearer resource_metadata="${base}/meta"` } : {}
    answer.writeHead(STATUSES[url] ?? 404, headers).end()
  })
  base = await listening(server)
})

afterAll(() => void server.close())

test.each([
  ["/mcp", { ok: true, code: "ok", status: 401 }],
  ["/gone/mcp", { ok: false, code: "not-found", status: 404 }],
  ["/moved/mcp", { ok: false, code: "misrouted", status: 421 }],
  ["/open/mcp", { ok: false, code: "unexpected", status: 200 }],
  ["/mute/mcp", { ok: false, code: "not-mcp", status: 401 }],
])("%s answers %j", async (path, said) => {
  expect(await probe(http, base + path)).toEqual(said)
})

test("an address the server does not believe to be its own is said, with the one it has", async () => {
  resource = "https://elsewhere.example/mcp"
  expect(await probe(http, `${base}/mcp`)).toEqual({ ok: false, code: "address-mismatch", status: 401, seen: resource })
  resource = ""
})

test("metadata that is not an object is no server of ours", async () => {
  broken = "[]"
  expect(await probe(http, `${base}/mcp`)).toMatchObject({ ok: false, code: "not-mcp" })
  broken = ""
})

test("no address, nobody at it, and a name nobody knows are three different things", async () => {
  expect(await probe(http, "")).toMatchObject({ ok: false, code: "no-address" })
  const gone = createServer()
  const left = await listening(gone)
  await new Promise((closed) => void gone.close(closed))
  expect(await probe(http, `${left}/mcp`)).toMatchObject({ ok: false, code: "unreachable" })
  expect(await probe(http, "http://nobody.invalid/mcp")).toMatchObject({ ok: false, code: "unknown-host" })
})

test("a server is listed by its name, its state, and nothing that could be a key", () => {
  const listed = listedServers(
    "Checking MCP server health...\n\n" +
      "linear: https://mcp.linear.app/mcp?key=SECRET (HTTP) - ✓ Connected\n" +
      "github: https://api.example.com/mcp - ⚠ Needs authentication\n" +
      "local: npx -y @x/server --token=SECRET - ✗ Failed to connect\n",
  )
  expect(listed).toEqual([
    { name: "linear", target: "https://mcp.linear.app/mcp", state: "ok" },
    { name: "github", target: "https://api.example.com/mcp", state: "auth" },
    { name: "local", target: "npx", state: "error" },
  ])
})
