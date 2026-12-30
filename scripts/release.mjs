#!/usr/bin/env node
/**
 * Cutting a release, one gesture at a time.
 *
 *     node scripts/release.mjs current            what version this tree is
 *     node scripts/release.mjs notes [VERSION]    its notes, on stdout
 *     node scripts/release.mjs bump KIND          promote Unreleased, write the version
 *     node scripts/release.mjs check [VERSION]    everything that must be true before a tag
 *     node scripts/release.mjs publish [VERSION]  the GitHub release, from the tag and its archive
 *     node scripts/release.mjs tag [VERSION]      the tag this commit of main is due, if it is due one
 *     node scripts/release.mjs next               the `next` image on the newest version that has one
 *     node scripts/release.mjs dokploy [VERSION]  a branch for Dokploy's catalogue, once the image is out
 *     node scripts/release.mjs catalogue          whether that catalogue is behind the last release
 *
 * The version lives in one place, the `package.json` of the root, and the notes in one other,
 * `CHANGELOG.md`; the rest is derived. The tag is the version itself, without a `v`: the
 * installations that still run on Python look at `v…` alone, and must never take a version of
 * Node for their update (notes/reecriture-typescript/passage.md).
 *
 * `bump` is the only verb that changes a file, and it changes them all at once: the version,
 * the changelog, and the Dokploy template, which pins the image of a version — never `latest`
 * — so that the tagged tree points at the very image its tag publishes.
 *
 * Two kinds of version. A stable one, `X.Y.Z`, is decided: somebody bumps it. A micro-version,
 * `X.Y.Z-next.N`, is what every other green commit of main gets, for `update_channel = "next"`:
 * a prerelease of the patch after the last stable, so that it comes before any stable that may
 * follow, whatever its number, and so that an installation on the stable channel, which reads
 * three bare numbers alone, never sees it. It is written nowhere but in its tag: main is
 * protected, and `package.json` and the Dokploy template keep saying the last stable.
 *
 * `tag` asks GitHub what ci.yml said of the very commit it is about to tag, and gives no tag to
 * one that is not green: a tag is what installations update to. Two merges in a row run it side
 * by side, in any order, and nothing locks: the push of a tag that exists is refused, so whoever
 * lost the number looks again — and a commit that a tagged one already contains gets none, its
 * changes being out under a higher number. `publish` is run twice without harm: the second run
 * finds the release there and says so.
 *
 * Dokploy's catalogue is somebody else's repository, so a release only goes as far as a branch
 * on our fork of it, and a link: opening the pull request stays a gesture somebody makes.
 * `dokploy` runs here rather than in the release workflow, whose token cannot write to the fork.
 * It takes the files from the tag, never from the working tree, and refuses until the image is
 * out. `catalogue` only warns: waiting for its maintainers is no reason to turn CI red.
 */

import { spawnSync } from "node:child_process"
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

const ROOT = resolve(process.env.PONOS_RELEASE_ROOT ?? join(import.meta.dirname, ".."))
const PACKAGE = "package.json"
const CHANGELOG = "CHANGELOG.md"
const NAME = "ponos"

/** Where releases are, Dokploy's catalogue, our fork of it, and the template's place in each. */
const REPOSITORY = "hermez-agency/ponos"
const CATALOGUE = "Dokploy/templates"
const FORK = "hermez-agency/templates"
const TEMPLATE = "docker/dokploy"
const SHELF = `blueprints/${NAME}`

/** Where the template says its version: the image it pulls, and the entry that has to match it. */
const PINS = {
  "docker-compose.yml": /(image: ghcr\.io\/hermez-agency\/ponos:)(\S+)()/,
  "meta.json": /("version": ")([^"]+)(")/,
}

const UNRELEASED = "Unreleased"
/** "## [0.2.0] - 2026-08-31", "## [0.2.0] — 2026-08-31", "## [Unreleased]". */
const HEADING = /^##\s+\[([^\]]+)\]\s*(?:[-–—]\s*(.+?))?\s*$/

