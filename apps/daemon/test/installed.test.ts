/**
 * An installation of its own, updated from a remote of its own: `test_update.py` for a version
 * that is an archive. What only two real versions show is in `packaging/proof/`.
 */

import { execFileSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { basename, join, resolve } from "node:path"

import { releaseIn, which } from "@ponos/core/agent"
import { flock, installing, openPrivate } from "@ponos/db"
import { describe, installed, type Installed, isDue, isStale, look, remember, remembered, waiting } from "@ponos/db/versions"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { launcher, leftAlone, writeLauncher, writeUnits } from "../src/installed/files.ts"
import { check, versionsOf } from "../src/installed/remote.ts"
import { prune, restartConsole, update } from "../src/installed/update.ts"

const ROOT = resolve(import.meta.dirname, "../../..")
let home: string
let state: string

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "installed-")))
  state = join(home, "state")
  vi.stubEnv("HOME", home)
  vi.stubEnv("XDG_CONFIG_HOME", join(home, "config"))
  // No systemctl: a test that reloads this machine's units went too far.
  const tools = join(home, "bin")
  mkdirSync(tools)
  for (const tool of ["git", "sh", "tar", "gzip", "flock", "mkdir", "chmod", "dirname"]) symlinkSync(which(tool) || `/bin/${tool}`, join(tools, tool))
  vi.stubEnv("PATH", tools)
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

const git = (cwd: string, ...words: string[]) => {
  const who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "init.defaultBranch=main"]
  return execFileSync("git", [...who, ...words], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()
}

/** What `scripts/pack.mjs` makes, as far as an update looks: its Node answers `trial`. */
function version(root: string, { commit, number = "2.0.0", trial = "exit 0", repository }: { commit: string; number?: string; trial?: string; repository: string }) {
  for (const folder of ["bin", "systemd", "dist"]) mkdirSync(join(root, folder), { recursive: true })
  writeFileSync(join(root, "release.json"), JSON.stringify({ version: number, commit, repository }))
  writeFileSync(join(root, "bin", "ponos.in"), readFileSync(join(ROOT, "bin", "ponos.in")))
  for (const unit of ["ponos", "ponos-web", "ponos-tailscale"]) {
    writeFileSync(join(root, "systemd", `${unit}.service.in`), readFileSync(join(ROOT, "systemd", `${unit}.service.in`)))
  }
  const node = `mkdir -p "$here/.node/bin"; printf '#!/bin/sh\\n${trial}\\n' > "$here/.node/bin/node"; chmod +x "$here/.node/bin/node"`
  writeFileSync(join(root, "setup.sh"), `here=$(dirname "$0"); ${node}\n`)
}

interface Remote {
  own: Installed
  /** A commit on `main`, tagged and published as that release when `tag` says one. */
  land: (tag?: string, trial?: string) => string
}

async function installation(): Promise<Remote> {
  const work = join(home, "work")
  const releases = join(home, "releases")
  mkdirSync(work)
  git(work, "init", "--quiet")
  const land = (tag = "", trial = "exit 0") => {
    git(work, "commit", "--quiet", "--allow-empty", "-m", `Lands ${tag || "a commit"}`)
    const commit = git(work, "rev-parse", "HEAD")
    if (tag) {
      git(work, "tag", tag)
      const packed = join(home, "packed", `ponos-${tag}`)
      version(packed, { commit, number: tag, trial, repository: work })
      mkdirSync(join(releases, tag), { recursive: true })
      const archive = join(releases, tag, `ponos-${tag}.tar.gz`)
      execFileSync("tar", ["-czf", archive, "-C", join(home, "packed"), `ponos-${tag}`])
      writeFileSync(`${archive}.sha256`, `${createHash("sha256").update(readFileSync(archive)).digest("hex")}  ponos\n`)
    }
    return commit
  }
  const server = createServer((asked, answer) => {
    const path = join(releases, asked.url ?? "")
    if (existsSync(path)) answer.end(readFileSync(path))
    else answer.writeHead(404).end()
  }).listen(0, "127.0.0.1")
  await new Promise((ready) => server.once("listening", ready))
  const address = server.address()
  vi.stubEnv("PONOS_RELEASES", `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`)
  const commit = land("2.0.0")
  const versions = join(home, ".local", "share", "ponos")
  const first = join(versions, `app-${commit.slice(0, 12)}`)
  version(first, { commit, repository: work })
  symlinkSync(basename(first), join(versions, "app"))
  const own = installed(releaseIn(first), home)
  if (!own) throw new Error("it is not seen as installed")
  writeLauncher(own.app)
  return { own, land }
}

