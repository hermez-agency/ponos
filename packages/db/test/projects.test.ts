/** `test_project_settings.py`, `test_library.py` and what `test_config.py` says of a project's validation. */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { RUNNER, type Runner } from "@ponos/core/agent"
import { expect, test } from "vitest"

import {
  createTicket,
  FileRefused,
  FileTooLarge,
  findPageFile,
  Library,
  NoSuchFile,
  ProjectSettings,
  schema,
  servedAs,
  updateTicket,
} from "../src/index.ts"
import { board, folder, home, python } from "./support.ts"

const PROJECT = "0123456789abcdef0123456789abcdef"
const PAGE = "1234abcd-0000-0000-0000-00000000beef"
const MB = 1024 * 1024

function runner(code: boolean): Runner {
  return { ...RUNNER, workspace_root: "/", force_validated_code: code }
}

function bytes(text: string): Buffer[] {
  return [Buffer.from(text)]
}

test("a project holds its path and its vault keys, and lets them go", () => {
  const on = board()
  const own = new ProjectSettings(on)
  expect([own.path(PROJECT), own.vault(PROJECT)]).toEqual(["", {}])
  own.setPath(PROJECT, "Brevo", " ~/workspace/brevo ")
  own.setVault(PROJECT, "Brevo", { NPM_TOKEN: "hermez/npm", " ": "x", EMPTY: "" })
  expect(own.path(PROJECT)).toBe("~/workspace/brevo")
  expect(own.everyVault()).toEqual({ Brevo: { NPM_TOKEN: "hermez/npm" } })
  own.setPath(PROJECT, "Brevo", "")
  own.setVault(PROJECT, "Brevo", {})
  expect(own.everyVault()).toEqual({})
  expect(on.read((orm) => orm.select().from(schema.projectSettings).all())).toEqual([])
  expect(() => own.setPath("", "Nobody", "/x")).toThrow("only a project with a page")
})

test("a key this version does not know survives a save", () => {
  const on = board()
  const settings = '{"tomorrow": [1], "path": "/a"}'
  on.write((orm) => orm.insert(schema.projectSettings).values({ project: PROJECT, name: "Brevo", settings }).run())
  new ProjectSettings(on).setPath(PROJECT, "Brevo", "")
  const row = on.read((orm) => orm.select().from(schema.projectSettings).get())
  expect(JSON.parse(row?.settings ?? "")).toEqual({ tomorrow: [1] })
})

test("a project with its own validation overrides the file both ways", () => {
  const on = board()
  const own = new ProjectSettings(on)
  const [eager, quiet] = [runner(true), runner(false)]
  expect(own.validation(PAGE)).toBeNull()
  expect(own.forcedValidation(eager, "code", PAGE)).toBe("global")
  expect(own.forcedValidation(quiet, "code", PAGE)).toBe("")
  expect(own.forcedValidation(eager, "", PAGE)).toBe("")

  own.setValidation(PAGE, "Client", { publication: true })
  expect(own.forcedValidation(eager, "code", PAGE)).toBe("")
  expect(own.forcedValidation(eager, "publication", PAGE)).toBe("project")
  own.setValidation(PAGE, "Client", { code: true })
  expect(own.forcedValidation(quiet, "code", PAGE)).toBe("project")
  expect(own.forcedValidation(eager, "code", "f".repeat(32))).toBe("global")
  expect(own.forcedValidation(eager, "code", "")).toBe("global")
  expect(own.validation(PAGE.replaceAll("-", "").toUpperCase())).toMatchObject({ code: true, diagnostic: false })
  expect(own.owningValidation()).toEqual([{ id: PAGE.replaceAll("-", ""), name: "Client" }])

  own.setValidation(PAGE, "Client", null)
  expect(own.owningValidation()).toEqual([])
  expect(own.forcedValidation(eager, "code", PAGE)).toBe("global")

  // What cannot be read is never a merge nobody read — and changes nothing of the rest.
  on.client.exec("DROP TABLE project_settings")
  expect(own.forcedValidation(eager, "code", PAGE)).toBe("")
  expect([own.path(PAGE), own.selfReview(PAGE), own.everyVault()]).toEqual(["", null, {}])
  expect(own.localCi(PAGE)).toEqual({ enabled: null, command: "" })
})

