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
  const env = { ...process.env, PATH: `${join(here, "bin")}:${process.env["PATH"]}`, PONOS_RELEASE_ROOT: at, GITHUB_ACTIONS: "", GITHUB_REF_NAME: "" }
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
  const commit = () => {
    git("add", "-A")
    git("commit", "--quiet", "--message", "As it is")
    git("push", "--quiet", "origin", "main")
  }
  commit()
  return {
    at,
    answer,
    commit,
    git,
    file: (path: string) => readFileSync(join(at, path), "utf8"),
    posted: () => {
      try {
        return readFileSync(join(here, "posted.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as { asked: string; body: string })
      } catch {
        return []
      }
    },
    release: (...words: string[]) => {
      const { status, stderr, stdout } = spawnSync(process.execPath, [join(ROOT, "scripts/release.mjs"), ...words], { cwd: at, env, encoding: "utf8" })
      return { status, said: stdout + stderr }
    },
  }
}

const jobs = (...said: [name: string, conclusion: string][]) => ({
  "run list": [{ databaseId: 7 }],
  "run view": { jobs: said.map(([name, conclusion]) => ({ name, conclusion })) },
})

// -- this repository ------------------------------------------------------------------------

test("this tree says one version everywhere, and has notes for it", () => {
  const said = (...words: string[]) => spawnSync(process.execPath, [join(ROOT, "scripts/release.mjs"), ...words], { encoding: "utf8" })
  expect(said("current").stdout.trim()).toBe(VERSION)
  expect(said("notes").stdout.trim()).not.toBe("")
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
  expect(release).toMatch(/^ {2}catalogue:\n {4}needs: image$/m)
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
  for (const kind of ["1.0.0", "0.9.0", "v2.0.0", "next"]) expect(release("bump", kind).status, kind).toBe(1)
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

test("a release leaves a branch on the catalogue's fork and a link, and no pull request", () => {
  const { answer, posted, release } = repository(forge())
  const { said, status } = release("dokploy", "1.1.0")
  expect(status, said).toBe(0)
  const sent = Object.fromEntries(posted().map(({ asked, body }) => [/templates\/git\/(\w+)/.exec(asked)?.[1], JSON.parse(body) as unknown]))
  expect(posted().every(({ asked }) => asked.startsWith("api repos/hermez-agency/templates/git/"))).toBe(true)
  // The logo did not change: only what did is written.
  const entry = (name: string, sha: string) => ({ path: `blueprints/ponos/${name}`, mode: "100644", type: "blob", sha })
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
  const env = new Map(config.env.map((entry) => [entry.slice(0, entry.indexOf("=")), entry.slice(entry.indexOf("=") + 1)]))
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
