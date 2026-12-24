import { createRouter } from "@tanstack/react-router"

import { parseSearch, stringifySearch } from "./lib/search.ts"
import { routeTree } from "./routeTree.gen.ts"

/* The server chooses nothing by the query string: a route reads it from the request, and
 * which page of the console it names is the browser's to know. Start spells it again its own
 * way before the router reads it, and an address that then reads otherwise is redirected —
 * to itself, for ever. So the server's router is told of none. */
const SEARCH = import.meta.env.SSR ? { parseSearch: () => ({}), stringifySearch: () => "" } : { parseSearch, stringifySearch }

export function getRouter() {
  // An address in another case is another address: the guard reads it so.
  return createRouter({ routeTree, caseSensitive: true, ...SEARCH })
}
