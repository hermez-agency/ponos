#!/usr/bin/env node
/**
 * The documentation of the Ponos that runs on Node, kept apart until that Ponos is released.
 *
 *     node scripts/node-docs.mjs preview <directory>  # the whole of it, as it will read
 *     node scripts/node-docs.mjs save <directory>     # after an edit there: packaging/docs again
 *     node scripts/node-docs.mjs check                # says which pages have moved under it
 *     node scripts/node-docs.mjs apply                # the switch: on the pages themselves
 *
 * The site publishes `guide/` every night, and the README is what a stranger reads: neither
 * can describe a version nobody can install. So what changes waits in `packaging/docs/`, a
 * patch per page, and a file that is not a patch is put in place whole.
 *
 * Patches rather than copies of the pages: the guide goes on changing with the Python, and a
 * copy would be out of date the next day without a word. A sentence added elsewhere in a page
 * passes under its patch; one changed on both sides is a hunk that no longer fits, which
 * `check` names. That is no reason to refuse the pull request that wrote it, so no test does.
 */

import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"

const ROOT = resolve(import.meta.dirname, "..")
const KEPT = join(ROOT, "packaging", "docs")
const PATCH = ".patch"

const filesUnder = (folder) =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
        .toSorted()
    : []

/** What the documentation is made of today, from the root of the repository. */
const pages = () => [
  ...["README.md", "CONTRIBUTING.md", "AGENTS.md", "DEPLOY.md"],
  ...filesUnder(join(ROOT, "guide")).map((name) => join("guide", name)),
]

function put(from, to) {
  mkdirSync(dirname(to), { recursive: true })
  cpSync(from, to)
}

function git(words, cwd) {
  // Outside any repository: inside one, `git apply` passes over a path it does not track, in silence.
  const env = { ...process.env, GIT_CEILING_DIRECTORIES: dirname(cwd), LC_ALL: "C" }
  return spawnSync("git", words, { cwd, env, encoding: "utf8", maxBuffer: 1 << 28 })
}

/** The whole documentation, written in `target`; the pages one change of which no longer fits. */
function preview(target) {
  if (existsSync(target) && readdirSync(target).length > 0) throw new Error(`${target} is not empty`)
  for (const page of pages()) put(join(ROOT, page), join(target, page))
  const moved = []
  for (const name of filesUnder(KEPT)) {
    if (!name.endsWith(PATCH)) {
      put(join(KEPT, name), join(target, name))
      continue
    }
    // What still fits is written all the same, and the rest is left out.
    const done = git(["apply", "--reject", join(KEPT, name)], target)
    if (done.status === 0) continue
    const page = name.slice(0, -PATCH.length)
    rmSync(join(target, `${page}.rej`), { force: true })
    moved.push(page)
  }
  return moved
}

function save(edited) {
  const scratch = mkdtempSync(join(tmpdir(), "ponos-docs-"))
  try {
    const known = new Set(pages())
    rmSync(KEPT, { recursive: true, force: true })
    for (const name of filesUnder(edited)) {
      if (!known.has(name)) {
        put(join(edited, name), join(KEPT, name))
        continue
      }
      put(join(ROOT, name), join(scratch, "a", name))
      put(join(edited, name), join(scratch, "b", name))
      // Full names of the blobs: what `apply` merges three ways from.
      const words = ["diff", "--no-index", "--no-prefix", "--full-index", "--no-color", "--no-ext-diff", join("a", name), join("b", name)]
      const { status, stderr, stdout } = git(words, scratch)
      if (status > 1) throw new Error(stderr)
      if (!stdout) continue
      mkdirSync(dirname(join(KEPT, name)), { recursive: true })
      writeFileSync(join(KEPT, `${name}${PATCH}`), stdout)
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/** On the pages themselves; a sentence changed on both sides is left as git leaves a conflict. */
function apply() {
  const conflicts = []
  for (const name of filesUnder(KEPT)) {
    if (!name.endsWith(PATCH)) {
      put(join(KEPT, name), join(ROOT, name))
      continue
    }
    const { status, stderr } = spawnSync("git", ["apply", "--3way", join(KEPT, name)], { cwd: ROOT, encoding: "utf8" })
    if (status === 0) continue
    const page = name.slice(0, -PATCH.length)
    // Neither merged nor marked: its patch is the only place the change is still written.
    if (!/^U /m.test(stderr)) throw new Error(`${page}: ${stderr.trim()}`)
    conflicts.push(page)
  }
  rmSync(KEPT, { recursive: true, force: true })
  return conflicts
}

const [verb, folder] = process.argv.slice(2)
const tell = (names, what) => {
  for (const name of names) console.error(`${name}: ${what}`)
}
if (verb === "preview" && folder) {
  tell(preview(resolve(folder)), "a change no longer fits this page, and was left out")
} else if (verb === "save" && folder) {
  save(resolve(folder))
} else if (verb === "check") {
  const scratch = mkdtempSync(join(tmpdir(), "ponos-docs-"))
  try {
    const moved = preview(scratch)
    tell(moved, "a change no longer fits this page")
    process.exitCode = moved.length > 0 ? 1 : 0
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
} else if (verb === "apply") {
  const conflicts = apply()
  tell(conflicts, "in conflict, to settle by hand")
  process.exitCode = conflicts.length > 0 ? 1 : 0
} else {
  console.error("usage: node scripts/node-docs.mjs preview <directory> | save <directory> | check | apply")
  process.exitCode = 2
}