/** Something a human has to decide about: printed, never thrown at them. */
class Problem extends Error {}

const read = (path) => readFileSync(join(ROOT, path), "utf8")
const write = (path, text) => writeFileSync(join(ROOT, path), text)

// -- the version --------------------------------------------------------------------------

function parse(version) {
  const found = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version.trim())
  if (!found) throw new Problem(`“${version}” is not a version: expected X.Y.Z, optionally X.Y.Z-rc.1`)
  return { numbers: found.slice(1, 4).map(Number), before: found[4] ?? "" }
}

/** Below zero when `one` comes before `other`; a prerelease comes before its release. */
function compare(one, other) {
  const [a, b] = [parse(one), parse(other)]
  const at = a.numbers.findIndex((number, index) => number !== b.numbers[index])
  if (at >= 0) return a.numbers[at] - b.numbers[at]
  if (!a.before || !b.before) return Number(!a.before) - Number(!b.before)
  return a.before.localeCompare(b.before, "en", { numeric: true })
}

/** `patch`, `minor`, `major` — or a version, which has to move forward. */
function nextVersion(current, kind) {
  const [major, minor, patch] = parse(current).numbers
  if (kind === "patch") return `${major}.${minor}.${patch + 1}`
  if (kind === "minor") return `${major}.${minor + 1}.0`
  if (kind === "major") return `${major + 1}.0.0`
  if (isMicro(kind)) throw new Problem(`${kind} is a micro-version: main gets those by itself, and no file says them`)
  if (compare(kind, current) <= 0) throw new Problem(`${kind} does not come after ${current}`)
  return kind
}

const currentVersion = () => JSON.parse(read(PACKAGE)).version

const MICRO = /^\d+\.\d+\.\d+-next\.\d+$/
const isMicro = (version) => MICRO.test(version)

/** What a micro-version is called while `stable` is the last release, but for its count. */
const microOf = (stable) => `${nextVersion(stable, "patch")}-next.`

/** Those of these tags that are versions of this Ponos, the newest first: no `v…`, which are the Python's. */
const versionsIn = (tags) => tags.filter((tag) => /^\d+\.\d+\.\d+(-|$)/.test(tag)).toSorted((one, other) => compare(other, one))

function rewritten(path, pattern, version) {
  const text = read(path)
  if (!pattern.test(text)) throw new Problem(`no version to rewrite in ${path}`)
  write(path, text.replace(pattern, (_, before, _version, after) => `${before}${version}${after}`))
}

const pins = () => Object.entries(PINS).map(([name, pattern]) => [`${TEMPLATE}/${name}`, pattern.exec(read(`${TEMPLATE}/${name}`))?.[2] ?? ""])

// -- the changelog ------------------------------------------------------------------------

/** Every `## [...]` section, in the order of the file. */
function sections(text) {
  const lines = text.split("\n")
  const starts = lines.flatMap((line, index) => {
    const found = HEADING.exec(line)
    return found ? [{ index, version: found[1], date: found[2] ?? "" }] : []
  })
  return starts.map(({ index, version, date }, at) => ({
    version,
    date,
    body: lines.slice(index + 1, starts[at + 1]?.index).join("\n").trim(),
  }))
}

const unreleased = (text) => sections(text).find((one) => one.version === UNRELEASED)?.body ?? ""

/** The entries of a section, each with the `### Added` it is under; one goes on until the next. */
function entries(body) {
  const found = []
  let under = ""
  for (const line of body.split("\n")) {
    const last = found.at(-1)
    if (line.startsWith("### ")) under = line
    else if (last?.under === under && !/^[-*] /.test(line)) last.text += `\n${line}`
    else if (line.trim()) found.push({ under, text: line })
  }
  return found.map(({ under: heading, text }) => ({ under: heading, text: text.trimEnd() }))
}

/**
 * What a micro-version brings since the tag before it: what was added under Unreleased, then the
 * title of each commit that wrote nothing in the changelog — its pull request's.
 */
