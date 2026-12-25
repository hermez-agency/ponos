/** The installation as a whole: `ponos update` and `ponos extras` — `commands/upkeep.py`. */

import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { ConfigError, inContainer, RUNNER } from "@ponos/core/agent"
import { installCommand, missingChromium } from "@ponos/daemon/browser/chromium.js"
import { tell } from "@ponos/daemon/control.js"
import { check } from "@ponos/daemon/installed/remote.js"
import { restartConsole, update as putNewest } from "@ponos/daemon/installed/update.js"
import { CONTAINER, describe, installed, isStale } from "@ponos/daemon/installed/version.js"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, ok, say } from "../terminal.ts"

const BROWSER = "browser"
const NOT_INSTALLED = "this Ponos was not installed by install.sh: there is nothing here to update"

/** What a run does once an interval, on demand and out loud. */
export async function update(here: Here, given: Values): Promise<number> {
  if (given.flag("environment")) return remade(here)
  if (given.flag("back")) return back(here)
  if (given.has("node")) {
    ok("this Ponos runs on Node already")
    return 0
  }
  const channel = channelOf(here)
  const found = await check(here.state, channel)
  if (found.reason) {
    bad(found.reason)
    return 1
  }
  if (!isStale(found)) {
    ok(`already on the newest version (${found.tag ? `${found.tag}, ` : ""}${found.current.slice(0, 8)})`)
    return 0
  }
  if (given.flag("check")) {
    say(`  ${describe(found)}`)
    say(`  ${dim("ponos update to apply it")}`)
    return 0
  }
  const own = installed()
  const put = await putNewest({ state: here.state, channel, say, own })
  if (!put || !own) return 1
  await tell(join(here.state, "daemon.sock"), "reload")
  await restartConsole(own, here.state)
  ok(`updated to ${put.tag || put.latest.slice(0, 8)}`)
  return 0
}

/** The configured channel; the default one where the file does not read: an update may be what repairs it. */
function channelOf(here: Here): string {
  try {
    return here.read().runner.update_channel
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return RUNNER.update_channel
  }
}

/** `--environment`: the version in use given its Node again. */
function remade(here: Here): number {
  const own = where(here)
  if (!own) return 1
  const done = spawnSync("sh", [join(own.current.root, "setup.sh")], { stdio: "inherit" })
  if (done.status !== 0) return 1
  ok(`${join(own.current.root, ".node")} — Node ${process.versions.node}`)
  return 0
}

function where(here: Here) {
  const own = installed()
  if (own && !inContainer(here.machine)) return own
  bad(inContainer(here.machine) ? CONTAINER : NOT_INSTALLED)
  return null
}

/**
 * `--back`: the last Python version in use again. It is the one that knows how: it stops this
 * one, looks at whether it can read the board as it is now, and starts itself.
 */
function back(here: Here): number {
  const own = where(here)
  if (!own) return 1
  let python = ""
  try {
    const said = JSON.parse(readFileSync(join(own.versions, "crossing.json"), "utf8")) as { python?: unknown }
    if (typeof said.python === "string") python = join(own.versions, said.python)
  } catch {
    // No crossing written down: this Ponos never was a Python one.
  }
  if (!python || !existsSync(join(python, "src", "ponos", "crossing.py"))) {
    bad("there is no Python version to go back to on this machine")
    return 1
  }
  const itsOwn = join(python, ".venv", "bin", "python")
  const done = spawnSync(existsSync(itsOwn) ? itsOwn : "python3", ["-m", "ponos", "update", "--back"], {
    stdio: "inherit",
    env: { ...process.env, PYTHONPATH: join(python, "src") },
  })
  return done.status ?? 1
}

/**
 * `ponos extras`: Ponos's own browser is part of every version, and what is left to choose is
 * its Chromium, a download kept outside them.
 */
export function extras(here: Here, given: Values): number {
  if (inContainer(here.machine)) {
    bad(CONTAINER)
    return 1
  }
  const [action, extra] = [given.text("action"), given.text("extra")]
  if (action === "list") {
    const missing = missingChromium()
    ok(`${BROWSER}: ${missing ? `not installed — ${missing}` : "installed"}`)
    return 0
  }
  if (extra !== BROWSER) {
    bad(extra ? `no \`${extra}\` extra here (it has: ${BROWSER})` : `which extra? (${BROWSER})`)
    return 1
  }
  if (action === "remove") {
    ok("its Chromium is Playwright's, shared with whatever else uses it on this account: `ponos` leaves it there")
    return 0
  }
  if (missingChromium()) {
    const [node = "", ...words] = installCommand()
    const done = spawnSync(node, words, { stdio: "inherit" })
    if (done.status !== 0 || missingChromium()) {
      complain(`the \`${BROWSER}\` extra could not be installed`)
      return 1
    }
  }
  ok(`the \`${BROWSER}\` extra is installed, and every update will keep it`)
  return 0
}
