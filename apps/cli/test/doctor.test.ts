/** `ponos doctor`: its checks, in their words, and its verdict. */

import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect, test } from "vitest"

import { type Home, home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines, type Said } from "./lines.ts"

const QUIET = CONFIGURATION.replace("[web]\n", "[web]\nport = 9\n")
const root = ({ state }: Home) => dirname(dirname(state))
const configured = ({ config }: Home, text: string) => writeFileSync(join(config, "config.toml"), text)

function lines(text = QUIET, filled = false): Lines {
  const at = home(text)
  if (filled) seed(at)
  // It asks the remote of this very clone for a newer version: no network here.
  Object.assign(at.environment, { GIT_ALLOW_PROTOCOL: "file" })
  mkdirSync(join(root(at), "workspace"), { recursive: true })
  configured(at, text.replace("[runner]\n", `[runner]\nworkspace_root = "${join(root(at), "workspace")}"\n`))
  return new Lines(at)
}

/** Whether Ponos's own browser is there is this machine's. */
const OF_THIS_MACHINE = /^ {2}. Ponos's browser:|^ {4}- Install it.*install chromium/
/** The clone it runs from, what it adds under it included: no remote, a detached HEAD… */
const VERSION = /^ {2}(?:. )?Version:.*\n(?: {4}.*\n)*/gm

/** How busy it is, which a suite run in parallel changes by itself. */
const BUSY = /^ {2}(?:. )?(?:Load|Memory|Disk space): .*\b(?:cores|available|free)\b.*\n(?: {4}.*\n)*/gm

/** Without what is of the moment, or of the machine these cases run on. */
function settled({ out }: Said, at: Home): string[] {
  return out
    .replaceAll(VERSION, "")
    .replaceAll(BUSY, "")
    .replaceAll(root(at), "HOME")
    // Three of them are named, in the order the disk lists them.
    .replace(/(entries in \S+ can be read by other accounts) \(.*\)/, "$1")
    .replaceAll(/\b\d+ (cores|workers)\b/g, "N $1")
    .replaceAll(/git version [\d.]+\d/g, "git version N")
    .replaceAll(/\b(logs|holds) \d+ B/g, "$1 N B")
    .replaceAll(/[\d.]+ \w+ on disk and [\d.]+ \w+ of/g, "N on disk and N of")
    .split("\n")
    .filter((line) => !OF_THIS_MACHINE.test(line))
}

async function kept(at: Lines) {
  const said = await at.type(["doctor"])
  expect({ out: settled(said, at.home), err: said.err, code: said.code }).toMatchSnapshot()
  return said
}

test("its checks, in their words, with their verdict", { timeout: 60_000 }, async () => {
  const fresh = lines()
  const { code, out } = await kept(fresh)
  expect(code).toBe(1)
  for (const group of ["Configuration", "Board", "GitHub", "Claude", "Projects", "Machine", "Settings"]) expect(out).toContain(`${group}\n`)
  expect(out).toContain("  ✗ Claude Code: Claude Code is not installed on this machine.\n    `claude` is not on the PATH of the runner.\n    - ")
  expect(out).toMatch(/\n\n\d+ problem\(s\) to fix\.\n$/)

  // What a choice of the file, a key left in clear or an entry given to nobody add to it.
  const file = join(fresh.home.config, "config.toml")
  writeFileSync(
    file,
    `${readFileSync(file, "utf8").replace("[runner]\n", '[runner]\nideas_schedule = "cron"\nideas_cron = "every day"\nforce_validated = ["code"]\n')}email = "me@example.com"\n[budget]\ndaily_usd = 15\n`,
  )
  await fresh.say(["vault", "set", "DEPLOY_KEY"], { stdin: "entry-SECRET-value-42" })
  const after = await kept(fresh)
  expect(after.out).toContain("Granted to no project, so given to no session: DEPLOY_KEY.")
  expect(after.out).not.toContain("SECRET")
})

test("a project's own clone and rights are looked at", { timeout: 60_000 }, async () => {
  const at = lines(QUIET, true)
  const board = new DatabaseSync(join(at.home.state, "ponos.db"))
  board.exec(`INSERT INTO board_pages (id, collection, title, properties, created, edited) SELECT '${"5".repeat(32)}', collection, 'Site', '{"Repository":"acme/site"}', created, edited FROM board_pages WHERE collection = 'projects' LIMIT 1`)
  board.close()
  const { out } = await kept(at)
  expect(out).toContain("  ! Local copy of Site: No local copy of Site yet: it is cloned when its first ticket starts.\n")
  expect(out, "a project has a repository, so GitHub counts").toContain("  ✗ GitHub access: ")
})

test("a configuration that does not read stops it, with the line at fault", { timeout: 60_000 }, async () => {
  const at = lines()
  for (const text of ["[runner]\nmax_concurent = 4\n", '[runner]\n\n[web]\nport = "eighty"\n']) {
    configured(at.home, text)
    const said = await at.say(["doctor"], { code: 2 })
    expect(said.out).toMatch(/config\.toml, line [24]: /)
    expect(said.out, "nothing after it is asked").not.toContain("Machine")
  }
})

test("a database of a newer Ponos is the one thing said, and how to go back", { timeout: 60_000 }, async () => {
  const at = lines()
  await at.say(["list"])
  const board = new DatabaseSync(join(at.home.state, "ponos.db"))
  board.exec("PRAGMA user_version = 9999")
  board.close()
  const said = await at.type(["doctor"])
  expect(said.code).toBe(1)
  expect(said.out).toContain("Machine\n  ✗ Local database: The local database cannot be used.\n")
  expect(said.out).toContain("1 problem(s) to fix.")
})

test("--tighten closes the state directory, whatever the configuration says", { timeout: 60_000 }, async () => {
  const at = lines("[runner]\nnot_a_key = 1\n")
  const { state } = at.home
  mkdirSync(join(state, "logs"), { recursive: true })
  writeFileSync(join(state, "logs", "run.sh"), "#!/bin/sh\n")
  chmodSync(join(state, "logs", "run.sh"), 0o775)
  writeFileSync(join(state, "orca.lock"), "")
  chmodSync(join(state, "orca.lock"), 0o664)
  const said = await at.say(["doctor", "--tighten"])
  expect(said.out).toMatch(/2 entries tightened — modes only, nothing removed/)
  expect(statSync(join(state, "logs", "run.sh")).mode & 0o777).toBe(0o700)
})
