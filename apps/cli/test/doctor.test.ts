/** `ponos doctor`, compared with the installed one, and what it says where the two part on purpose. */

import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect, test } from "vitest"

import { type Home, home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines, type Said } from "./lines.ts"

const QUIET = CONFIGURATION.replace("[web]\n", "[web]\nport = 9\n")
/** The two programs run beside each other: neither holds the workspace folder of this account. */
const root = ({ state }: Home) => dirname(dirname(state))
const sides = ({ homes }: Lines) => Object.values(homes) as Home[]
const configured = ({ config }: Home, text: string) => writeFileSync(join(config, "config.toml"), text)

function lines(text = QUIET, filled = false): Lines {
  const at = home(text)
  if (filled) seed(at)
  // The Python asks the remote of this very clone for a newer version: no network here.
  Object.assign(at.environment, { GIT_ALLOW_PROTOCOL: "file" })
  const both = Lines.on(at)
  for (const one of sides(both)) {
    mkdirSync(join(root(one), "workspace"), { recursive: true })
    configured(one, text.replace("[runner]\n", `[runner]\nworkspace_root = "${join(root(one), "workspace")}"\n`))
  }
  return both
}

/**
 * What the two say otherwise, each written in parite.md: Playwright comes with this one, the
 * versions are two, and there is no Python here to look after.
 */
const APART = /^ {2}. Ponos's browser:|^ {4}- Install it.*install chromium|Python environment:/
/** The Python asks its own clone, so what it adds under it is of that checkout: no remote, a detached HEAD… */
const VERSION = /^ {2}(?:. )?Version:.*\n(?: {4}.*\n)*/gm

/** What was read a moment apart, or of the machine these cases run on. */
function alike({ out }: Said, at: Home): string[] {
  return out
    .replaceAll(VERSION, "")
    .replaceAll(root(at), "HOME")
    .replaceAll(/\d+ MB (free|available)/g, "N MB $1")
    .replaceAll(/Load [\d.]+ on/g, "Load N on")
    // Three of them are named, in the order the disk lists them.
    .replace(/(entries in \S+ can be read by other accounts) \(.*\)/, "$1")
    .replaceAll(/[\d.]+ \w+ on disk and [\d.]+ \w+ of/g, "N on disk and N of")
    .split("\n")
    .filter((line) => !APART.test(line))
}

async function compared(both: Lines) {
  const { built, python } = await both.both(["doctor"])
  expect(alike(built, both.homes.built)).toEqual(alike(python, both.homes.python))
  expect([built.err, built.code]).toEqual([python.err, python.code])
  return built
}

test("the same checks, in the same words, with the same verdict", { timeout: 60_000 }, async () => {
  const fresh = lines()
  const { code, out } = await compared(fresh)
  expect(code).toBe(1)
  for (const group of ["Configuration", "Board", "GitHub", "Claude", "Projects", "Machine", "Settings"]) expect(out).toContain(`${group}\n`)
  expect(out).toContain("  ✗ Claude Code: Claude Code is not installed on this machine.\n    `claude` is not on the PATH of the runner.\n    - ")
  expect(out).toMatch(/\n\n\d+ problem\(s\) to fix\.\n$/)

  // What a choice of the file, a key left in clear or an entry given to nobody add to it.
  for (const one of sides(fresh)) {
    const file = join(one.config, "config.toml")
    writeFileSync(
      file,
      `${readFileSync(file, "utf8").replace("[runner]\n", '[runner]\nideas_schedule = "cron"\nideas_cron = "every day"\nforce_validated = ["code"]\n')}email = "me@example.com"\n[budget]\ndaily_usd = 15\n`,
    )
  }
  await fresh.same(["vault", "set", "DEPLOY_KEY"], { stdin: "entry-SECRET-value-42" })
  const after = await compared(fresh)
  expect(after.out).toContain("Granted to no project, so given to no session: DEPLOY_KEY.")
  expect(after.out).not.toContain("SECRET")
})

test("a project's own clone and rights are looked at here, where the Python passes over them", { timeout: 60_000 }, async () => {
  const both = lines(QUIET, true)
  for (const { state } of sides(both)) {
    const board = new DatabaseSync(join(state, "ponos.db"))
    board.exec(`INSERT INTO board_pages (id, collection, title, properties, created, edited) SELECT '${"5".repeat(32)}', collection, 'Site', '{"Repository":"acme/site"}', created, edited FROM board_pages WHERE collection = 'projects' LIMIT 1`)
    board.close()
  }
  const { built, python } = await both.both(["doctor"])
  const [ours, theirs] = [alike(built, both.homes.built), alike(python, both.homes.python)]
  expect(theirs.filter((line) => !ours.includes(line)).filter((line) => !/problem\(s\)|GitHub/.test(line))).toEqual([])
  expect(built.out).toContain("  ! Local copy of Site: No local copy of Site yet: it is cloned when its first ticket starts.\n")
  expect(built.out, "a project has a repository, so GitHub counts").toContain("  ✗ GitHub access: ")
  expect(python.out).not.toContain("Local copy of")
})

test("a configuration that does not read stops it, with the line at fault", { timeout: 60_000 }, async () => {
  const both = lines()
  for (const text of ["[runner]\nmax_concurent = 4\n", '[runner]\n\n[web]\nport = "eighty"\n']) {
    for (const one of sides(both)) configured(one, text)
    const { built } = await both.same(["doctor"], { code: 2 })
    expect(built.out).toMatch(/config\.toml, line [24]: /)
    expect(built.out, "nothing after it is asked").not.toContain("Machine")
  }
})

test("a database of a newer Ponos is the one thing said, and how to go back", { timeout: 60_000 }, async () => {
  const both = lines()
  await both.same(["list"])
  const { built } = both.homes
  const file = join(built.state, "ponos.db")
  const board = new DatabaseSync(file)
  board.exec("PRAGMA user_version = 9999")
  board.close()
  const { built: said } = await both.both(["doctor"])
  expect(said.code).toBe(1)
  expect(said.out).toContain("Machine\n  ✗ Local database: The local database cannot be used.\n")
  expect(said.out).toContain("1 problem(s) to fix.")
})

test("--tighten closes the state directory, whatever the configuration says", { timeout: 60_000 }, async () => {
  const both = lines("[runner]\nnot_a_key = 1\n")
  for (const { state } of sides(both)) {
    mkdirSync(join(state, "logs"), { recursive: true })
    writeFileSync(join(state, "logs", "run.sh"), "#!/bin/sh\n")
    chmodSync(join(state, "logs", "run.sh"), 0o775)
    writeFileSync(join(state, "orca.lock"), "")
    chmodSync(join(state, "orca.lock"), 0o664)
  }
  const { built } = await both.same(["doctor", "--tighten"])
  expect(built.out).toMatch(/2 entries tightened — modes only, nothing removed/)
  expect(statSync(join(both.homes.built.state, "logs", "run.sh")).mode & 0o777).toBe(0o700)
})
