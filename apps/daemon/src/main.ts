/**
 * `ponos daemon`, on Node.
 *
 * From a checkout, it refuses the state of the installed Ponos (`stateDir`) and serves a board
 * of its own.
 */

import { foreground } from "./daemon.ts"

await foreground()
