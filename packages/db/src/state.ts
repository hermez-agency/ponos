import { homedir } from "node:os"
import { join, resolve } from "node:path"

export class RealStateRefused extends Error {}

/**
 * Where a rewrite's process keeps its state — never where the installed Ponos does.
 *
 * The Python daemon and its console run on `~/.local/state/ponos` until the
 * switch, and two daemons on one board claim the same ticket twice. So the
 * directory has to be named, and the installation's is refused even by name.
 * PON-882 is what lifts this.
 */
export function stateDir(environment: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  const base = environment["XDG_STATE_HOME"]
  const real = join(home, ".local", "state", "ponos")
  const asked = base ? resolve(base, "ponos") : real
  if (asked === real) {
    throw new RealStateRefused(
      `${real} belongs to the installed Ponos: set XDG_STATE_HOME=$(mktemp -d) for a state of its own`,
    )
  }
  return asked
}
