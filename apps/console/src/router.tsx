import { createRouter } from "@tanstack/react-router"

import { routeTree } from "./routeTree.gen.ts"

export function getRouter() {
  // An address in another case is another address: the guard reads it so.
  return createRouter({ routeTree, caseSensitive: true })
}
