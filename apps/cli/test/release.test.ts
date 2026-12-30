/**
 * `scripts/release.mjs`: a version, its notes, its tag and what follows it — in a repository
 * made for the case, with a `gh` that answers from a file. And what `.github/` and the Dokploy
 * template must say for it to happen by itself.
 */

import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { parsed } from "@ponos/core/agent"
import { expect, onTestFinished, test } from "vitest"

const ROOT = resolve(import.meta.dirname, "../../..")
const TEMPLATE = "docker/dokploy"
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
const VERSION = (JSON.parse(read("package.json")) as { version: string }).version

const RELEASED = "## [1.0.0] - 2026-01-01\n\n### Added\n\n- The first thing.\n"
const WAITING = `# Changelog\n\n## [Unreleased]\n\n### Added\n\n- A thing.\n\n${RELEASED}`

/**
 * What GitHub answers: by the start of what `gh` was asked, the longest one first. A POST is
 * kept, and answered with a sha; an address nobody foresaw is a 404.
 */
const GH = `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs")
const words = process.argv.slice(2), asked = words.join(" "), here = ${JSON.stringify("HERE")}
const answers = JSON.parse(readFileSync(here + "/answers.json", "utf8"))
if (words.includes("--input") || words[1] === "create") {
  const body = readFileSync(0, "utf8")
  appendFileSync(here + "/posted.jsonl", JSON.stringify({ asked, body }) + "\\n")
  if (words[1] === "create") process.exit(0)
  const { content } = JSON.parse(body)
  console.log(JSON.stringify({ sha: content ?? "made" }))
  process.exit(0)
}
const found = Object.keys(answers).filter((start) => asked.startsWith(start)).sort((a, b) => b.length - a.length)[0]
if (!found) { console.error("gh: Not Found (HTTP 404)"); process.exit(1) }
console.log(JSON.stringify(answers[found]))
`

