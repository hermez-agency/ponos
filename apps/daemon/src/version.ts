import { running } from "@ponos/core/agent"

import manifest from "../package.json" with { type: "json" }

/** What `ponos --version` says: the number and the commit, `0.1.0+1a2b3c4`. */
export const version = (): string => running(manifest.version).version
