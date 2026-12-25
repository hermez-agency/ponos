/**
 * The documentation of the Ponos that runs on Node, held to what it describes — the cases of
 * `tests/test_release.py` and `tests/test_site_source.py` that read the pages.
 *
 * Until the switch it waits in `packaging/docs/`, as what changes in today's pages: it is put
 * together first, by `scripts/node-docs.mjs`. A page that has moved under its change is said
 * and left out, not refused: whoever changed it may know nothing of this one.
 */

import { spawnSync } from "node:child_process"
import { existsSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, normalize, resolve } from "node:path"

import { parsed } from "@ponos/core/agent"
import { afterAll, expect, test } from "vitest"

import type { Command } from "../src/arguments.ts"
import { PONOS } from "../src/commands.ts"

const ROOT = resolve(import.meta.dirname, "../../..")
const SCRIPT = join(ROOT, "scripts/node-docs.mjs")

const docs = mkdtempSync(join(tmpdir(), "ponos-docs-"))
afterAll(() => rmSync(docs, { recursive: true, force: true }))
const put = spawnSync(process.execPath, [SCRIPT, "preview", docs], { encoding: "utf8" })
if (put.status !== 0) throw new Error(put.stderr)
if (put.stderr) console.warn(`${put.stderr}node scripts/node-docs.mjs check`)
const moved = put.stderr.split("\n").map((line) => line.split(":")[0])

const PAGES = ["README.md", "CONTRIBUTING.md", "DEPLOY.md", ...readdirSync(join(docs, "guide")).map((name) => `guide/${name}`)]
const settled = PAGES.filter((page) => !moved.includes(page))

/** As it will be: changed or added by the switch, else what the repository has. */
const place = (path: string) => (existsSync(join(docs, path)) ? join(docs, path) : join(ROOT, path))
const read = (path: string) => readFileSync(place(path), "utf8")

/** The lines of a page, and whether each is in a block of code. */
function* linesOf(text: string): Generator<[line: string, code: boolean]> {
  let fenced = false
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced
    else yield [line, fenced]
  }
}

