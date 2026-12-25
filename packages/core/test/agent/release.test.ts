/** What tells an installed version from a checkout: a mistake here opens somebody's real board. */

import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { expect, test } from "vitest"

import { FOLLOW_FILE, installation, isInstalled, release, RELEASE_FILE, releaseIn, TRIAL_VARIABLE, versionsDir } from "../../src/agent/index.ts"

const home = () => mkdtempSync(join(tmpdir(), "release-"))

function unpacked(root: string, said: object = { version: "2.0.0", commit: "c".repeat(40), repository: "https://here" }) {
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, RELEASE_FILE), JSON.stringify(said))
  return releaseIn(root)
}

test("a version is the installed one in its place alone, and never while it is on trial", () => {
  const at = home()
  const machine = installation({ HOME: at })
  const inPlace = unpacked(join(versionsDir(at), "app-cccccccccccc"))
  expect(isInstalled(machine, inPlace)).toBe(true)
  expect(isInstalled(installation({ HOME: at, [TRIAL_VARIABLE]: "1" }), inPlace), "on trial").toBe(false)
  expect(isInstalled(installation({ HOME: home() }), inPlace), "another account's").toBe(false)
  const elsewhere = unpacked(join(home(), "app-cccccccccccc"))
  expect(isInstalled(machine, elsewhere), "unpacked anywhere").toBe(false)
  expect(isInstalled(installation({ HOME: at, PONOS_CONTAINER: "1" }), elsewhere), "the image's").toBe(true)
  expect(isInstalled(installation({ HOME: at, PONOS_CONTAINER: "1" }), null), "a checkout in a container").toBe(false)
  expect(release(), "this very checkout").toBeNull()
})

test("a home reached through a link is the same home", () => {
  const real = realpathSync(home())
  unpacked(join(versionsDir(real), "app-cccccccccccc"))
  const linked = join(home(), "me")
  symlinkSync(real, linked)
  // As Node names it: the module's own path has its links followed, HOME has not.
  const own = releaseIn(join(versionsDir(real), "app-cccccccccccc"))
  expect(isInstalled(installation({ HOME: linked }), own)).toBe(true)
})

test("whoever installed it says what is followed, over what it was packed with", () => {
  const root = home()
  expect(releaseIn(root)).toBeNull()
  expect(unpacked(root)).toMatchObject({ version: "2.0.0", repository: "https://here", branch: "main", pinned: "" })
  writeFileSync(join(root, FOLLOW_FILE), JSON.stringify({ repository: "https://there", branch: "next", pinned: "pinned to 2.0.0" }))
  expect(releaseIn(root)).toMatchObject({ version: "2.0.0", repository: "https://there", branch: "next", pinned: "pinned to 2.0.0" })
})
