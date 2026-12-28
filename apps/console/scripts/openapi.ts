/**
 * Print the console's OpenAPI schema, without starting one: what the page's types come from.
 *
 *     node scripts/openapi.ts
 *
 * `pnpm run types` hands it to openapi-typescript, which writes `src/lib/api-types.d.ts`.
 */

import manifest from "../package.json" with { type: "json" }
import { openapi } from "../src/server/openapi.ts"

process.stdout.write(`${JSON.stringify(openapi(manifest.version), null, 2)}\n`)
