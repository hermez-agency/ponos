import { realpathSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"

export class RealStateRefused extends Error {}

function installed(home: string): string {
  return join(home, ".local", "state", "ponos")
}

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
  const real = installed(home)
  const asked = base ? resolve(base, "ponos") : real
  if (asked === real) {
    throw new RealStateRefused(
      `${real} belongs to the installed Ponos: set XDG_STATE_HOME=$(mktemp -d) for a state of its own`,
    )
  }
  return asked
}

/** The path with its links followed, as far as it exists. */
function followed(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    const parent = dirname(path)
    return parent === path ? path : join(followed(parent), basename(path))
  }
}

/**
 * The same refusal for a file named outright, links followed: whoever opens one to write
 * asks. The configuration is refused with the state: the Python saves it too.
 */
export function refuseInstalled(location: string, home = homedir()): void {
  const asked = `${followed(resolve(location))}/`
  const theirs = [installed(home), join(home, ".config", "ponos")]
  if (theirs.some((folder) => asked.startsWith(`${followed(folder)}/`))) {
    throw new RealStateRefused(`${location} belongs to the installed Ponos: work on a copy of it`)
  }
}