test("a ticket overrules its project and the file both ways", () => {
  const on = board()
  const own = new ProjectSettings(on)
  const [eager, quiet] = [runner(true), runner(false)]
  const { id } = createTicket(on, "T")
  const asked = (file: Runner, project = PAGE) => own.forcedValidation(file, "code", project, id)
  expect([asked(eager), asked(quiet)]).toEqual(["global", ""])
  own.setValidation(PAGE, "Client", { code: false })
  updateTicket(on, id, { validation: "forced" })
  expect([asked(eager), asked(quiet, "")]).toEqual(["ticket", "ticket"])
  expect(own.forcedValidation(eager, "", PAGE, id)).toBe("")
  own.setValidation(PAGE, "Client", { code: true })
  updateTicket(on, id, { validation: "free" })
  expect([asked(eager), asked(eager, "")]).toEqual(["", ""])
  updateTicket(on, id, { validation: "" })
  expect(asked(eager)).toBe("project")
  expect(own.forcedValidation(eager, "code", PAGE, "0".repeat(32))).toBe("project")
})

function everything(own: ProjectSettings) {
  return {
    validation: own.validation(PROJECT),
    ideas: own.ideas(PROJECT),
    local_ci: own.localCi(PROJECT),
    self_review: own.selfReview(PROJECT),
    browser: own.browser(PROJECT),
    path: own.path(PROJECT),
    vault: own.vault(PROJECT),
    setup: own.setup(PROJECT),
    preview: own.preview(PROJECT),
    plan: own.plan(PROJECT),
    diagnostic: own.diagnostic(PROJECT),
  }
}

test("every setting the Python keeps is read here, and the other way round", () => {
  const theirs = home()
  python(theirs, "settings-fill")
  const read = everything(new ProjectSettings(board(theirs.state)))
  expect(read).toEqual(python(theirs, "settings-dump"))
  expect(read).toMatchObject({ ideas: false, path: "~/été", plan: { priority: 75 }, browser: "chrome" })

  const mine = home()
  const own = new ProjectSettings(board(mine.state))
  own.setValidation(PROJECT, "Brevo", read.validation)
  own.setIdeas(PROJECT, "Brevo", read.ideas)
  own.setLocalCi(PROJECT, "Brevo", read.local_ci)
  own.setSelfReview(PROJECT, "Brevo", read.self_review)
  own.setBrowser(PROJECT, "Brevo", read.browser)
  own.setPath(PROJECT, "Brevo", read.path)
  own.setVault(PROJECT, "Brevo", read.vault)
  own.setSetup(PROJECT, "Brevo", read.setup)
  own.setPreview(PROJECT, "Brevo", read.preview)
  own.setPlan(PROJECT, "Brevo", read.plan)
  own.setDiagnostic(PROJECT, "Brevo", read.diagnostic)
  expect(python(mine, "settings-dump")).toEqual(read)
  expect([own.everyIdeas().get(PROJECT), own.owningSetup()[0]?.command]).toEqual([false, "make setup"])
})

// -- the library -------------------------------------------------------------

function library() {
  const state = folder()
  return new Library(board(state), state)
}

test("a file for one project is told to it and to no other", async () => {
  const on = library()
  const kept = await on.save("charter.pdf", bytes("%PDF"), 4, MB, { description: "The brand  charter", projects: ["PROJ-X"] })
  await on.save("cv.pdf", bytes("%PDF"), 4, MB)
  const mine = on.forPrompt("proj-x")
  expect(mine).toContain(`${on.pathOf(kept)} — charter.pdf — The brand charter`)
  expect(mine).toHaveLength(2)
  expect(on.forPrompt("proj-y").join()).not.toContain("charter.pdf")
  expect(on.forPrompt()).toHaveLength(1)
  expect(readFileSync(on.pathOf(kept), "utf8")).toBe("%PDF")
  expect(statSync(on.pathOf(kept)).mode & 0o777).toBe(0o600)
})

