/**
 * What a session's two askers are answered: `get` for git, as a credential helper, and
 * `token` for the `gh` in front of the machine's own.
 */

import type { Environment } from "@ponos/core/agent"

export interface Asking {
  action: string
  /** What git wrote on the standard input. */
  read: () => Promise<string>
  environment: Environment
  /** A token freshly made for that owner, or "". */
  renew: (owner: string) => Promise<string>
  /** In milliseconds. */
  now?: () => number
}

/** A token lasts an hour, and is replaced this many milliseconds before its end. */
export const RENEW_MS = 600_000

/** The token the session holds while it lasts, a fresh one once it nears its end. */
async function current(owner: string, { environment, renew, now = Date.now }: Asking): Promise<string> {
  const held = environment["GH_TOKEN"] ?? ""
  const lapses = Number(environment["PONOS_GITHUB_LAPSES"]) || 0
  if (held && lapses * 1000 - now() > RENEW_MS) return held
  // An error here would go to the session's terminal, and leave git without the token it has.
  return (await renew(owner).catch(() => "")) || held
}

/** What to print, and the code to leave with. */
export async function credential(asking: Asking): Promise<{ out: string; code: number }> {
  const owner = asking.environment["PONOS_GITHUB_OWNER"] ?? ""
  if (asking.action === "token") {
    const token = await current(owner, asking)
    return { out: token && `${token}\n`, code: token ? 0 : 1 }
  }
  const nothing = { out: "", code: 0 }
  // `store` and `erase`: nothing is kept, so nothing to forget.
  if (asking.action !== "get") return nothing
  const pairs = (await asking.read()).split("\n").map((line) => line.split(/=(.*)/s, 2))
  const asked = new Map(pairs.map(([key = "", value = ""]) => [key, value]))
  if (asked.get("host") !== "github.com") return nothing
  const [first = "", second] = (asked.get("path") ?? "").replace(/^\/+|\/+$/g, "").split("/")
  const token = await current(second === undefined ? owner : first, asking)
  return token ? { out: `username=x-access-token\npassword=${token}\n`, code: 0 } : nothing
}
