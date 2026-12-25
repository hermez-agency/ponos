/**
 * Whether Ponos's own browser can start here — the half of `browser.py` that never starts one.
 *
 * Playwright is loaded when somebody asks, and not with the daemon: a machine whose tickets
 * never browse never pays for it. Its Chromium is the one thing an installation may lack, a
 * download of its own which Playwright knows the place of.
 */

import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"

const require = createRequire(import.meta.url)

type Playwright = typeof import("playwright-core")

/** Playwright, loaded now. */
export const playwright = (): Playwright => require("playwright-core") as Playwright

/** Why Ponos's browser cannot start here, "" when it can. */
export function missingChromium(): string {
  try {
    return existsSync(playwright().chromium.executablePath()) ? "" : "Playwright's Chromium is not downloaded"
  } catch {
    // No Chromium for this system, or an installation without its packages.
    return "Playwright cannot be loaded here"
  }
}

/** What downloads it, for the very Playwright that will start it. */
export function installCommand(): string[] {
  return [process.execPath, join(dirname(require.resolve("playwright-core/package.json")), "cli.js"), "install", "chromium"]
}
