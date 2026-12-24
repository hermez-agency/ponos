/**
 * What the build wrote, served: the files under `/static/`, where an installed app already
 * looks for them, and the worker at `/sw.js`, whose place is what gives it the whole console.
 */

import { staticMiddleware } from "srvx/static"

import { html as page, refused } from "./answers.ts"
import { IMMUTABLE, WORKER_POLICY } from "./policy.ts"

const STATIC = "/static/"
const WORKER = "/sw.js"

/** What draws a request that names no built file. */
type Next = () => Response | Promise<Response>

export function builtFiles(dir: string) {
  const files = staticMiddleware({ dir, renderHTML: ({ html }) => page(html) })
  return async (request: Request, next: Next): Promise<Response> => {
    const { pathname, origin } = new URL(request.url)
    const worker = pathname === WORKER
    if (!worker && !pathname.startsWith(STATIC)) return next()
    const name = worker ? pathname.slice(1) : pathname.slice(STATIC.length)
    const missing = () => refused(404, `no such file: ${decodeURIComponent(name)}`)
    const asked = new Request(new URL(`/${name}`, origin), { headers: request.headers })
    const response = await files(asked, missing)
    if (!response.ok) return response
    const { headers } = response
    if (name.startsWith("assets/")) headers.set("Cache-Control", IMMUTABLE)
    if (name === "sw.js") headers.set("Content-Security-Policy", WORKER_POLICY)
    if (name.endsWith(".webmanifest")) headers.set("Content-Type", "application/manifest+json")
    return response
  }
}
