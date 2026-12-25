/**
 * `ponos daemon`, on Node.
 *
 * It refuses the state of the installed Ponos (`stateDir`): until the switch (PON-882), it
 * serves a board of its own.
 */

import { foreground } from "./daemon.ts"

await foreground()
