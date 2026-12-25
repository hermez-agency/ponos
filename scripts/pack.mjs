#!/usr/bin/env node
/**
 * One version of the TypeScript Ponos, packed: everything it runs on but Node itself.
 *
 *     node scripts/pack.mjs                     # dist/ponos-<version>.tar.gz, and its .sha256
 *     node scripts/pack.mjs --into <directory>  # the same files, unpacked there
 *     node scripts/pack.mjs --version 2.0.0     # a number other than package.json's
 *     node scripts/pack.mjs --no-build          # what `pnpm run build` left, as it is
 *
 * An installation unpacks this rather than cloning the repository and building it: a build
 * takes a gigabyte of tools and a minute, and nobody's machine should need either to run
 * Ponos. No package in it is compiled for a system, which is checked here: one archive for
 * every machine, and `setup.sh`, in it, brings the Node of the machine it lands on.
 *
 * The packages are copied from the workspace's own `node_modules`, following what each one
 * declares, so that what is shipped is what `pnpm-lock.yaml` says and the tests ran on —
 * `pnpm deploy` resolves the ranges again. Of the console's, only those its built server
 * still imports: the pages are in its built files already, and their libraries weigh 400 MB.
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { builtinModules } from "node:module"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"

const ROOT = resolve(import.meta.dirname, "..")
const { values: given } = parseArgs({
  options: {
    into: { type: "string" },
    out: { type: "string", default: join(ROOT, "dist") },
    version: { type: "string" },
    "no-build": { type: "boolean", default: false },
  },
})

const read = (path) => JSON.parse(readFileSync(path, "utf8"))
const git = (...words) => execFileSync("git", words, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()

/** Where the program itself is, in the archive: the others are beside it, in `node_modules`. */
const PROGRAM = "@ponos/cli"
/** What each of our own packages runs; any other is taken whole. */
const OURS = { "@ponos/console": ["dist/alone", "dist/client", "dist/server", "server.js"] }

// -- the packages -------------------------------------------------------------------------