const inUse = ({ app }: Installed) => releaseIn(realpathSync(app))?.version
const putNewest = (own: Installed, channel = "release", said: string[] = []) => update({ state, channel, own, say: (line) => said.push(line) })

test("a release is three numbers, without the `v` of the Python's nor the end of a candidate's", () => {
  const tags = ["v9.0.0", "2.0.0", "2.10.0", "2.9.3", "3.0.0-rc1", "2.10.1-next.9", "2.10.1-next.10", "main"]
  expect(versionsOf(tags)).toEqual(["2.10.0", "2.9.3", "2.0.0"])
  expect(versionsOf(["v1.0.1"])).toEqual([])
  expect(versionsOf([...tags, "2.10.1"], "next")).toEqual(["2.10.1", "2.10.1-next.10", "2.10.1-next.9", "2.10.0", "2.9.3", "2.0.0"])
})

test("a stable installation never sees a micro-version, one on `next` takes it, then the stable", async () => {
  const { land, own } = await installation()
  land("2.0.1-next.9")
  land("2.0.1-next.10")
  expect(isStale(await check(state, "release", own))).toBe(false)
  expect(await putNewest(own)).toBeNull()
  expect(await putNewest(own, "next")).toMatchObject({ tag: "2.0.1-next.10" })
  const now = () => installed(releaseIn(realpathSync(own.app)), home)
  expect(inUse(own)).toBe("2.0.1-next.10")

  // Back on `release`, it stays there until a stable contains it.
  const back = await check(state, "release", now())
  expect([isStale(back), back.reason, back.tag]).toEqual([false, "", ""])
  land("2.0.1")
  expect(await check(state, "next", now())).toMatchObject({ tag: "2.0.1", behind: 1 })
  expect(await update({ state, channel: "release", own: now(), say: () => {} })).toMatchObject({ tag: "2.0.1" })
  expect(inUse(own)).toBe("2.0.1")
})

test("from `main` to `next`, nothing goes back, and the next micro-version is taken", async () => {
  const { land, own } = await installation()
  land("2.0.1-next.1")
  const ahead = { ...own, current: { ...own.current, commit: land() } }
  expect(isStale(await check(state, "next", ahead))).toBe(false)
  land("2.0.1-next.2")
  expect(await check(state, "next", ahead)).toMatchObject({ tag: "2.0.1-next.2", behind: 1 })
})

test("a micro-version whose archive is not out is passed over for the one before", async () => {
  const { land, own } = await installation()
  land("2.0.1-next.1")
  land("2.0.1-next.2")
  rmSync(join(home, "releases", "2.0.1-next.2"), { recursive: true })
  expect(await check(state, "next", own)).toMatchObject({ tag: "2.0.1-next.1", reason: "" })
  rmSync(join(home, "releases", "2.0.1-next.1"), { recursive: true })
  expect(isStale(await check(state, "next", own))).toBe(false)
})

test("an installation follows the releases, and its branch when told to", async () => {
  const { land, own } = await installation()
  expect(isStale(await check(state, "release", own))).toBe(false)
  const next = land()
  expect(isStale(await check(state, "release", own)), "a commit is no release").toBe(false)
  expect(await check(state, "main", own)).toMatchObject({ latest: next, tag: "", behind: 1, commits: ["Lands a commit"] })
  land("2.0.1")
  const found = await check(state, "release", own)
  expect(found).toMatchObject({ tag: "2.0.1", behind: 2, reason: "" })
  expect(describe(found)).toMatch(/^[0-9a-f]{8} → 2\.0\.1 \([0-9a-f]{8}\)$/)
  expect(remembered(state), "written down for the header and the next run").toEqual(found)
})

test("looks at the remote take turns in the repository of commits, and none is refused", async () => {
  const { land, own } = await installation()
  land("2.0.1")
  const held = openPrivate(join(own.versions, "source.lock"), "a")
  flock(held, { wait: true })
  const looks = [1, 2, 3].map(() => check(state, "release", own))
  await new Promise((ready) => setTimeout(ready, 400))
  expect(existsSync(join(own.versions, "source.git")), "somebody else is fetching").toBe(false)
  closeSync(held)
  expect((await Promise.all(looks)).map(({ tag, reason }) => [tag, reason])).toEqual(looks.map(() => ["2.0.1", ""]))
})

