/** The process that outlives the run to wait for a click, started by `notify.ts`. */

import { stateDir } from "@ponos/db"

import { openJournal } from "../log.ts"
import { follow, type Followed } from "./follow.ts"

// What it is given holds no key: its parent masked it.
openJournal({ state: stateDir, mask: (text) => text })
await follow(JSON.parse(process.argv[2] ?? "{}") as Followed)
// `xdg-open` may be the browser itself: not waited for.
process.exit(0)