function filesUnder(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

/** The packages the console's built server names. */
function importedByConsole(root) {
  const files = ["dist/server", "dist/alone"].flatMap((name) => filesUnder(join(root, name)))
  const named = files
    .filter((path) => path.endsWith(".js"))
    .flatMap((path) => [...readFileSync(path, "utf8").matchAll(/\b(?:from|import)\s*\(?["']((?:@[\w.-]+\/)?[\w.-]+)/g)])
    .map(([, name]) => name)
  return new Set(named.filter((name) => !builtinModules.includes(name)))
}

function needed(source, manifest) {
  const { dependencies = {}, optionalDependencies = {}, peerDependencies = {} } = manifest
  const names = Object.keys({ ...dependencies, ...optionalDependencies, ...peerDependencies })
  if (manifest.name !== "@ponos/console") return names
  const imported = importedByConsole(source)
  return names.filter((name) => imported.has(name))
}

/** A dependency as Node finds it from `source`; null for an optional one that is not there. */
function found(name, source) {
  for (let folder = source; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name)
    if (existsSync(candidate)) return realpathSync(candidate)
    if (dirname(folder) === folder) return null
  }
}

/** What a package is made of but does not run: 40 % of the archive. */
const UNUSED = /\.(map|md|markdown|flow|tsbuildinfo|[cm]?ts|tsx)$|(^|\/)(tests?|__tests__|docs|examples?|\.github|node_modules)$/i

function copy(source, target, { name }) {
  mkdirSync(dirname(target), { recursive: true })
  const wanted = OURS[name]
  const taken = wanted ?? (name?.startsWith("@ponos/") ? ["dist"] : ["."])
  for (const part of taken) {
    const from = join(source, part)
    cpSync(from, join(target, part), {
      recursive: true,
      filter: (path) => path === from || !UNUSED.test(path.slice(source.length + 1)) || /^licen[cs]e/i.test(basename(path)),
    })
  }
  cpSync(join(source, "package.json"), join(target, "package.json"))
}

/** Where the package `at` was put, by where it was put: what a second look compares. */
const placed = new Map()

/**
 * Put what `source` needs where Node will find it from `target`: at the top when the name is
 * free there, beside its only user when another version holds it.
 */
function bring(source, target, top) {
  const manifest = read(join(source, "package.json"))
  for (const name of needed(source, manifest)) {
    const dependency = found(name, source)
    if (!dependency) {
      const optional = manifest.optionalDependencies?.[name] ?? manifest.peerDependenciesMeta?.[name]?.optional
      if (!optional) throw new Error(`${manifest.name} needs ${name}, which is not installed: pnpm install`)
      continue
    }
    let seen = ""
    for (let folder = target; !seen && folder.length >= top.length; folder = dirname(folder)) {
      seen = placed.get(join(folder, "node_modules", name)) ?? ""
    }
    if (seen === dependency) continue
    const where = join(seen ? target : top, "node_modules", name)
    placed.set(where, dependency)
    copy(dependency, where, read(join(dependency, "package.json")))
    bring(dependency, where, top)
  }
}

// -- the version --------------------------------------------------------------------------

function release() {
  const number = given.version ?? read(join(ROOT, "package.json")).version
  const [commit, short, date, subject] = git("log", "-1", "--format=%H%x1f%h%x1f%cI%x1f%s").split("\x1f")
  // As the Python says it: between two releases, the number alone names a hundred commits.
  const named = given.version !== undefined || git("tag", "--points-at", "HEAD").split("\n").includes(number)
  return { version: named ? number : `${number}+${short}`, commit, date, subject, repository: "https://github.com/hermez-agency/ponos.git" }
}

/** Everything an installation reads that is not a package. */
const BESIDE = [
  ["packaging/ponos.in", "bin/ponos.in"],
  ["packaging/setup.sh", "setup.sh"],
  ["packaging/node.txt", "node.txt"],
  ["systemd/ponos.service.in", "systemd/ponos.service.in"],
  ["systemd/ponos-web.service.in", "systemd/ponos-web.service.in"],
  ["systemd/ponos-tailscale.service.in", "systemd/ponos-tailscale.service.in"],
  ["desktop/ponos-url-handler.desktop.in", "desktop/ponos-url-handler.desktop.in"],
  ["src/ponos/icons", "icons"],
  ["config.example.toml", "config.example.toml"],
  ["CHANGELOG.md", "CHANGELOG.md"],
  ["LICENSE", "LICENSE"],
]

function assemble(target) {
  const source = join(ROOT, "apps", "cli")
  const main = join(source, "dist", "main.js")
  if (!existsSync(main)) throw new Error(`${main} is not built`)
  copy(source, target, { name: PROGRAM })
  bring(source, target, target)
  for (const [from, to] of BESIDE) cpSync(join(ROOT, from), join(target, to), { recursive: true })
  for (const name of ["setup.sh", "dist/main.js"]) chmodSync(join(target, name), 0o755)
  const compiled = filesUnder(target).filter((path) => path.endsWith(".node"))
  if (compiled.length > 0) throw new Error(`compiled for one system, and an archive is for all: ${compiled.join(", ")}`)
  writeFileSync(join(target, "release.json"), `${JSON.stringify(release(), null, 2)}\n`)
}

function build() {
  const run = (...words) => execFileSync(words[0], words.slice(1), { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
  // Not through pnpm: whoever builds its own commits (`update_channel = "main"`) need not have it.
  run(process.execPath, join(ROOT, "node_modules/typescript/bin/tsc"), "-b")
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build"], {
    cwd: join(ROOT, "apps/console"),
    stdio: ["ignore", "ignore", "inherit"],
  })
}

if (!given["no-build"]) build()
if (given.into) {
  const target = resolve(given.into)
  if (existsSync(target) && readdirSync(target).length > 0) throw new Error(`${target} is not empty`)
  assemble(target)
  console.log(target)
} else {
  const scratch = mkdtempSync(join(tmpdir(), "ponos-pack-"))
  try {
    const { version } = release()
    const name = `ponos-${version.replace("+", "-")}`
    assemble(join(scratch, name))
    mkdirSync(given.out, { recursive: true })
    const archive = join(given.out, `${name}.tar.gz`)
    // Written beside and renamed: an archive is whole or absent.
    execFileSync("tar", ["-czf", `${archive}.partial`, "-C", scratch, name])
    renameSync(`${archive}.partial`, archive)
    const sum = createHash("sha256").update(readFileSync(archive)).digest("hex")
    writeFileSync(`${archive}.sha256`, `${sum}  ${basename(archive)}\n`)
    console.log(archive)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
