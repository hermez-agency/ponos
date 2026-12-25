/**
 * `/openapi.json`: the same addresses and the same fields as the Python's, and an address of
 * this console behind each — or the ticket that brings it.
 */

import { execFileSync } from "node:child_process"
import { globSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { expect, test } from "vitest"

import { openapi } from "../src/server/openapi.ts"
import { PYTHON_PATH } from "../../../packages/db/test/support.ts"

const SCRIPTS = resolve(import.meta.dirname, "../../../scripts")
const ROUTES = resolve(import.meta.dirname, "../src/routes")

type Node = { [key: string]: unknown }
type Paths = Record<string, Record<string, Node & { responses: Record<string, Node> }>>
interface Document {
  paths: Paths
  components: { schemas: Record<string, Node> }
}

const python = JSON.parse(execFileSync(PYTHON_PATH, [join(SCRIPTS, "openapi.py")], { encoding: "utf8", maxBuffer: 2 ** 24 })) as Document
const own = openapi("0") as unknown as Document

/** One way to say what OpenAPI says in two: a type or nothing, a tuple, and where a sentence wraps. */
function plain(node: unknown, properties = false): unknown {
  if (Array.isArray(node)) return node.map((one) => plain(one))
  if (typeof node !== "object" || node === null) return node
  const said = Object.fromEntries(Object.entries(node).map(([key, value]) => [key, plain(value, key === "properties")])) as Node
  if (properties) return said
  const { additionalProperties: more, anyOf, description, required, type } = said
  if (Array.isArray(type)) {
    said["anyOf"] = type.map((one: unknown) => ({ type: one }))
    delete said["type"]
  }
  if (Array.isArray(anyOf)) said["anyOf"] = anyOf.flatMap((one: Node) => (Object.keys(one).join() === "anyOf" ? (one["anyOf"] as Node[]) : [one]))
  if (typeof description === "string") said["description"] = description.split(/\s+/).join(" ")
  if (Array.isArray(required)) said["required"] = required.toSorted()
  if (typeof more === "object" && more !== null && Object.keys(more).length === 0) said["additionalProperties"] = true
  if ("prefixItems" in said) for (const key of ["items", "minItems", "maxItems"]) delete said[key]
  return said
}

/** The Python's without what is FastAPI's own: a name for its functions, and the refusal the console never answers. */
function expected({ components, paths }: Document) {
  const operations = Object.entries(paths).map(([path, methods]) => {
    const kept = Object.entries(methods).map(([method, { operationId: _id, responses, ...said }]) => {
      const { 422: _refused, ...answered } = responses
      return [method, { ...said, responses: answered }]
    })
    return [path, Object.fromEntries(kept)] as const
  })
  const { HTTPValidationError: _error, ValidationError: _one, ...schemas } = components.schemas
  return { paths: Object.fromEntries(operations), schemas }
}

test("the shapes are those of the Python: scripts/api_shapes.py writes them again when one changes", () => {
  expect(() => execFileSync(PYTHON_PATH, [join(SCRIPTS, "api_shapes.py"), "--check"], { stdio: "pipe" })).not.toThrow()
})

test("the document names the same addresses and the same fields", () => {
  const { paths, schemas } = expected(python)
  expect(plain(own.paths)).toEqual(plain(paths))
  expect(Object.keys(own.components.schemas).toSorted()).toEqual(Object.keys(schemas).toSorted())
  for (const [name, shape] of Object.entries(schemas)) expect.soft(plain(own.components.schemas[name]), name).toEqual(plain(shape))
})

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

/** Described before they are served here: the conversation, and the servers a session is handed. */
const TO_COME = /^\/api\/(chats?|command\/sessions|mcp\/(servers|test))(\/|$)/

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
