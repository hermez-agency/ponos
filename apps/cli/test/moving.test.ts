/** `export`, `import` and `migrate`, from one Ponos to another. */

import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect, test } from "vitest"

import { type Home, home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

/** A port nobody listens on: a console may well answer on the usual one of this machine. */
const QUIET = CONFIGURATION.replace("[web]\n", "[web]\nport = 9\n")

/** A board with something on it, a vault with an entry, and another Ponos with neither. */
async function filled(): Promise<{ from: Lines; to: Lines }> {
  const at = home(QUIET)
  seed(at)
  const from = new Lines(at)
  await from.say(["vault", "set", "DEPLOY_KEY", "--all-projects"], { stdin: "entry-SECRET-value-42" })
  return { from, to: new Lines(home(QUIET)) }
}

const root = ({ state }: Home) => dirname(dirname(state))

/** What one wrote, carried to the other's machine. */
const carried = (from: Lines, to: Lines, name: string) => copyFileSync(join(root(from.home), name), join(root(to.home), name))

test("an archive is written, previewed, merged and refused", { timeout: 120_000 }, async () => {
  const { from, to } = await filled()
  const said = await from.say(["export", "-o", "HOME/all.zip", "--conversations"])
  expect(said.out).toContain("DEPLOY_KEY")
  expect(said.out).not.toContain("SECRET")
  expect(statSync(join(root(from.home), "all.zip")).mode & 0o077).toBe(0)
  await from.say(["export", "-o", "HOME/some.zip", "--no-tickets", "--skip", "memories"])
  mkdirSync(join(root(from.home), "folder"))
  await from.say(["export", "-o", "HOME/folder"])
  expect(readdirSync(join(root(from.home), "folder"))).toEqual([expect.stringMatching(/^ponos-export-[\d-]+\.zip$/)])
  await from.say(["export", "-o", "HOME/nowhere/all.zip"], { code: 1 })

  carried(from, to, "all.zip")
  carried(from, to, "some.zip")
  await to.say(["import", "HOME/none.zip"], { code: 1 })
  await to.say(["import", "HOME/config/ponos/config.toml"], { code: 1 })
  await to.say(["import", "HOME/some.zip", "--dry-run"])
  await to.say(["import", "HOME/some.zip", "--only", "tickets"])
  await to.say(["import", "HOME/some.zip", "--only", "projects"])
  await to.say(["import", "HOME/all.zip", "--replace"], { code: 1 })
  await to.say(["import", "HOME/all.zip", "--replace", "--dry-run"])
  await to.say(["import", "HOME/all.zip"])
  await to.say(["import", "HOME/all.zip"])
  await to.say(["import", "HOME/all.zip", "--replace", "--yes"])
  to.expectKeptTables()
})

test("a Ponos is moved whole", { timeout: 120_000 }, async () => {
  const { from, to } = await filled()
  await from.say(["migrate"])
  const said = await from.say(["migrate", "export", "-o", "HOME/move.tar.gz"])
  expect(said.out).toContain("every secret of this Ponos")
  carried(from, to, "move.tar.gz")
  await to.say(["migrate", "import", "HOME/none.tar.gz", "--yes"], { code: 1 })
  await to.say(["migrate", "import", "HOME/move.tar.gz"], { code: 1 })
  await to.say(["migrate", "import", "HOME/move.tar.gz", "--dry-run"])
  await to.say(["migrate", "import", "HOME/move.tar.gz", "--yes"])
  await to.say(["migrate", "check"])
  await to.say(["vault", "list"])
  to.expectKeptTables()
})