/** A repository on its `main`, pushed, at 1.0.0; and what the script says there. */
function repository(answers: Record<string, unknown> = {}, changelog = WAITING) {
  const here = mkdtempSync(join(tmpdir(), "ponos-release-"))
  onTestFinished(() => rmSync(here, { recursive: true, force: true }))
  const at = join(here, "repository")
  mkdirSync(join(at, "docker"), { recursive: true })
  mkdirSync(join(here, "bin"))
  writeFileSync(join(here, "bin/gh"), GH.replace('"HERE"', JSON.stringify(here)), { mode: 0o755 })
  const answer = (said: Record<string, unknown>) => writeFileSync(join(here, "answers.json"), JSON.stringify(said))
  answer(answers)
  writeFileSync(join(at, "package.json"), '{\n  "name": "ponos",\n  "version": "1.0.0"\n}\n')
  writeFileSync(join(at, "CHANGELOG.md"), changelog)
  cpSync(join(ROOT, TEMPLATE), join(at, TEMPLATE), { recursive: true })
  for (const name of ["docker-compose.yml", "meta.json"]) {
    const path = join(at, TEMPLATE, name)
    writeFileSync(path, readFileSync(path, "utf8").replaceAll(VERSION, "1.0.0"))
  }
  // The registry: the versions named in images.json have an image; one named « down » is no answer.
  const docker = `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs"), words = process.argv.slice(2), here = ${JSON.stringify(here)}
const name = words.at(-1), images = JSON.parse(readFileSync(here + "/images.json", "utf8"))
if (images.includes("down")) { console.error("ERROR: 503 Service Unavailable"); process.exit(1) }
if (!images.includes(name.split(":")[1])) { console.error("ERROR: " + name + ": not found"); process.exit(1) }
if (words.includes("create")) appendFileSync(here + "/moved", words.slice(2).join(" ") + "\\n")
`
  writeFileSync(join(here, "bin/docker"), docker, { mode: 0o755 })
  const env = { ...process.env, PATH: `${join(here, "bin")}:${process.env["PATH"]}`, PONOS_RELEASE_ROOT: at, GITHUB_ACTIONS: "", GITHUB_REF_NAME: "", GITHUB_OUTPUT: "" }
  const git = (...words: string[]) => {
    const done = spawnSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false", ...words], { cwd: at, encoding: "utf8" })
    if (done.status !== 0) throw new Error(done.stderr)
    return done.stdout.trim()
  }
  git("init", "--quiet", "--initial-branch", "main")
  // Who tags is the machine's to say, and a machine of the CI says nobody.
  git("config", "user.name", "a")
  git("config", "user.email", "a@example.com")
  git("config", "tag.gpgsign", "false")
  git("init", "--quiet", "--bare", join(here, "origin.git"))
  git("remote", "add", "origin", join(here, "origin.git"))
  const commit = (subject = "As it is") => {
    git("add", "-A")
    git("commit", "--quiet", "--allow-empty", "--message", subject)
    git("push", "--quiet", "origin", "main")
    return git("rev-parse", "HEAD")
  }
  commit()
  return {
    at,
    answer,
    commit,
    git,
    images: (...versions: string[]) => writeFileSync(join(here, "images.json"), JSON.stringify(versions)),
    moved: () => readFileSync(join(here, "moved"), "utf8").trim().split("\n"),
    /** The changelog, with that under Unreleased. */
    waiting: (body: string) => writeFileSync(join(at, "CHANGELOG.md"), `# Changelog\n\n## [Unreleased]\n\n${body}\n\n${RELEASED}`),
    /** The tags of the remote that are versions, each with its commit. */
    tagged: () =>
      Object.fromEntries(
        Array.from(git("ls-remote", "--tags", "origin").matchAll(/^(\w+)\trefs\/tags\/(.+)\^\{\}$/gm), ([, sha, tag]) => [tag, sha]),
      ),
    /** What a run of the CI on that commit does, whatever has been merged since: `main` is there. */
    on: (sha: string, more: Record<string, string> = {}) => {
      git("checkout", "--quiet", "-B", "main", sha)
      const { status, stderr, stdout } = spawnSync(process.execPath, [join(ROOT, "scripts/release.mjs"), "tag"], { cwd: at, env: { ...env, ...more }, encoding: "utf8" })
      return { status, said: stdout + stderr }
    },
    file: (path: string) => readFileSync(join(at, path), "utf8"),
    posted: () => {
      try {
        return readFileSync(join(here, "posted.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as { asked: string; body: string })
      } catch {
        return []
      }
    },
    folder: here,
    release: (...words: string[]) => {
      const { status, stderr, stdout } = spawnSync(process.execPath, [join(ROOT, "scripts/release.mjs"), ...words], { cwd: at, env, encoding: "utf8" })
      return { status, said: stdout + stderr }
    },
    /** `publish`, as release.yml runs it on that tag. */
    publish: (tag: string) => {
      const { status, stderr, stdout } = spawnSync(process.execPath, [join(ROOT, "scripts/release.mjs"), "publish"], { cwd: at, env: { ...env, GITHUB_REF_NAME: tag }, encoding: "utf8" })
      return { status, said: stdout + stderr }
    },
  }
}

const jobs = (...said: [name: string, conclusion: string][]) => ({
  "run list": [{ databaseId: 7 }],
  "run view": { jobs: said.map(([name, conclusion]) => ({ name, conclusion })) },
})

// -- this repository ------------------------------------------------------------------------

const here = (verb: string) => spawnSync(process.execPath, [join(ROOT, "scripts/release.mjs"), verb], { encoding: "utf8" }).stdout.trim()

test("this tree says one version everywhere, and has notes for it", () => {
  expect(here("current")).toBe(VERSION)
  expect(here("notes")).not.toBe("")
  expect(read(`${TEMPLATE}/docker-compose.yml`)).toContain(`image: ghcr.io/hermez-agency/ponos:${VERSION}\n`)
  expect(JSON.parse(read(`${TEMPLATE}/meta.json`))).toMatchObject({ version: VERSION })
})

test("the changelog runs newest first, each version with its date and its notes", () => {
  const sections = read("CHANGELOG.md").split(/^## /m).slice(1)
  const versions = sections.flatMap((section) => {
    const [, version = "", date = ""] = /^\[([^\]]+)\](?:\s*[-–—]\s*(\S+))?/.exec(section) ?? []
    if (version === "Unreleased") return []
    expect(date, version).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(section.split("\n").slice(1).join("").trim(), version).not.toBe("")
    return [version.split(".").map(Number)]
  })
  expect(versions.length).toBeGreaterThan(0)
  expect(versions).toEqual(versions.toSorted((one, other) => (other[0] ?? 0) - (one[0] ?? 0) || (other[1] ?? 0) - (one[1] ?? 0) || (other[2] ?? 0) - (one[2] ?? 0)))
})

test("a tag comes after every other job of the CI, and starts the release itself", () => {
  const [, all = ""] = read(".github/workflows/ci.yml").split("\njobs:\n")
  const names = Array.from(all.matchAll(/^ {2}([\w-]+):$/gm), ([, name]) => name)
  const [, needs = ""] = /^ {2}release:\n {4}needs: \[([^\]]+)\]$/m.exec(all) ?? []
  expect(needs.split(", ").toSorted()).toEqual(names.filter((name) => name !== "release").toSorted())
  // A tag pushed with a workflow's token starts nothing.
  expect(all).toContain("gh workflow run release.yml")
  expect(all).toMatch(/^\s*node scripts\/release\.mjs tag$/m)
  const release = read(".github/workflows/release.yml")
  expect(release).toContain("workflow_dispatch")
  // A micro-version: what ci.yml has just proved is not proved again, and no stable name moves.
  const micro = "if: ${{ !contains(github.ref_name, '-next.') }}"
  expect(release).toMatch(/^ {2}catalogue:\n {4}needs: image\n {4}if: \$\{\{ !contains\(github\.ref_name, '-'\) \}\}$/m)
  expect(release).toContain(`${micro}\n        run: pnpm run check\n`)
  expect(release.split(micro)).toHaveLength(2)
  expect(release).toMatch(/^ {8}run: packaging\/proof\/run\.sh$/m)
  expect(release).toContain('case "$GITHUB_REF_NAME" in *-*) ;; *) names="$names,$image:latest" ;; esac')
  expect(release).toMatch(/^ {2}next:\n {4}needs: image$/m)
})

// -- a version ------------------------------------------------------------------------------

test("a bump promotes the notes, opens an empty Unreleased and moves every number at once", () => {
  const { at, file, release } = repository()
  expect(release("bump", "minor").status).toBe(0)
  expect(file("CHANGELOG.md")).toMatch(/## \[Unreleased\]\n\n## \[1\.1\.0\] - \d{4}-\d{2}-\d{2}\n\n### Added\n\n- A thing\.\n\n## \[1\.0\.0\]/)
  expect(release("current").said.trim()).toBe("1.1.0")
  expect(release("notes").said.trim()).toBe("### Added\n\n- A thing.")
  expect(release("notes", "1.0.0").said.trim()).toBe("### Added\n\n- The first thing.")
  expect(file(`${TEMPLATE}/docker-compose.yml`)).toContain("ponos:1.1.0\n")
  expect(JSON.parse(readFileSync(join(at, TEMPLATE, "meta.json"), "utf8"))).toMatchObject({ version: "1.1.0" })
  // Nothing waits any more: a second one has nothing to say.
  expect(release("bump", "patch")).toMatchObject({ status: 1, said: expect.stringContaining("nothing under [Unreleased]") })
})

test.each([
  ["patch", "1.0.1"],
  ["major", "2.0.0"],
  ["1.4.0", "1.4.0"],
])("a version only moves forward: %s", (kind, expected) => {
  const { release } = repository()
  expect(release("bump", kind).said).toContain(`1.0.0 → ${expected} `)
})

test("what is no version, comes before, or has no notes is refused, and nothing is written", () => {
  const { file, release } = repository()
  for (const kind of ["1.0.0", "0.9.0", "v2.0.0", "next", "1.0.1-next.1"]) expect(release("bump", kind).status, kind).toBe(1)
  expect(file("CHANGELOG.md")).toBe(WAITING)
  expect(repository({}, `# Changelog\n\n${RELEASED}`).release("bump", "patch").said).toContain("no [Unreleased] section")
  expect(repository({}, `${WAITING}\n## [1.0.1] - 2025-12-31\n\n- Old.\n`).release("bump", "patch").said).toContain("already has a [1.0.1]")
})

test.each(["-", "–", "—"])("the dash of a heading is whichever was typed: %s", (dash) => {
  expect(repository({}, `# Changelog\n\n## [1.0.0] ${dash} 2026-01-01\n\n- One.\n`).release("notes").said.trim()).toBe("- One.")
})

// -- its tag --------------------------------------------------------------------------------

test("a version main carries gets the tag nobody pushed, once", () => {
  const { git, release } = repository(jobs(["quality", "success"], ["release", ""]))
  expect(release("tag")).toMatchObject({ status: 0, said: expect.stringContaining("1.0.0 pushed") })
  expect(git("ls-remote", "--tags", "origin")).toContain("refs/tags/1.0.0")
  expect(release("tag").said).toContain("already exists")
})

test.each(["failure", "cancelled", "skipped", ""])("a commit whose CI is not green gets none: %s", (conclusion) => {
  const { git, release } = repository(jobs(["quality", conclusion], ["image", "success"], ["release", ""]))
  const { said, status } = release("tag")
  expect(status).toBe(1)
  expect(said).toContain("quality")
  expect(said).not.toContain("image")
  expect(git("tag", "--list")).toBe("")
})

test("nor one CI never ran on, one off main, or a tree with something left in it", () => {
  expect(repository({ "run list": [] }).release("tag").said).toContain("has not run")
  const { at, git, release } = repository(jobs(["quality", "success"]))
  git("switch", "--quiet", "--create", "aside")
  expect(release("tag").said).toContain("on aside, not main")
  git("switch", "--quiet", "main")
  writeFileSync(join(at, "left"), "")
  expect(release("tag").said).toContain("uncommitted changes")
  expect(git("tag", "--list")).toBe("")
})

test("a release is its archive and its notes, once, and only under its own tag", () => {
  const { at, posted, release } = repository()
  expect(release("publish").said).toContain("dist/ponos-1.0.0.tar.gz is not there")
  mkdirSync(join(at, "dist"))
  for (const end of ["", ".sha256"]) writeFileSync(join(at, `dist/ponos-1.0.0.tar.gz${end}`), "")
  expect(release("publish").status).toBe(0)
  expect(posted()).toEqual([
    {
      asked: "release create 1.0.0 --verify-tag --title ponos 1.0.0 --notes-file - dist/ponos-1.0.0.tar.gz dist/ponos-1.0.0.tar.gz.sha256",
      body: "### Added\n\n- The first thing.",
    },
  ])
  const again = repository({ "release view 1.0.0": {} })
  expect(again.release("publish").said).toContain("already released")
  expect(again.posted()).toEqual([])
})

// -- a micro-version ------------------------------------------------------------------------

const GREEN = jobs(["quality", "success"], ["release", ""])

/** 1.0.0 is out, tagged; and what `repository` gives. */
function released(changelog?: string) {
  const made = repository(GREEN, changelog)
  expect(made.release("tag").status).toBe(0)
  return made
}

test("each green commit of main gets the next micro-version, and no file says so", () => {
  const { commit, file, folder, git, on, release, tagged } = released()
  // The first release was tagged on this very commit: run again, it has nothing to give.
  expect(release("tag").said).toContain("1.0.0 already exists")
  const output = join(folder, "output")
  const shas = Array.from({ length: 11 }, (_, at) => commit(`Change ${at + 1}`))
  for (const [at, sha] of shas.entries()) {
    writeFileSync(output, "")
    expect(on(sha, { GITHUB_OUTPUT: output })).toMatchObject({ status: 0 })
    expect(readFileSync(output, "utf8"), "what release.yml is started on").toBe(`version=1.0.1-next.${at + 1}\n`)
    expect(tagged()[`1.0.1-next.${at + 1}`]).toBe(sha)
  }
  expect(git("status", "--porcelain")).toBe("")
  expect(git("rev-parse", "origin/main"), "nothing is pushed on main").toBe(shas.at(-1))
  expect(JSON.parse(file("package.json"))).toMatchObject({ version: "1.0.0" })
  writeFileSync(output, "")
  expect(on(shas.at(-1) ?? "", { GITHUB_OUTPUT: output }).said).toContain("1.0.1-next.11 already exists")
  expect(readFileSync(output, "utf8")).toBe("")
}, 60_000)

test("a stable decided by hand is the one that comes out, and the count starts again after it", () => {
  const { commit, on, release, tagged } = released()
  on(commit("A change"))
  expect(release("bump", "minor").status).toBe(0)
  const bumped = commit("release: 1.1.0")
  expect(on(bumped).said).toContain("1.1.0 pushed")
  const after = commit("Another")
  expect(on(after).said).toContain("1.1.1-next.1 pushed")
  expect(Object.keys(tagged()).toSorted()).toEqual(["1.0.0", "1.0.1-next.1", "1.1.0", "1.1.1-next.1"])
  expect(tagged()).toMatchObject({ "1.1.0": bumped, "1.1.1-next.1": after })
})

test("a red commit has no version, and what it brought goes out with the next green one", () => {
  const { answer, commit, on, release, tagged, waiting } = released()
  waiting("### Added\n\n- A thing.\n- From the red one.")
  const red = commit("Red (#1)")
  answer(jobs(["quality", "failure"], ["release", ""]))
  expect(on(red)).toMatchObject({ status: 1, said: expect.stringContaining("CI is not green") })
  expect(Object.keys(tagged())).toEqual(["1.0.0"])
  answer(GREEN)
  const green = commit("Green (#2)")
  expect(on(green).status).toBe(0)
  expect(tagged()["1.0.1-next.1"]).toBe(green)
  expect(release("notes", "1.0.1-next.1").said.trim()).toBe("### Added\n\n- From the red one.\n\n### Other changes\n\n- Green (#2)")
})

test("of two merges in a row, the older never gets the higher number, whichever ends first", () => {
  const inOrder = released()
  const [one, two] = [inOrder.commit("One"), inOrder.commit("Two")]
  inOrder.on(one)
  inOrder.on(two)
  expect(inOrder.tagged()).toMatchObject({ "1.0.1-next.1": one, "1.0.1-next.2": two })

  const { commit, on, tagged } = released()
  const [older, newer] = [commit("Older"), commit("Newer")]
  expect(on(newer).said).toContain("1.0.1-next.1 pushed")
  expect(on(older)).toMatchObject({ status: 0, said: expect.stringContaining("1.0.1-next.1 already exists, and contains this commit") })
  expect(tagged()).toEqual({ "1.0.0": expect.any(String), "1.0.1-next.1": newer })
})

test.each(["older", "newer"])("a number taken between the look and the push is looked for again: the %s one loses", (loser) => {
  const { at, commit, folder, git, on, tagged } = released()
  const shas = { older: commit("Older"), newer: commit("Newer") }
  const [mine, theirs] = loser === "older" ? [shas.older, shas.newer] : [shas.newer, shas.older]
  // The other run tags its own while this one is about to push.
  const hook = join(at, ".git/hooks/pre-push")
  writeFileSync(hook, `#!/bin/sh\nrm "${hook}"\ngit --git-dir="${join(folder, "origin.git")}" -c user.name=b -c user.email=b@example.com tag -a 1.0.1-next.1 -m theirs ${theirs}\n`, { mode: 0o755 })
  const { said, status } = on(mine)
  expect(status, said).toBe(0)
  expect(said).toContain("went to another commit meanwhile")
  expect(tagged()).toEqual({ "1.0.0": expect.any(String), "1.0.1-next.1": theirs, ...(loser === "newer" && { "1.0.1-next.2": mine }) })
  expect(git("tag", "--list")).toContain("1.0.1-next.1")
})

test("its notes are what was added under Unreleased since the tag before, else the title of the pull request", () => {
  const { commit, on, release, waiting } = released()
  waiting("### Added\n\n- A thing.\n- **A second one.**\n  On two lines.\n\n### Fixed\n\n- A bug.")
  on(commit("feat: a second thing (#2)"))
  expect(release("notes", "1.0.1-next.1").said.trim()).toBe("### Added\n\n- **A second one.**\n  On two lines.\n\n### Fixed\n\n- A bug.")
  on(commit("chore: nothing to tell (#3)"))
  expect(release("notes", "1.0.1-next.2").said.trim()).toBe("- chore: nothing to tell (#3)")
  expect(release("notes", "1.0.1-next.1").said, "read at its own tag").toContain("A second one")
})

test("a micro-version is published as a prerelease, once ci.yml has passed its commit", () => {
  const { answer, at, commit, on, posted, publish } = released()
  on(commit("A change (#4)"))
  mkdirSync(join(at, "dist"))
  for (const end of ["", ".sha256"]) writeFileSync(join(at, `dist/ponos-1.0.1-next.1.tar.gz${end}`), "")
  answer(jobs(["quality", "failure"]))
  expect(publish("1.0.1-next.1")).toMatchObject({ status: 1, said: expect.stringContaining("CI is not green") })
  answer(GREEN)
  expect(publish("1.0.1-next.1").status).toBe(0)
  expect(posted()).toEqual([
    {
      asked: "release create 1.0.1-next.1 --verify-tag --prerelease --title ponos 1.0.1-next.1 --notes-file - dist/ponos-1.0.1-next.1.tar.gz dist/ponos-1.0.1-next.1.tar.gz.sha256",
      body: "- A change (#4)",
    },
  ])
})

test("a tag that is not the version of its tree is refused, stable or micro", () => {
  const { at, commit, publish, release } = released()
  expect(publish("1.0.1").said).toContain("the tag being built is 1.0.1, but package.json says 1.0.0")
  expect(publish("1.1.1-next.1").said).toContain("1.1.1-next.1 does not follow 1.0.0")
  expect(release("check", "1.0.2-next.1").said).toContain("does not follow 1.0.0")
  const path = join(at, TEMPLATE, "meta.json")
  writeFileSync(path, readFileSync(path, "utf8").replace("1.0.0", "0.9.0"))
  commit("A pin that moved alone")
  expect(release("check", "1.0.1-next.1").said).toContain("meta.json pins 0.9.0, not 1.0.0")
  expect(release("tag").status).toBe(1)
})

test("the `next` image is the newest version that has one, whoever asks last", () => {
  const { git, images, moved, release } = released()
  for (const tag of ["1.0.1-next.9", "1.0.1-next.10", "1.0.1-next.11", "v9.0.0"]) git("push", "--quiet", "origin", `HEAD:refs/tags/${tag}`)
  images("1.0.0", "1.0.1-next.9", "1.0.1-next.10")
  expect(release("next").status).toBe(0)
  git("push", "--quiet", "origin", "HEAD:refs/tags/1.0.1")
  images("1.0.0", "1.0.1-next.10", "1.0.1")
  expect(release("next").said).toContain("next is 1.0.1")
  const image = "ghcr.io/hermez-agency/ponos"
  expect(moved()).toEqual([`create --tag ${image}:next ${image}:1.0.1-next.10`, `create --tag ${image}:next ${image}:1.0.1`])
  images("down")
  expect(release("next"), "a registry that does not answer moves nothing").toMatchObject({ status: 1 })
  expect(moved()).toHaveLength(2)
})

test("install.sh installs three bare numbers, and a micro-version only when it is named", () => {
  const script = read("install.sh")
  const listed = /TAGS=\$\(.*\n\s*\| (sed .*)\)\n/.exec(script)?.[1] ?? ""
  const newest = /RELEASE=\$\((printf.*)\)\n/.exec(script)?.[1] ?? ""
  const refs = ["2.0.0", "2.0.1-next.12", "2.10.0", "2.9.0", "3.0.0-next.1", "v9.0.0", "3.0.0-rc.1"].map((tag) => `sha\trefs/tags/${tag}`).join("\n")
  const said = spawnSync("sh", ["-euc", `TAGS=$(cat | ${listed}); echo $TAGS; ${newest}`], { input: `${refs}\n`, encoding: "utf8" }).stdout
  expect(said).toBe("2.0.0 2.0.1-next.12 2.10.0 2.9.0 3.0.0-next.1\n2.10.0\n")
})

// -- Dokploy's catalogue --------------------------------------------------------------------

const FILES = [{ name: "docker-compose.yml", sha: "new-compose" }, { name: "meta.json", sha: "new-meta" }, { name: "ponos.svg", sha: "logo" }]
const listed = (version: string) => ({ content: Buffer.from(JSON.stringify({ version })).toString("base64") })
const BRANCH = "update-ponos-template-1.1.0"

/** GitHub once 1.1.0 is out: the catalogue still at `at`, holding `shelf`. */
const forge = ({ at = "1.0.0", image = "success", shelf = [{ name: "docker-compose.yml", sha: "old" }, { name: "meta.json", sha: "old" }, { name: "ponos.svg", sha: "logo" }] } = {}) => ({
  ...jobs(["release", "success"], ["image", image]),
  "release view": { tagName: "1.1.0" },
  "api repos/hermez-agency/ponos/contents/docker/dokploy?ref=1.1.0": FILES,
  "api repos/hermez-agency/ponos/git/blobs/new-compose": { content: "new-compose", encoding: "base64" },
  "api repos/hermez-agency/ponos/git/blobs/new-meta": { content: "new-meta", encoding: "base64" },
  "api repos/Dokploy/templates": { default_branch: "canary" },
  "api repos/Dokploy/templates/git/ref/heads/canary": { object: { sha: "head" } },
  "api repos/Dokploy/templates/git/commits/head": { tree: { sha: "root" } },
  "api repos/Dokploy/templates/contents/blueprints/ponos?ref=head": shelf,
  "api repos/Dokploy/templates/contents/blueprints/ponos/meta.json": listed(at),
})

const entry = (name: string, sha: string) => ({ path: `blueprints/ponos/${name}`, mode: "100644", type: "blob", sha })

test("a release leaves a branch on the catalogue's fork and a link, and no pull request", () => {
  const { answer, posted, release } = repository(forge())
  const { said, status } = release("dokploy", "1.1.0")
  expect(status, said).toBe(0)
  const sent = Object.fromEntries(posted().map(({ asked, body }) => [/templates\/git\/(\w+)/.exec(asked)?.[1], JSON.parse(body) as unknown]))
  expect(posted().every(({ asked }) => asked.startsWith("api repos/hermez-agency/templates/git/"))).toBe(true)
  // The logo did not change: only what did is written.
  expect(sent["trees"]).toEqual({ base_tree: "root", tree: [entry("docker-compose.yml", "new-compose"), entry("meta.json", "new-meta")] })
  expect(sent["commits"]).toMatchObject({ parents: ["head"] })
  expect(sent["refs"]).toMatchObject({ ref: `refs/heads/${BRANCH}` })
  const link = `https://github.com/Dokploy/templates/compare/canary...hermez-agency:templates:${BRANCH}?expand=1&title=`
  expect(said).toContain(link)

  // Run again, it writes nothing and gives the link again; a branch changed since is left alone.
  const before = posted().length
  const there = (files: unknown) => ({
    ...forge(),
    [`api repos/hermez-agency/templates/git/ref/heads/${BRANCH}`]: {},
    [`api repos/hermez-agency/templates/contents/blueprints/ponos?ref=${BRANCH}`]: files,
  })
  answer(there(FILES))
  expect(release("dokploy", "1.1.0")).toMatchObject({ status: 0, said: expect.stringContaining(link) })
  answer(there([{ name: "meta.json", sha: "edited" }]))
  expect(release("dokploy", "1.1.0")).toMatchObject({ status: 1, said: expect.stringContaining("delete it") })
  expect(posted()).toHaveLength(before)
})

test("nothing is prepared without an image, for a prerelease, or that the catalogue has", () => {
  for (const image of ["failure", "skipped", "cancelled", ""]) {
    const { posted, release } = repository(forge({ image }))
    expect(release("dokploy", "1.1.0")).toMatchObject({ status: 1, said: expect.stringContaining("no image") })
    expect(posted()).toEqual([])
  }
  expect(repository(forge()).release("dokploy", "1.1.0-rc.1").said).toContain("prerelease")
  expect(repository(forge({ at: "1.2.0" })).release("dokploy", "1.1.0")).toMatchObject({ status: 1 })
  const same = repository(forge({ at: "1.1.0", shelf: FILES }))
  expect(same.release("dokploy", "1.1.0")).toMatchObject({ status: 0, said: expect.stringContaining("nothing to do") })
  expect(same.posted()).toEqual([])
})

test("a catalogue behind the last release is said, and never fails", () => {
  const { said, status } = repository(forge({ at: "0.2.0" })).release("catalogue")
  expect([status, said]).toEqual([0, expect.stringContaining("is at 0.2.0, the last release is 1.1.0: node scripts/release.mjs dokploy 1.1.0")])
  expect(repository(forge({ at: "1.1.0" })).release("catalogue").said).toContain("✓")
  // The last release may still be a Python one, `v` and all.
  expect(repository({ ...forge({ at: "1.1.0" }), "release view": { tagName: "v1.1.0" } }).release("catalogue").said).toContain("✓")
  expect(repository().release("catalogue")).toMatchObject({ status: 0, said: expect.stringContaining("could not be compared") })
})

// -- the template it deploys ----------------------------------------------------------------

test("the Dokploy template keeps to the catalogue's rules, and to the image", () => {
  const compose = read(`${TEMPLATE}/docker-compose.yml`)
  const { config, variables } = parsed(read(`${TEMPLATE}/template.toml`)) as {
    config: { domains: { serviceName: string; port: bigint }[]; env: string[] }
    variables: Record<string, string>
  }
  const meta = JSON.parse(read(`${TEMPLATE}/meta.json`)) as { id: string; logo: string }

  for (const refused of ["ports:", "container_name", "networks:", ":latest"]) expect(compose).not.toContain(refused)
  expect(compose).toMatch(/^services:\n {2}ponos:$/m)
  expect(config.domains).toMatchObject([{ serviceName: meta.id, port: 8787n }])
  expect(read(join(TEMPLATE, meta.logo))).toContain("<svg")

  // Each variable the compose reads is given, and each one given is read.
  const env = new Map(config.env.map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]))
  const named = new Set(Array.from(compose.matchAll(/\$\{(\w+)\}/g), ([, name]) => name))
  expect([...env.keys()].toSorted()).toEqual([...named].toSorted())
  for (const secret of ["PONOS_WEB_PASSWORD", "PONOS_WEB_TOKEN"]) expect(env.get(secret), secret).toMatch(/^\$\{/)
  for (const theirs of ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY", "GH_TOKEN", "PONOS_TELEGRAM_TOKEN", "PONOS_SLACK_TOKEN"]) {
    expect(env.get(theirs), theirs).toBe("")
  }
  for (const [, name = ""] of [...env.values()].join(" ").matchAll(/\$\{(\w+)(?::\d+)?\}/g)) {
    expect([...Object.keys(variables), "domain", "password"]).toContain(name)
  }
  // Whoever deploys reads what each is, in the form.
  const lines = read(`${TEMPLATE}/template.toml`).split("\n")
  const bare = lines.filter((line, at) => /^\s*"\w+=/.test(line) && !/^\s*(#|"\w+=)/.test(lines[at - 1] ?? ""))
  expect(bare).toEqual([])

  expect(compose).toContain('- "8787"')
  expect(compose).toContain("http://127.0.0.1:8787/healthz")
  expect(compose).toMatch(/^ {4}user: ponos$/m)
  expect(compose).toMatch(/^ {10}memory: \d+[gm]$/m)
  const volumes = { "ponos-data": "/data", "ponos-workspace": "/workspace", "ponos-claude": "/home/ponos/.claude", "ponos-gh": "/home/ponos/.config/gh" }
  expect(Object.fromEntries(Array.from(compose.matchAll(/^ {6}- (ponos-[a-z]+):(\S+)$/gm), ([, name = "", at]) => [name, at]))).toEqual(volumes)
  const declared = compose.slice(compose.indexOf("\nvolumes:\n"))
  expect(Array.from(declared.matchAll(/^ {2}(ponos-[a-z]+):$/gm), ([, name]) => name)).toEqual(Object.keys(volumes))
})
