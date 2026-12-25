/**
 * What this console answers, in OpenAPI's words — the schema FastAPI makes of the Python's
 * routes. The shapes are in `shapes/`, one module per domain, and so is the list of the
 * addresses: this only says them the way OpenAPI does.
 *
 * Read when it is asked for, and by nothing else: no answer goes through its shape. What keeps
 * the two honest is `test/openapi.test.ts`, and the contract, whose answers are held to them.
 */

import { z } from "zod"

import * as accounts from "./shapes/accounts.ts"
import * as board from "./shapes/board.ts"
import * as bodies from "./shapes/bodies.ts"
import * as context from "./shapes/context.ts"
import * as conversation from "./shapes/conversation.ts"
import * as decisions from "./shapes/decisions.ts"
import * as events from "./shapes/events.ts"
import * as github from "./shapes/github.ts"
import * as goals from "./shapes/goals.ts"
import * as health from "./shapes/health.ts"
import * as ideas from "./shapes/ideas.ts"
import * as machine from "./shapes/machine.ts"
import * as notifications from "./shapes/notifications.ts"
import * as projects from "./shapes/projects.ts"
import { type Described, ROUTES } from "./shapes/routes.ts"
import * as runner from "./shapes/runner.ts"
import * as schedules from "./shapes/schedules.ts"
import * as settings from "./shapes/settings.ts"
import * as setup from "./shapes/setup.ts"
import * as statistics from "./shapes/statistics.ts"
import * as transfer from "./shapes/transfer.ts"
import * as workflows from "./shapes/workflows.ts"

type Node = Record<string, unknown>

const NAMED: Readonly<Record<string, z.ZodType>> = {
  ...accounts,
  ...board,
  ...bodies,
  ...context,
  ...conversation,
  ...decisions,
  ...events,
  ...github,
  ...goals,
  ...health,
  ...ideas,
  ...machine,
  ...notifications,
  ...projects,
  ...runner,
  ...schedules,
  ...settings,
  ...setup,
  ...statistics,
  ...transfer,
  ...workflows,
}

/** What Zod says of a type that says nothing to whoever reads the API: its bounds, its keys. */
function plain({ jsonSchema }: { jsonSchema: Node }): void {
  for (const key of ["minimum", "maximum", "propertyNames"]) delete jsonSchema[key]
}

const HOW = { io: "input", override: plain, unrepresentable: "any" } as const

/** Every shape under its name, each naming the others rather than holding them. */
function schemas(): Record<string, Node> {
  const registry = z.registry<{ id: string }>()
  for (const [id, shape] of Object.entries(NAMED)) registry.add(shape, { id })
  const { schemas: found } = z.toJSONSchema(registry, { ...HOW, uri: (id) => `#/components/schemas/${id}` })
  return Object.fromEntries(Object.entries(found).map(([name, { $id: _id, $schema: _schema, ...said }]) => [name, said as Node]))
}

const NAMES = new Map(Object.entries(NAMED).map(([name, shape]) => [shape, name]))

/** A shape where it is used: by its name, when it has one. */
function used(shape: z.ZodType): Node {
  const name = NAMES.get(shape)
  if (name) return { $ref: `#/components/schemas/${name}` }
  if (shape instanceof z.ZodUnion) return { anyOf: shape.options.map((one) => used(one as z.ZodType)) }
  const { $schema: _schema, ...said } = z.toJSONSchema(shape, HOW)
  return said
}

const carrying = (shape: z.ZodType) => ({ content: { "application/json": { schema: used(shape) } } })

function operation({ answer, body, description, needed, params = {}, path, query = {}, summary }: Described): Node {
  const segments = [...path.matchAll(/\{(\w+)\}/g)].map(([, name = ""]) => {
    return { name, in: "path", required: true, schema: used(params[name] ?? z.string()) }
  })
  const asked = Object.entries(query).map(([name, shape]) => ({
    name,
    in: "query",
    required: !shape.isOptional(),
    schema: used(shape),
  }))
  const parameters = [...segments, ...asked]
  return {
    summary,
    ...(description && { description }),
    ...(parameters.length > 0 && { parameters }),
    ...(body && { requestBody: { ...carrying(body), ...(needed && { required: true }) } }),
    responses: { 200: { description: "Successful Response", ...(answer && carrying(answer)) } },
  }
}

export function openapi(version: string): Node {
  const paths: Record<string, Node> = {}
  for (const route of ROUTES) (paths[route.path] ??= {})[route.method] = operation(route)
  return { openapi: "3.1.0", info: { title: "Ponos", version }, paths, components: { schemas: schemas() } }
}
