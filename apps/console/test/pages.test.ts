/**
 * What a browser is handed: how much of it, from where, in whose colours, and in French as in
 * English. The built console and its sources; what a page does is the browser tests'.
 */

import { globSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { gzipSync } from "node:zlib"

import { ACCEPTED } from "@ponos/core"
import { PERMISSIONS, parsed } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { ACCEPTED as offered } from "../../../packages/chat/src/lib/composer.ts"
import { conflictOf } from "../src/lib/conflicts.ts"
import { FRENCH } from "../src/lib/french.ts"
import { REFUSALS } from "../src/lib/refusals.ts"
import { SETTINGS_FRENCH } from "../src/lib/settings-french.ts"
import { GROUPS, SECTIONS } from "../src/server/settings-fields.ts"
import { KEY, serving } from "./serving.ts"
import { ask } from "./support.ts"

const HERE = resolve(import.meta.dirname, "..")
const ROOT = resolve(HERE, "../..")
const CLIENT = join(HERE, "dist/client")
const read = (path: string) => readFileSync(join(HERE, path), "utf8")
const built = readdirSync(join(CLIENT, "assets"))

/** The console's own stylesheet and script, whatever hash the build gave them. */
function own(extension: string): string {
  const found = built.filter((name) => new RegExp(`^console-.{8}\\.${extension}$`).test(name))
  expect(found).toHaveLength(1)
  return readFileSync(join(CLIENT, "assets", found[0] ?? ""), "utf8")
}

/*
 * What the first load fetches — the page, the scripts and the stylesheet it names, the icon —
 * and the dictionary a French reader's page then asks for, gzipped. It only grows by a ticket
 * that says so: what the board does not draw goes behind a `lazy()`, and what only those pages
 * say goes with them, in a dictionary of theirs.
 */
const BUDGET = 564_000

test("the first load of a French page stays under its budget", async () => {
  const { address } = await serving()
  const page = String((await ask(address, "GET", "/", { headers: KEY })).body)
  const french = built.filter((name) => /^french-.*\.js$/.test(name))
  expect(french).toHaveLength(1)
  const first = [...new Set(Array.from(page.matchAll(/\/static\/([\w./-]+)/g), ([, name = ""]) => name))].filter((name) => name.startsWith("assets/"))
  expect(first.some((name) => name.endsWith(".css")) && first.some((name) => name.endsWith(".js"))).toBe(true)
  expect(first).not.toContain(`assets/${french[0]}`)
  // The hundred icons a workflow's node may be given come with its page (`bundle.ts`).
  expect(built.some((name) => name.startsWith("workflow-icons-"))).toBe(true)
  expect(first.filter((name) => name.includes("workflow"))).toEqual([])
  const files = [...first, `assets/${french[0]}`].map((name) => readFileSync(join(CLIENT, name)))
  const weight = [Buffer.from(page), ...files].reduce((sum, bytes) => sum + gzipSync(bytes, { level: 9 }).length, 0)
  expect(weight).toBeLessThan(BUDGET)
})

test("nothing the page loads comes from anywhere but this machine", () => {
  const reaches = /(?:src|href)=["']http|url\(["']?http|@import|\/\/unpkg|\/\/cdn/
  const files = globSync(["assets/*.{js,css}", "*.html", "sw.js"], { cwd: CLIENT })
  expect(files.length).toBeGreaterThan(50)
  expect(files.filter((name) => reaches.test(readFileSync(join(CLIENT, name), "utf8")))).toEqual([])
})

test("one theme, Brand Assets': Ponos builds from its tokens and sets no value of its own", () => {
  const theme = read("src/theme.css")
  expect(theme).toContain("hermez-agency/brand-assets@")
  expect(theme).toContain(".dark {")
  const values = Array.from(read("src/tokens.css").replaceAll(/\/\*[^]*?\*\//g, "").matchAll(/--[\w-]+:\s*([^;]+);/g), ([, value = ""]) => value.trim())
  expect(values.length).toBeGreaterThan(0)
  expect(values.filter((value) => !value.startsWith("var(--"))).toEqual([])
  expect(read("src/index.css")).not.toContain("--primary:")
})

test("the scrollbars are the theme's, drawn once, and one class only hides them", () => {
  expect(read("src/theme.css")).toContain("scrollbar-color: var(--border) transparent;")
  const index = read("src/index.css")
  const hidden = /@utility scrollbar-none \{\n([^]*?)\n\}\n/.exec(index)
  expect(hidden?.[1]?.split(/\s+/).filter(Boolean).join(" ")).toBe("scrollbar-width: none; &::-webkit-scrollbar { display: none; }")
  expect(index.replace(hidden?.[0] ?? "", "")).not.toContain("scrollbar")
  expect(own("css")).toContain("scrollbar-color")
})

test("whatever can be clicked shows a hand, whatever is disabled says no", () => {
  for (const sheet of [read("src/index.css"), own("css")]) {
    const text = sheet.replaceAll(/\s+/g, "")
    for (const rule of ["button:not(:disabled)", "cursor:pointer", "button:disabled", "cursor:not-allowed"]) expect(text).toContain(rule)
  }
})

test("one robot, the mascot's, and the logo wherever Ponos is shown", () => {
  const drawings = globSync(["{apps,packages,docker,desktop}/**/ponos-robot.js"], { cwd: ROOT, exclude: (name) => /node_modules|dist/.test(String(name)) })
  expect(drawings).toEqual([])
  expect(read("src/components/console/robot.tsx")).toContain('"@mascot/ponos-robot.js"')
  expect(read("src/routes/__root.tsx")).toContain("mascot/favicon.svg")
  const drawn = (path: string) => readFileSync(join(ROOT, path), "utf8")
  expect(drawn("docker/dokploy/ponos.svg")).toBe(drawn("mascot/logo.svg"))
  // Flat, on every page: only the icon of the app is drawn in matter.
  expect(drawn("mascot/logo.svg")).not.toMatch(/Gradient|filter|prefers-color-scheme/)
  expect(drawn("mascot/ponos-robot.js")).not.toMatch(/Gradient|feGaussianBlur/)
  expect(drawn("mascot/icon.svg")).toContain("linearGradient")
})

test("every sentence about a setting has its French", () => {
  // The pages' titles are drawn before the settings' own dictionary is fetched.
  expect(GROUPS.map(({ title }) => title).filter((title) => !(title in FRENCH))).toEqual([])
  const dictionary = { ...FRENCH, ...SETTINGS_FRENCH }
  const fields = SECTIONS.flatMap((section) => section.fields)
  const said = [...GROUPS, ...SECTIONS].flatMap(({ title, blurb }) => [title, blurb])
  for (const { after, grid, help, label, options, placeholder, short, unit } of fields) {
    said.push(label, help ?? "", after ?? "", unit ?? "", placeholder ?? "", ...Object.values(options ?? {}), grid === "subtype" ? "" : (short ?? ""))
  }
  expect(said.filter((sentence) => sentence && !(sentence in dictionary))).toEqual([])
  // A sub-type is a word of the board, and is never translated.
  expect(fields.filter(({ grid, short = "" }) => grid === "subtype" && short in dictionary)).toEqual([])
})

test("what the server refuses with is on the page's list, and has its French", () => {
  const known = new Set(REFUSALS.map((template) => template.replaceAll(/\{\{\w+\}\}/g, "{{}}")))
  const raised = ["goals", "schedules", "projects", "settings", "console"].flatMap((name) =>
    Array.from(read(`src/server/${name}.ts`).matchAll(/new (?:Invalid|NotThere|Refusal)\((?:\d+, )?(?:"((?:[^"\\]|\\.)*)"|`([^`]*)`)/g), ([, plain, template = ""]) =>
      (plain ?? template).replaceAll(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, "{{}}"),
    ),
  )
  expect(raised).toContain("nothing to change")
  // A value and nothing else is in the system's own words, and a body of another shape is no page's.
  known.add("Input should be a valid list")
  expect(raised.filter((sentence) => /[a-z]/.test(sentence.replaceAll("{{}}", "")) && !known.has(sentence))).toEqual([])
  expect(REFUSALS.filter((template) => !(template in FRENCH))).toEqual([])
})

test("a ticket changed meanwhile is said in the page's words, whoever refused", () => {
  const journal = readFileSync(join(ROOT, "apps/daemon/src/reports/columns.ts"), "utf8")
  const written = Array.from(/const detail =\n([^]*?)\n {2}write/.exec(journal)?.[1]?.matchAll(/`([^`]*)`/g) ?? [], ([, part = ""]) => part).join("")
  const words: Record<string, string> = { target: "blocked", found: "cancelled", known: "progress" }
  const sentence = written.replaceAll(/\$\{(\w+)\}/g, (_, name: string) => words[name] ?? "")
  expect(conflictOf({ sync_error: sentence })).toMatchObject({ wanted: "blocked", found: "cancelled" })
  const [, console = ""] = /class Conflict [^]*?super\(`([^`]*)`\)/.exec(read("src/server/outbox.ts")) ?? []
  expect(conflictOf({ sync_error: console.replace("${found}", "done"), sync_status: "ready" })).toMatchObject({ found: "done" })
})

test("the page and the server take the same files", () => {
  expect(Object.keys(offered).toSorted()).toEqual(Object.keys(ACCEPTED).toSorted())
})

test("the example of the configuration says the code's own permissions", () => {
  const { permissions } = parsed(readFileSync(join(ROOT, "config.example.toml"), "utf8"))
  expect(permissions).toEqual(PERMISSIONS)
})
