/** `/openapi.json`: its addresses, their fields, and an address of this console behind each. */

import { globSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { expect, test } from "vitest"

import { openapi } from "../src/server/openapi.ts"

const ROUTES = resolve(import.meta.dirname, "../src/routes")

type Node = { [key: string]: unknown }
type Paths = Record<string, Record<string, Node & { responses: Record<string, Node> }>>
interface Document {
  paths: Paths
  components: { schemas: Record<string, Node> }
}

const own = openapi("0") as unknown as Document

test("every address that answers JSON names its shape, and only bytes have none", () => {
  const operations = Object.entries(own.paths).flatMap(([path, methods]) => Object.entries(methods).map(([method, said]) => ({ at: `${method} ${path}`, said })))
  expect(operations.filter(({ said }) => !said.responses["200"]?.["content"]).map(({ at }) => at).toSorted()).toEqual([
    "get /api/browser/live/{identifier}/screen",
    "get /api/chat/attachments/{identifier}",
    "get /api/files/{file_id}",
    "get /api/library/{identifier}/file",
    "get /api/projects/{project_id}/image/{slot}",
    "get /api/spending.csv",
    "get /api/tickets/{ticket_id}/previews/{name}",
    "post /api/export",
  ])
  for (const path of Object.keys(own.paths)) expect(path).toMatch(/^\/api\//)
})

/** Described before they are served here: the servers a session is handed. */
const TO_COME = /^\/api\/(command\/sessions|mcp\/(servers|test))(\/|$)/

test("each address it describes is served here, by the same methods", () => {
  const files = globSync("**/*.ts", { cwd: ROUTES }).map((file) => readFileSync(join(ROUTES, file), "utf8"))
  const served = files.flatMap((text) => {
    const [, address] = /createFileRoute\("([^"]+)"\)/.exec(text) ?? []
    const methods = [...text.matchAll(/\b(GET|POST|PUT|DELETE)\b/g)].map(([, method = ""]) => method.toLowerCase())
    return address ? [{ at: new RegExp(`^${address.replace(/\/$/, "").replaceAll(/\$\w+/g, "[^/]+")}$`), methods }] : []
  })
  const missing = Object.entries(own.paths).flatMap(([path, methods]) => {
    const here = served.flatMap(({ at, methods: known }) => (at.test(path) ? known : []))
    return Object.keys(methods).filter((method) => !here.includes(method)).map((method) => `${method} ${path}`)
  })
  expect(missing.filter((one) => !TO_COME.test(one.split(" ")[1] ?? ""))).toEqual([])
})