function microNotes(version) {
  const at = git("tag", "--list", version).said ? `refs/tags/${version}` : "HEAD"
  const [before] = versionsIn(git("tag", "--merged", at).said.split("\n")).filter((tag) => compare(tag, version) < 0)
  if (!before) throw new Problem(`${version} follows no tag this clone knows: git fetch --tags --unshallow`)
  const span = `refs/tags/${before}..${at}`
  const known = new Set(entries(unreleased(git("show", `refs/tags/${before}:${CHANGELOG}`).said)).map(({ text }) => text))
  const added = entries(unreleased(git("show", `${at}:${CHANGELOG}`).said)).filter(({ text }) => !known.has(text))
  const commits = (...path) => git("log", "--first-parent", "--format=%H %s", span, ...path).said.split("\n").filter(Boolean)
  const written = new Set(added.length > 0 ? commits("--", CHANGELOG) : [])
  const titles = commits().filter((commit) => !written.has(commit)).map((commit) => `- ${commit.slice(commit.indexOf(" ") + 1)}`)
  const groups = Map.groupBy(added, ({ under }) => under)
  const said = [...groups].map(([under, group]) => [under, group.map(({ text }) => text).join("\n")].filter(Boolean).join("\n\n"))
  if (titles.length > 0) said.push([...(said.length > 0 ? ["### Other changes"] : []), titles.join("\n")].join("\n\n"))
  if (said.length === 0) throw new Problem(`nothing between ${before} and ${version}`)
  return said.join("\n\n")
}

/** The section of the changelog, else the page a version was given of its own: the 2.0.0 was. */
function notesFor(version) {
  if (isMicro(version)) return microNotes(version)
  const section = sections(read(CHANGELOG)).find((one) => one.version === version)
  if (section?.body) return section.body
  const page = `packaging/notes/${version}.md`
  if (existsSync(join(ROOT, page))) return read(page).trim()
  throw new Problem(section ? `the ${version} section of ${CHANGELOG} is empty` : `${CHANGELOG} has no [${version}] section`)
}

/** `## [Unreleased]` turned into `## [version] - date`, and a fresh Unreleased opened over it. */
function promoted(text, version, date) {
  const all = sections(text)
  if (all.some((one) => one.version === version)) throw new Problem(`${CHANGELOG} already has a [${version}] section`)
  const waiting = all.find((one) => one.version === UNRELEASED)
  if (!waiting) throw new Problem(`${CHANGELOG} has no [${UNRELEASED}] section to promote`)
  if (!waiting.body) throw new Problem(`nothing under [${UNRELEASED}] — there is no release to cut`)
  const lines = text.split("\n")
  const at = lines.findIndex((line) => HEADING.exec(line)?.[1] === UNRELEASED)
  lines.splice(at, 1, `## [${UNRELEASED}]`, "", `## [${version}] - ${date}`)
  return lines.join("\n")
}

// -- git and gh ---------------------------------------------------------------------------

function run(program, words, input) {
  const { error, status, stderr, stdout } = spawnSync(program, words, { cwd: ROOT, encoding: "utf8", input, timeout: 120_000, maxBuffer: 1 << 26 })
  return { status: error ? 1 : status, said: (stdout ?? "").trim(), wrong: error?.message ?? (stderr ?? "").trim() }
}
const git = (...words) => run("git", words)
const gh = (...words) => run("gh", words)

/**
 * Here *and* on the remote: a tag somebody else pushed is just as published. A remote that
 * cannot be reached is not a "no".
 */
function tagExists(tag) {
  if (git("tag", "--list", tag).said) return true
  const { status, wrong } = git("ls-remote", "--exit-code", "--tags", "origin", `refs/tags/${tag}`)
  if (status !== 0 && status !== 2) throw new Problem(`origin could not be asked whether ${tag} exists: ${wrong}`)
  return status === 0
}

function asked(...words) {
  const { said, status, wrong } = gh(...words)
  if (status !== 0) throw new Problem(`GitHub could not be asked: ${wrong}`)
  return JSON.parse(said)
}

/**
 * Why CI has not passed that commit, or "". Job by job rather than the run's own verdict: the
 * `release` job of ci.yml asks from inside the run, which has none yet.
 */
