/** `export`, `import` and `migrate`, compared with the installed ones, and each reading the other's archive. */

import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect, test } from "vitest"

import { type Home, home, seed } from "../../console/test/support.ts"
import type { Sides } from "../../console/test/twins.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

/** A port nobody listens on: a console may well answer on the usual one of this machine. */
const QUIET = CONFIGURATION.replace("[web]\n", "[web]\nport = 9\n")

/** A board with something on it, a vault with an entry, and another Ponos with neither. */
async function filled(): Promise<{ from: Lines; to: Lines }> {
  const at = home(QUIET)
  seed(at)
  const from = Lines.on(at)
  await from.same(["vault", "set", "DEPLOY_KEY", "--all-projects"], { stdin: "entry-SECRET-value-42" })
  return { from, to: Lines.on(home(QUIET)) }
}

const root = ({ state }: Home) => dirname(dirname(state))

/** What each program wrote, carried to the other's machine. */
function crossed(from: Sides<Home>, to: Sides<Home>, name: string): void {
  copyFileSync(join(root(from.python), name), join(root(to.built), name))
  copyFileSync(join(root(from.built), name), join(root(to.python), name))
}

test("an archive is written, previewed, merged and refused alike", { timeout: 120_000 }, async () => {
  const { from, to } = await filled()
  const { built } = await from.same(["export", "-o", "HOME/all.zip", "--conversations"])
  expect(built.out).toContain("DEPLOY_KEY")
  expect(built.out).not.toContain("SECRET")
  expect(statSync(join(root(from.homes.built), "all.zip")).mode & 0o077).toBe(0)
  await from.same(["export", "-o", "HOME/some.zip", "--no-tickets", "--skip", "memories"])
  for (const { state } of Object.values(from.homes) as Home[]) mkdirSync(join(dirname(dirname(state)), "folder"))
  await from.same(["export", "-o", "HOME/folder"])
  expect(readdirSync(join(root(from.homes.built), "folder"))).toEqual([expect.stringMatching(/^ponos-export-[\d-]+\.zip$/)])
  await from.same(["export", "-o", "HOME/nowhere/all.zip"], { code: 1 })

  crossed(from.homes, to.homes, "all.zip")
  crossed(from.homes, to.homes, "some.zip")
  await to.same(["import", "HOME/none.zip"], { code: 1 })
  await to.same(["import", "HOME/config/ponos/config.toml"], { code: 1 })
  await to.same(["import", "HOME/some.zip", "--dry-run"])
  await to.same(["import", "HOME/some.zip", "--only", "tickets"])
  await to.same(["import", "HOME/some.zip", "--only", "projects"])
  await to.same(["import", "HOME/all.zip", "--replace"], { code: 1 })
  await to.same(["import", "HOME/all.zip", "--replace", "--dry-run"])
  await to.same(["import", "HOME/all.zip"])
  await to.same(["import", "HOME/all.zip"])
  await to.same(["import", "HOME/all.zip", "--replace", "--yes"])
  to.expectSameTables()
})

test("a Ponos is moved whole, by either program from the other's archive", { timeout: 120_000 }, async () => {
  const { from, to } = await filled()
  await from.same(["migrate"])
  const { built } = await from.same(["migrate", "export", "-o", "HOME/move.tar.gz"])
  expect(built.out).toContain("every secret of this Ponos")
  crossed(from.homes, to.homes, "move.tar.gz")
  await to.same(["migrate", "import", "HOME/none.tar.gz", "--yes"], { code: 1 })
  await to.same(["migrate", "import", "HOME/move.tar.gz"], { code: 1 })
  await to.same(["migrate", "import", "HOME/move.tar.gz", "--dry-run"])
  await to.same(["migrate", "import", "HOME/move.tar.gz", "--yes"])
  await to.same(["migrate", "check"])
  await to.same(["vault", "list"])
  to.expectSameTables()
})