test("an installation whose home is reached through a link is still followed", async () => {
  const { land, own } = await installation()
  const linked = `${home}-link`
  symlinkSync(home, linked)
  try {
    const seen = installed(releaseIn(own.current.root), linked)
    expect(seen).toEqual(own)
    land("2.0.1")
    expect(isStale(await check(state, "release", seen))).toBe(true)
  } finally {
    rmSync(linked)
  }
})

test("an installation past the newest release is not taken back to it, and a pinned one is left alone", async () => {
  const { land, own } = await installation()
  const ahead = { ...own, current: { ...own.current, commit: land() } }
  expect(isStale(await check(state, "release", ahead))).toBe(false)
  land("2.0.1")
  const pinned = { ...own, current: { ...own.current, pinned: "pinned to 2.0.0" } }
  expect(await check(state, "release", pinned)).toMatchObject({ latest: "", reason: "pinned to 2.0.0 — nothing to follow" })
  expect(await check(state, "release", null)).toMatchObject({ reason: expect.stringContaining("not installed by install.sh") })
})

test("a remote out of reach is an answer, asked again an interval later", async () => {
  const { own } = await installation()
  expect(isDue(state, 3600), "never looked").toBe(true)
  const lost = { ...own, current: { ...own.current, repository: join(home, "nowhere") } }
  expect(await check(state, "release", lost)).toMatchObject({ latest: "", reason: expect.stringContaining("version not checked") })
  expect(isDue(state, 3600)).toBe(false)
  expect(isDue(state, 0)).toBe(true)
})

test("a newer release is put in use beside the one before, which is kept with the Python one it came from", async () => {
  const { land, own } = await installation()
  const before = basename(realpathSync(own.app))
  for (const name of ["app-forgotten", "app-python"]) mkdirSync(join(own.versions, name))
  writeFileSync(join(own.versions, "crossing.json"), JSON.stringify({ python: "app-python" }))
  writeFileSync(join(own.current.root, "follow.json"), JSON.stringify({ branch: "next" }))
  const commit = land("2.0.1")
  expect(await putNewest(own)).toMatchObject({ tag: "2.0.1", latest: commit })
  expect(inUse(own)).toBe("2.0.1")
  expect(releaseIn(realpathSync(own.app))?.branch, "what it follows goes with it").toBe("next")
  const left = readdirSync(own.versions).filter((name) => name.startsWith("app-"))
  expect(left.toSorted()).toEqual(["app-python", before, `app-${commit.slice(0, 12)}`].toSorted())
  expect(isStale(waiting(state, installed(releaseIn(realpathSync(own.app)), home)))).toBe(false)
})

test("a release that fails on the copy of the board, or that is not the one published, changes nothing", async () => {
  const { land, own } = await installation()
  land("2.0.1", "echo no such column >&2; exit 1")
  const said: string[] = []
  expect(await putNewest(own, "release", said)).toBeNull()
  expect(said.join("\n")).toContain("the new version does not start: no such column — still on")
  land("2.0.2")
  writeFileSync(join(home, "releases", "2.0.2", "ponos-2.0.2.tar.gz.sha256"), `${"0".repeat(64)}  ponos\n`)
  expect(await putNewest(own, "release", said)).toBeNull()
  expect(said.join("\n")).toContain("the SHA-256 is not the one published")
  expect(inUse(own)).toBe("2.0.0")
  expect(readdirSync(own.versions).filter((name) => name.startsWith("app-"))).toHaveLength(1)
})

test("two do not install at once", async () => {
  const { land, own } = await installation()
  land("2.0.1")
  const held = installing(state)
  const said: string[] = []
  expect(await putNewest(own, "release", said)).toBeNull()
  held.release()
  expect(said.join("\n")).toContain("already being installed")
})

test("the last look is forgotten once another version is in use", async () => {
  const { own } = await installation()
  const [current, latest] = [own.current.commit, "b".repeat(40)]
  remember(state, look({ current, latest, tag: "2.0.1" }))
  expect(isStale(waiting(state, own))).toBe(true)
  expect(waiting(state, { ...own, current: { ...own.current, commit: latest } })).toMatchObject({ current: latest, tag: "2.0.1" })
})