/** The anchors GitHub gives the headings of a page, and the ones it declares. */
function anchorsOf(text: string): Set<string> {
  const anchors = new Set(["", "readme"])
  for (const [line, code] of linesOf(text)) {
    if (code) continue
    const heading = /^#{1,6} (.+)/.exec(line)?.[1]
    if (heading) anchors.add(heading.trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").replaceAll(" ", "-"))
    for (const [, id = ""] of line.matchAll(/<a id="([^"]+)"/g)) anchors.add(id)
  }
  return anchors
}

const prose = (text: string) =>
  Array.from(linesOf(text), ([line, code]) => (code ? "" : line.replaceAll(/`[^`]*`/g, ""))).join("\n")

const linksOf = (text: string) =>
  Array.from(prose(text).matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g), ([, one, other]) => one ?? other ?? "")

test.each(settled)("%s only links pages, files and headings that exist", (page) => {
  const wrong = linksOf(read(page)).filter((link) => {
    if (/^[a-z]+:/.test(link)) return false
    const [path = "", anchor = ""] = link.split("#")
    const target = path ? normalize(join(dirname(page), path)) : page
    if (!existsSync(place(target))) return true
    return anchor !== "" && !anchorsOf(read(target)).has(anchor)
  })
  expect(wrong).toEqual([])
})

test.each(settled)("%s keeps the address of every heading it has today", (page) => {
  const today = join(ROOT, page)
  const before = existsSync(today) ? anchorsOf(readFileSync(today, "utf8")) : new Set<string>()
  expect(before.difference(anchorsOf(read(page)))).toEqual(new Set())
})

test("what Ponos hands out lands on a page and a heading", () => {
  const sources = [
    ...settled,
    "packaging/install.sh",
    "uninstall.sh",
    "config.example.toml",
    ...globSync(["docker/dokploy/*.{json,toml,yml}", "{apps,packages}/*/src/**/*.{ts,tsx}"], { cwd: ROOT }),
  ]
  const wrong: string[] = []
  let seen = 0
  for (const source of sources) {
    const text = read(source)
    const served = Array.from(text.matchAll(/the-ponos\.app\/docs\/(?:([\w-]+)\/)?(?:#([\w-]+))?/g), ([link, slug, anchor]) => ({
      link,
      page: slug === "contributing" ? "CONTRIBUTING.md" : `guide/${slug ?? "README"}.md`,
      anchor: anchor ?? "",
    }))
    const kept = Array.from(
      text.matchAll(/github\.com\/hermez-agency\/ponos(?:\/blob\/main\/([\w./-]+))?#([\w-]+)/g),
      ([link, page, anchor]) => ({ link, page: page ?? "README.md", anchor: anchor ?? "" }),
    )
    for (const { anchor, link, page } of [...served, ...kept]) {
      seen += 1
      if (!existsSync(place(page)) || !anchorsOf(read(page)).has(anchor)) wrong.push(`${source}: ${link}`)
    }
  }
  expect(wrong).toEqual([])
  // Finding none is the reading that broke.
  expect(seen).toBeGreaterThan(0)
})

test("the README stays a welcome page, and leads to every page of the guide", () => {
  const text = read("README.md")
  expect(Buffer.byteLength(text)).toBeLessThan(30_000)
  const linked = linksOf(text).map((link) => link.split("#")[0])
  expect(PAGES.filter((page) => page.startsWith("guide/") && !linked.includes(page))).toEqual([])
  const listed = linksOf(read("guide/README.md")).map((link) => `guide/${link.split("#")[0]}`)
  expect(PAGES.filter((page) => page.startsWith("guide/") && page !== "guide/README.md" && !listed.includes(page))).toEqual([])
})

/** The `ponos <verb>` a page tells its reader to type: written as code, and at the start of a command. */
function citedIn(text: string): string[] {
  const snippets = [...linesOf(text)].flatMap(([line, code]) =>
    code ? [line] : Array.from(line.matchAll(/`([^`]+)`/g), ([, span = ""]) => span),
  )
  return snippets.flatMap((snippet) =>
    Array.from(snippet.matchAll(/(?:^|[;&|$(]\s*|\b[A-Z_]+=\S*\s+)ponos ([a-z][a-z-]*)/g), ([, verb = ""]) => verb),
  )
}

const VERBS = PONOS.verbs?.commands ?? []

test("the documentation only cites commands that exist", () => {
  const known = new Set(VERBS.map(({ name }) => name))
  const cited = settled.flatMap((page) => citedIn(read(page)).map((verb) => ({ page, verb })))
  expect(cited.filter(({ verb }) => !known.has(verb))).toEqual([])
  // The guide's own list of commands: finding none of it is the reading that broke.
  expect(cited.map(({ verb }) => verb)).toEqual(expect.arrayContaining(["run", "doctor", "service"]))
})

test("the usage block names every command and every option, and nothing else", () => {
  const block = read("guide/usage.md").split("## Usage")[1]?.split("```sh\n")[1]?.split("```")[0] ?? ""
  const lines = block.split("\n").filter((line) => line.startsWith("ponos "))
  const missing: string[] = []
  const look = (command: Command, above: string) => {
    const name = `${above} ${command.name}`
    const under = lines.filter((line) => `${line} `.startsWith(`${name} `)).join("\n")
    if (!under) missing.push(name)
    const flags = command.arguments.flatMap((argument) => [...argument.flags, ...(argument.contrary ? [argument.contrary] : [])])
    for (const flag of flags) if (!new RegExp(`(?<![\\w-])${flag}(?![\\w-])`).test(under)) missing.push(`${name} ${flag}`)
    for (const inner of command.verbs?.commands ?? []) look(inner, name)
  }
  for (const command of VERBS) look(command, "ponos")
  expect(missing).toEqual([])
  const known = new Set(VERBS.map(({ name }) => name))
  expect(lines.filter((line) => !known.has(line.split(/\s+/)[1] ?? ""))).toEqual([])
})

test("site.toml names files that are there, and gives the site every picture of the guide", () => {
  const { changelog, documentation, files, tokens } = parsed(read("site.toml")) as {
    changelog: Record<string, string>
    documentation: Record<string, string>
    files: Record<string, string>
    tokens: { files: string[] }
  }
  const named = [...Object.values(documentation), ...Object.values(changelog), ...tokens.files, ...Object.keys(files)]
  expect(named.filter((path) => !existsSync(place(path)))).toEqual([])

  const given = Object.keys(files)
  const shown = settled
    .filter((page) => page.startsWith("guide/") || page === "CONTRIBUTING.md")
    .flatMap((page) =>
      Array.from(prose(read(page)).matchAll(/(?:!\[[^\]]*\]\(|src="|srcset=")([^)"\s]+)/g), ([, link = ""]) => link)
        .filter((link) => !/^https?:/.test(link))
        .map((link) => normalize(join(dirname(page), link.split("#")[0] ?? ""))),
    )
    // Elsewhere in the repository, the site sends its reader to GitHub.
    .filter((path) => path.startsWith("docs/") || path.startsWith("mascot/"))
  expect(shown.filter((path) => !given.some((one) => path === one || path.startsWith(`${one}/`)))).toEqual([])
})
