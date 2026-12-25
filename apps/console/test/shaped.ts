/** Holding an answer to the shape `/openapi.json` gives it: nothing else reads the two side by side. */

import { expect } from "vitest"

import { ROUTES } from "../src/server/shapes/routes.ts"
import type { Answer } from "./support.ts"

const KNOWN = ROUTES.map((route) => ({ ...route, at: new RegExp(`^${route.path.replaceAll(/\{\w+\}/g, "[^/]+")}$`) }))

/** Two gestures of a ticket's audit, its validation and its project, are in no shape of the Python's. */
const UNSAID = "/api/tickets/{ticket_id}/audit"

export function expectShaped(method: string, path: string, { status, body }: Answer): void {
  const [address = ""] = path.split("?")
  // As written first: `/api/projects/check` is no project.
  const candidates = KNOWN.filter((route) => route.method === method.toLowerCase() && route.at.test(address))
  const route = candidates.find((one) => one.path === address) ?? candidates[0]
  if (status !== 200 || !route?.answer || route.path === UNSAID) return
  const { error } = route.answer.safeParse(body)
  expect.soft(error?.issues, `${method} ${path}: the shape /openapi.json gives it`).toBeUndefined()
}