test("a Node none of the versions kept runs on is dropped with them", () => {
  const versions = join(home, "versions")
  for (const name of ["node/node-old", "node/node-new", "app-old", "app-new"]) mkdirSync(join(versions, name), { recursive: true })
  symlinkSync("../node/node-old", join(versions, "app-old", ".node"))
  symlinkSync("../node/node-new", join(versions, "app-new", ".node"))
  prune(versions, [join(versions, "app-new")])
  expect(readdirSync(join(versions, "node"))).toEqual(["node-new"])
  expect(readdirSync(versions).toSorted()).toEqual(["app-new", "node"])
})

test("with no systemd, the console install.sh started is stopped and started from the version in use", async () => {
  const { own } = await installation()
  const web = join(state, "web")
  mkdirSync(web, { recursive: true })
  for (const tool of ["ps", "nohup", "sleep"]) symlinkSync(which(tool) || `/bin/${tool}`, join(home, "bin", tool))
  writeFileSync(join(home, "bin", "systemctl"), "#!/bin/sh\nexit 1\n", { mode: 0o755 }) // there, with no session behind it
  const binary = join(home, ".local", "bin", "ponos")
  writeFileSync(binary, `${readFileSync(binary, "utf8").replace(/^exec .*$/m, "")}\nprintf '%s' "$APP_DIR $*" > "${home}/started"\n`)
  const server = join(own.versions, "app-before", "node_modules", "@ponos", "console", "server.js")
  mkdirSync(resolve(server, ".."), { recursive: true })
  writeFileSync(server, "setInterval(() => {}, 1000)")
  const old = spawn(process.execPath, [server], { stdio: "ignore" })
  const ended = new Promise((over) => old.once("exit", (_code, signal) => over(signal)))
  try {
    writeFileSync(join(web, "serve.pid"), `${process.pid}\n`)
    await restartConsole(own, state)
    expect(existsSync(join(home, "started")), "the number is somebody else's now").toBe(false)
    writeFileSync(join(web, "serve.pid"), `${old.pid}\n`)
    await restartConsole(own, state)
    expect(await ended).toBe("SIGTERM")
    await vi.waitFor(() => expect(readFileSync(join(home, "started"), "utf8")).toBe(`${own.current.root} service run`))
    expect(readFileSync(join(web, "serve.pid"), "utf8")).not.toBe(`${old.pid}\n`)
  } finally {
    old.kill("SIGKILL")
  }
})

// -- the launcher and the units ----------------------------------------------------

test("the launcher and the units are written from the version's own templates", async () => {
  const { own } = await installation()
  const binary = join(home, ".local", "bin", "ponos")
  expect(launcher(own.app)).toBe(binary)
  expect(readFileSync(binary, "utf8")).toContain(`APP_DIR="$(cd -P "${own.app}" && pwd)"`)
  expect(writeUnits(own.app)).toBe(true)
  const unit = readFileSync(join(home, "config", "systemd", "user", "ponos.service"), "utf8")
  expect(unit).toContain(`ExecStart=${binary} daemon`)
  expect(unit).not.toMatch(/@[A-Z_]+@/)
})

test("the launcher and the units of another installation are left as they are", async () => {
  const { own } = await installation()
  const theirs = join(home, "bin", "ponos")
  const text = `#!/bin/sh\nAPP_DIR="$(cd -P "/somewhere/else/app" && pwd)"\n`
  writeFileSync(theirs, text)
  chmodSync(theirs, 0o755)
  expect(launcher(own.app), "its own, further in the PATH").toBe(join(home, ".local", "bin", "ponos"))
  const units = join(home, "config", "systemd", "user")
  mkdirSync(units, { recursive: true })
  writeFileSync(join(units, "ponos.service"), `[Service]\nExecStart=${theirs} daemon\n`)
  expect(writeUnits(own.app)).toBe(false)
  rmSync(join(home, ".local", "bin", "ponos"))
  expect(launcher(own.app)).toBe("")
  writeLauncher(own.app)
  expect(readFileSync(theirs, "utf8")).toBe(text)
  expect(leftAlone(own.app).join("\n")).toContain("runs /somewhere/else/app")
})

// -- what is written twice ---------------------------------------------------------

test("the image runs on the Node every installation is given", () => {
  const node = /^version (\S+)$/m.exec(readFileSync(join(ROOT, "packaging", "node.txt"), "utf8"))?.[1]
  expect(readFileSync(join(ROOT, "Dockerfile"), "utf8")).toContain(`FROM node:${node}-bookworm-slim\n`)
})