function ciProblem(commit) {
  const [last] = asked("run", "list", "--workflow", "ci.yml", "--event", "push", "--commit", commit, "--limit", "1", "--json", "databaseId")
  if (!last) return `ci.yml has not run on ${commit.slice(0, 8)}`
  const jobs = asked("run", "view", String(last.databaseId), "--json", "jobs").jobs.filter(({ name }) => name !== "release")
  const red = jobs.filter(({ conclusion }) => conclusion !== "success").map(({ name }) => name)
  return red.length > 0 || jobs.length === 0 ? `CI is not green on ${commit.slice(0, 8)}: ${red.join(", ") || "no job"}` : ""
}

/** Every version tagged on the remote, the newest first. */
function published() {
  const { said, status, wrong } = git("ls-remote", "--tags", "--refs", "origin")
  if (status !== 0) throw new Problem(`origin could not be asked for its tags: ${wrong}`)
  return versionsIn(said.split("\n").map((line) => line.replace(/^.*refs\/tags\//, "")))
}

/** The version the commit at hand is due, as the tags are now; or why it is due none. */
function due() {
  const fetched = git("fetch", "--quiet", "origin", "refs/tags/*:refs/tags/*")
  if (fetched.status !== 0) throw new Problem(`the tags of origin could not be fetched: ${fetched.wrong}`)
  if (git("rev-parse", "--is-shallow-repository").said !== "false") throw new Problem("a shallow clone does not say which tag contains this commit")
  const [holds] = versionsIn(git("tag", "--contains", "HEAD").said.split("\n"))
  if (holds) return { why: `${holds} already exists, and contains this commit` }
  const tags = versionsIn(git("tag", "--list").said.split("\n"))
  const last = tags.find((tag) => !parse(tag).before)
  const current = currentVersion()
  if (!tags.includes(current) && (!last || compare(current, last) > 0)) return { version: current }
  if (parse(current).before) return { why: `${current} already exists` }
  if (current !== last) throw new Problem(`${PACKAGE} says ${current}, which comes before the last release, ${last}`)
  const name = microOf(last)
  const counts = tags.filter((tag) => tag.startsWith(name)).map((tag) => Number(tag.slice(name.length)))
  return { version: `${name}${Math.max(0, ...counts) + 1}` }
}

// -- the image ----------------------------------------------------------------------------

const IMAGE = "ghcr.io/hermez-agency/ponos"

/** Whether that version has an image: a registry that does not answer is not a "no". */
function hasImage(version) {
  const { status, wrong } = run("docker", ["buildx", "imagetools", "inspect", `${IMAGE}:${version}`])
  if (status === 0) return true
  if (/not found|manifest unknown/i.test(wrong)) return false
  throw new Problem(`the registry could not be asked for ${version}: ${wrong}`)
}

// -- Dokploy's catalogue ------------------------------------------------------------------

/** GitHub's REST API: a GET, or a POST of `payload`; with `absent`, a 404 is an answer. */
function api(path, { payload, absent = false } = {}) {
  const { said, status, wrong } = payload
    ? run("gh", ["api", path, "--method", "POST", "--input", "-"], JSON.stringify(payload))
    : gh("api", path)
  if (status === 0) return JSON.parse(said)
  if (absent && wrong.includes("HTTP 404")) return null
  throw new Problem(`GitHub refused ${path}: ${wrong}`)
}

/** The files of a directory at that ref, each with the sha of what it holds. */
const filesAt = (repository, directory, ref) =>
  new Map((api(`repos/${repository}/contents/${directory}?ref=${ref}`, { absent: true }) ?? []).map(({ name, sha }) => [name, sha]))

const same = (one, other) => one.size === other.size && [...one].every(([name, sha]) => other.get(name) === sha)

function catalogueVersion(ref = "") {
  const { content } = api(`repos/${CATALOGUE}/contents/${SHELF}/meta.json${ref && `?ref=${ref}`}`)
  return JSON.parse(Buffer.from(content, "base64").toString()).version
}

/** Why that tag has no published image, or "" once release.yml has pushed it. */
function imageProblem(tag) {
  const runs = asked("run", "list", "--repo", REPOSITORY, "--workflow", "release.yml", "--branch", tag, "--json", "databaseId")
  const out = runs.some(({ databaseId }) =>
    asked("run", "view", String(databaseId), "--repo", REPOSITORY, "--json", "jobs").jobs.some(
      ({ conclusion, name }) => name === "image" && conclusion === "success",
    ),
  )
  return out ? "" : `release.yml has published no image for ${tag}: nothing is prepared`
}

/** GitHub's compare page with the pull request written, not opened: its boxes are for whoever tested. */
function pullRequestLink(version, base, branch) {
  const [owner, repository] = FORK.split("/")
  const body =
    `Updates the Ponos template to ${version}.\n\n` +
    `The files are copied unchanged from https://github.com/${REPOSITORY}/tree/${version}/${TEMPLATE}\n` +
    `Release notes: https://github.com/${REPOSITORY}/releases/tag/${version}\n\n` +
    "## Tested\n\n- [ ] Deployed from the PR preview, and `/healthz` answers\n"
  const query = new URLSearchParams({ expand: "1", title: `fix(${NAME}): update template to ${version}`, body })
  return `https://github.com/${CATALOGUE}/compare/${base}...${owner}:${repository}:${branch}?${query}`
}

/**
 * Leave on the fork a branch carrying the template of that version, and give the link. Built
 * through the API on the catalogue's own head: no clone, and a fork that need not be up to
 * date. A branch already there is never rewritten: it may hold what a reviewer asked for.
 */
function prepareCatalogue(version) {
  if (parse(version).before) throw new Problem(`${version} is a prerelease: the catalogue only takes releases`)
  const problem = imageProblem(version)
  if (problem) throw new Problem(problem)
  const wanted = filesAt(REPOSITORY, TEMPLATE, version)
  if (wanted.size === 0) throw new Problem(`${version} carries no ${TEMPLATE}/`)

  const base = api(`repos/${CATALOGUE}`).default_branch
  const head = api(`repos/${CATALOGUE}/git/ref/heads/${base}`).object.sha
  const listed = catalogueVersion(head)
  if (compare(listed, version) > 0) throw new Problem(`the catalogue is already at ${listed}, which comes after ${version}`)
  const there = filesAt(CATALOGUE, SHELF, head)
  if (same(there, wanted)) return `  · ${CATALOGUE} already carries ${version} — nothing to do`

  const branch = `update-${NAME}-template-${version}`
  const link = `open the pull request yourself:\n\n${pullRequestLink(version, base, branch)}`
  if (api(`repos/${FORK}/git/ref/heads/${branch}`, { absent: true })) {
    if (same(filesAt(FORK, SHELF, branch), wanted)) return `  · ${branch} is already on ${FORK} — ${link}`
    throw new Problem(`${FORK} already has a ${branch} that differs from ${version}: read it, then delete it to have it rebuilt`)
  }

  const entry = (name, sha) => ({ path: `${SHELF}/${name}`, mode: "100644", type: "blob", sha })
  const changed = [...wanted].filter(([name, sha]) => there.get(name) !== sha)
  const entries = changed.map(([name, sha]) => {
    const { content, encoding } = api(`repos/${REPOSITORY}/git/blobs/${sha}`)
    return entry(name, api(`repos/${FORK}/git/blobs`, { payload: { content, encoding } }).sha)
  })
  const gone = [...there.keys()].filter((name) => !wanted.has(name)).map((name) => entry(name, null))
  const start = api(`repos/${CATALOGUE}/git/commits/${head}`).tree.sha
  const tree = api(`repos/${FORK}/git/trees`, { payload: { base_tree: start, tree: [...entries, ...gone] } }).sha
  const message = `fix(${NAME}): update template to ${version}`
  const commit = api(`repos/${FORK}/git/commits`, { payload: { message, tree, parents: [head] } }).sha
  api(`repos/${FORK}/git/refs`, { payload: { ref: `refs/heads/${branch}`, sha: commit } })
  return `  ✓ ${branch} pushed to ${FORK} — ${link}`
}

// -- the verbs ----------------------------------------------------------------------------

/** What the files of this tree say against that version. A micro-version's say the stable it follows. */
function misfits(version) {
  const current = currentVersion()
  const micro = isMicro(version)
  const problems = []
  if (micro && (parse(current).before || !version.startsWith(microOf(current)))) problems.push(`${version} does not follow ${current}, which ${PACKAGE} says`)
  if (!micro && version !== current) problems.push(`${PACKAGE} says ${current}, not ${version}`)
  const carried = micro ? current : version
  for (const [path, pinned] of pins()) if (pinned !== carried) problems.push(`${path} pins ${pinned || "nothing"}, not ${carried}`)
  return problems
}

/** `claiming`: whether the tag exists is left to its push, which alone can tell. */
function problemsOf(version, branch, { claiming = false } = {}) {
  const problems = []
  const look = (work) => {
    try {
      problems.push(...[work()].flat().filter(Boolean))
    } catch (error) {
      if (!(error instanceof Problem)) throw error
      problems.push(error.message)
    }
  }
  look(() => void parse(version))
  look(() => misfits(version))
  look(() => void notesFor(version))
  look(() => !claiming && tagExists(version) && `${version} already exists — releasing it again would move a published tag`)
  look(() => git("status", "--porcelain").said && "the working tree has uncommitted changes")
  look(() => {
    const on = git("rev-parse", "--abbrev-ref", "HEAD").said
    return on !== branch && `on ${on}, not ${branch} (--branch says otherwise)`
  })
  return problems
}

function check(version, branch, options) {
  const problems = problemsOf(version, branch, options)
  for (const problem of problems) console.log(`  ✗ ${problem}`)
  if (problems.length === 0) console.log(`  ✓ ${NAME} ${version} is ready to tag`)
  return problems.length === 0 ? 0 : 1
}

const VERBS = {
  current: () => console.log(currentVersion()),

  notes: (version) => console.log(notesFor(version ?? currentVersion())),

  bump(kind) {
    if (!kind) throw new Problem("bump patch | minor | major | X.Y.Z")
    const current = currentVersion()
    const version = nextVersion(current, kind)
    const now = new Date()
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((one) => String(one).padStart(2, "0")).join("-")
    write(CHANGELOG, promoted(read(CHANGELOG), version, date))
    rewritten(PACKAGE, /("version": ")([^"]+)(")/, version)
    for (const [name, pattern] of Object.entries(PINS)) rewritten(`${TEMPLATE}/${name}`, pattern, version)
    console.log(`${current} → ${version}  (${date})`)
    for (const path of [PACKAGE, CHANGELOG, `${TEMPLATE}/`]) console.log(`  ${path}`)
    console.log("\nthe site's /changelog/ follows overnight, once this is on main; now:")
    console.log("gh workflow run pages.yml -R hermez-agency/ponos-website")
    console.log("review the diff, commit it, then: node scripts/release.mjs check")
  },

  check: (version, { branch }) => check(version ?? currentVersion(), branch),

  publish(given) {
    const tag = process.env.GITHUB_REF_NAME
    const version = given ?? (tag && MICRO.test(tag) ? tag : currentVersion())
    if (tag && tag !== version) throw new Problem(`the tag being built is ${tag}, but ${PACKAGE} says ${version}: it was placed on a commit that does not carry its version`)
    const [misfit] = misfits(version)
    if (misfit) throw new Problem(misfit)
    const archive = `dist/ponos-${version}.tar.gz`
    const files = [archive, `${archive}.sha256`]
    const notes = notesFor(version)
    if (gh("release", "view", version).status === 0) return console.log(`  · ${version} is already released — nothing to do`)
    for (const file of files) if (!existsSync(join(ROOT, file))) throw new Problem(`${file} is not there: node scripts/pack.mjs --version ${version}`)
    // release.yml does not check again what ci.yml has: it has to have.
    const problem = isMicro(version) && ciProblem(git("rev-parse", "HEAD").said)
    if (problem) throw new Problem(problem)
    // A prerelease never is GitHub's « Latest », which is what a stranger is shown.
    const kind = parse(version).before ? ["--prerelease"] : []
    const { said, status, wrong } = run("gh", ["release", "create", version, "--verify-tag", ...kind, "--title", `${NAME} ${version}`, "--notes-file", "-", ...files], notes)
    if (status !== 0) throw new Problem(`gh release create: ${wrong || said}`)
    console.log(`  ✓ ${said || version}`)
  },

  /**
   * What ci.yml runs on every push to main: a version reaches its tag whoever merged it. The one
   * it gave is left in `GITHUB_OUTPUT`, for release.yml to be started on it.
   */
  tag(given, { branch }) {
    for (let tries = 0; tries < 10; tries += 1) {
      const { version = given, why } = given ? { why: tagExists(given) && `${given} already exists` } : due()
      if (why) return console.log(`  · ${why} — nothing to do`)
      if (check(version, branch, { claiming: true }) !== 0) return 1
      const problem = ciProblem(git("rev-parse", "HEAD").said)
      if (problem) throw new Problem(problem)
      const created = git("tag", "-a", version, "-m", `${NAME} ${version}`)
      if (created.status !== 0) throw new Problem(`git tag ${version}: ${created.wrong}`)
      const pushed = git("push", "origin", `refs/tags/${version}`)
      if (pushed.status === 0) {
        if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`)
        return console.log(`  ✓ ${version} pushed`)
      }
      git("tag", "--delete", version)
      if (!tagExists(version)) throw new Problem(`git push origin ${version}: ${pushed.wrong}`)
      console.log(`  · ${version} went to another commit meanwhile: looking again`)
    }
    throw new Problem("every number was taken by another commit")
  },

  /**
   * Which version `next` is is read from the registry, never from the run that asks: two of them
   * end in any order, and the last to ask still finds the newest.
   */
  next() {
    const version = published().find((one) => (isMicro(one) || !parse(one).before) && hasImage(one))
    if (!version) throw new Problem("no version has an image")
    const { status, wrong } = run("docker", ["buildx", "imagetools", "create", "--tag", `${IMAGE}:next`, `${IMAGE}:${version}`])
    if (status !== 0) throw new Problem(`${IMAGE}:next could not be moved: ${wrong}`)
    console.log(`  ✓ ${IMAGE}:next is ${version}`)
  },

  dokploy: (version) => console.log(prepareCatalogue(version ?? currentVersion())),

  /** Said, and never a failure. */
  catalogue() {
    let message
    try {
      const last = asked("release", "view", "--repo", REPOSITORY, "--json", "tagName").tagName.replace(/^v/, "")
      const listed = catalogueVersion()
      if (compare(listed, last) >= 0) return console.log(`  ✓ ${CATALOGUE} carries ${listed}, the last release is ${last}`)
      message = `${CATALOGUE} is at ${listed}, the last release is ${last}: node scripts/release.mjs dokploy ${last}`
    } catch (error) {
      message = `${CATALOGUE} could not be compared with the last release: ${error.message}`
    }
    message = message.replaceAll(/\s+/g, " ")
    console.log(process.env.GITHUB_ACTIONS ? `::warning title=Dokploy catalogue::${message}` : `  ! ${message}`)
  },
}

const { positionals, values } = parseArgs({ allowPositionals: true, options: { branch: { type: "string", default: "main" } } })
const [verb = "", ...words] = positionals
if (!Object.hasOwn(VERBS, verb) || words.length > 1) {
  console.error(`usage: node scripts/release.mjs ${Object.keys(VERBS).join(" | ")} [VERSION]`)
  process.exit(2)
}
try {
  process.exitCode = VERBS[verb](words[0], values) || 0
} catch (error) {
  if (!(error instanceof Problem)) throw error
  console.log(`  ✗ ${error.message}`)
  process.exitCode = 1
}
