/** The installation kept on the newest version, with nobody asking for it. */

import { describe, installed, isDue } from "@ponos/db/versions"

import type { Runner } from "../runner.ts"
import { restartConsole, update } from "./update.ts"

/**
 * Once an update interval, put the newest version in use; whether one was: the daemon restarts
 * on it, a `ponos run` leaves it to the next one. Nothing that runs is
 * touched but the console, which would answer for weeks on the code it started with.
 */
export async function installNewer({ announce, config, dryRun, say, state }: Runner): Promise<boolean> {
  const own = installed()
  const { auto_update: wanted, update_interval_seconds: every } = config.runner
  if (dryRun || !own || !wanted || !isDue(state, every)) return false
  const put = await update({ state, channel: config.runner.update_channel, say, own })
  if (!put) return false
  announce("Ponos updated", describe(put))
  await restartConsole(own, state)
  return true
}
