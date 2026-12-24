import { parseArgs } from "node:util"

import manifest from "../package.json" with { type: "json" }

/** What a command leaves behind it: its exit code, and what it said on each side. */
export interface Outcome {
  code: number
  out?: string
  err?: string
}

/** `ponos …`, on Node: the version and nothing else until PON-877 brings the subcommands. */
export function run(args: string[]): Outcome {
  try {
    const { values } = parseArgs({ args, options: { version: { type: "boolean" } } })
    if (values.version) return { code: 0, out: `ponos ${manifest.version} (TypeScript)` }
  } catch (error) {
    // 2, as argparse: scripts tell a mistyped command from one that failed.
    return { code: 2, err: `ponos: error: ${(error as Error).message}` }
  }
  return { code: 0, out: "usage: ponos [--version]" }
}
