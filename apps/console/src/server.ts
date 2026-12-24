/**
 * What Start builds as the server's entry: the pages and the routes, and `serve`, which
 * stands the guard in front of them. One bundle for both, so that a class thrown by one is
 * the class the other tests for.
 */

/// <reference types="@tanstack/react-start" />
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server"

import type { Let } from "./server/answers.ts"
import { serve as listen, type ServeOptions } from "./server/serve.ts"

declare module "@tanstack/react-start" {
  interface Register {
    server: { requestContext: Let }
  }
}

const draw = createStartHandler(defaultStreamHandler)

export const serve = (options: Omit<ServeOptions, "draw">) =>
  listen({ ...options, draw: (request, context) => draw(request, { context }) })

/** `vite dev` alone comes in by here: no console is open behind it. */
export default { fetch: (request: Request) => draw(request, { context: undefined as never }) }