test("files are renamed, moved, filtered and deleted", async () => {
  const on = library()
  const { id } = await on.save("quote.pdf", bytes("%PDF"), 4, MB, { tags: "Contract, 2026, contract" })
  expect(on.tags()).toEqual(["2026", "contract"])
  expect(on.listing({ tag: "Contract" })).toHaveLength(1)
  expect([on.listing({ search: "QUOTE" }).length, on.listing({ search: "invoice" }).length]).toEqual([1, 0])
  expect(on.edit(id, { name: "devis.pdf", projects: ["proj-x"] })).toMatchObject({ name: "devis.pdf", projects: ["projx"] })
  expect(on.listing({ project: "proj-y" })).toEqual([])
  expect(() => on.edit(id, { name: "devis.png" })).toThrow(FileRefused)
  expect(on.used()).toEqual({ files: 1, bytes: 4 })
  const path = on.pathOf(on.get(id))
  on.delete(id)
  expect(existsSync(path)).toBe(false)
  expect(() => on.get(id)).toThrow(NoSuchFile)
})

test("a file too large, forbidden, empty or cut short leaves nothing behind", async () => {
  const state = folder()
  const on = new Library(board(state), state)
  await expect(on.save("page.html", bytes("<script>"), 8, MB)).rejects.toThrow(FileRefused)
  await expect(on.save("big.pdf", bytes("x".repeat(20)), 20, 10)).rejects.toThrow(FileTooLarge)
  await expect(on.save("empty.pdf", [], 0, MB)).rejects.toThrow("is empty")
  await expect(on.save("cut.pdf", bytes("abc"), 10, MB)).rejects.toThrow("cut short (3 of 10 bytes)")
  expect(readdirSync(join(state, "library"))).toEqual([])
  expect(on.used().files).toBe(0)
  // Longer than announced: only what was announced is kept. And a name stays in the folder.
  const kept = await on.save("../../été/a$b.pdf", bytes("abcdef"), 3, MB)
  expect([kept.size, kept.name, readFileSync(on.pathOf(kept), "utf8")]).toEqual([3, "a-b.pdf", "abc"])
})

test("a prompt lists only what fits", async () => {
  const on = library()
  for (let number = 0; number < 45; number += 1) {
    await on.save(`file-${number}.txt`, bytes("x"), 1, MB, { description: "d".repeat(200) })
  }
  const lines = on.forPrompt("p")
  expect(lines.slice(0, -1).join("").length).toBeLessThanOrEqual(3000)
  expect(lines.at(-1)).toBe(`(${45 - lines.length + 1} more files were left out to stay short)`)
})

test("an attachment is kept by copy, and the library is one for both programs", async () => {
  const at = home()
  const on = new Library(board(at.state), at.state)
  const source = join(at.state, "shot.png")
  writeFileSync(source, "PNG")
  expect(await on.keepFile(source, "shot.png", MB, { projects: ["ab"] })).toMatchObject({ kind: "image", size: 3 })
  expect(existsSync(source)).toBe(true)

  python(at, "library-keep")
  expect(on.listing({ tag: "été" })).toMatchObject([{ name: "devis.pdf", projects: ["ab"], size: 5 }])
  expect(on.listing()).toEqual(python(at, "library-listing"))
  expect(on.forPrompt("ab")).toEqual(python(at, "library-prompt"))
})

test("a page's file is found by its block, and shown only when a browser cannot run it", () => {
  const state = folder()
  mkdirSync(join(state, "page-files"))
  for (const name of [`${PROJECT}.png`, `${"a".repeat(32)}.gone`, `${"b".repeat(32)}.svg`]) {
    writeFileSync(join(state, "page-files", name), "x")
  }
  const found = findPageFile(state, "01234567-89AB-cdef-0123-456789abcdef")
  expect(found).toBe(join(state, "page-files", `${PROJECT}.png`))
  expect(servedAs(found ?? "")).toEqual({ type: "image/png", inline: true })
  expect([findPageFile(state, "a".repeat(32)), findPageFile(state, "../x"), findPageFile("/nowhere", PROJECT)]).toEqual([null, null, null])
  expect(servedAs(findPageFile(state, "b".repeat(32)) ?? "").inline).toBe(false)
})
