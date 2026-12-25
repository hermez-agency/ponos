/**
 * Print the rewritten console's OpenAPI schema, without starting one: what `scripts/openapi.py`
 * prints of the Python's.
 *
 *     node scripts/openapi.ts
 *
 * `pnpm run types` still reads the Python's: it is the console that is installed. The day it
 * goes, this is what the page's types come from.
 */

import manifest from "../package.json" with { type: "json" }
import { openapi } from "../src/server/openapi.ts"

process.stdout.write(`${JSON.stringify(openapi(manifest.version), null, 2)}\n`)
