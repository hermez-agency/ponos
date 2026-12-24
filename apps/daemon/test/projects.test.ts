import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { isCode } from "@ponos/core"
import { Ledger, Missing, ProjectSettings, type Writing } from "@ponos/db"
import { describe, expect, it } from "vitest"

import { GitError, ownerOf } from "../src/git/repository.ts"
import { isShelved, NoRepository, normalised, Resolver } from "../src/projects.ts"
import { board, executable, github, machine, sh } from "./support.ts"

const FACTORY = "git@github.com:SalvadorCardona/mobile-factory.git"
const TRADER = "git@github.com:SalvadorCardona/trader-ia.git"
const TWO_CLONES = { "trader-ia": TRADER, "labo/trader-ia-copy": "https://github.com/SalvadorCardona/trader-ia" }

/**
 * A workspace of clones, folder → `origin`, and a GitHub that says `renamed` of any name and
 * clones only when `online`; `asked` is every `gh` command it was given.
 */
function workspace(clones: Record<string, string> = {}, { renamed = "", online = false } = {}) {
  const on = machine()
  const root = join(on.root, "workspace")
  mkdirSync(root)
  const clone = (folder: string, origin = "") => {
    sh(on.root, "init", "-q", join(root, folder))
    if (origin) sh(join(root, folder), "remote", "add", "origin", origin)
  }
  for (const [folder, origin] of Object.entries(clones)) clone(folder, origin)
  const log = join(on.root, "gh.log")
  writeFileSync(log, "")
  executable(
    join(on.bin, "gh"),
    `#!/bin/sh
printf '%s\\n' "$*" >> '${log}'
case "$*" in
  "repo view"*) ${renamed ? `echo '${renamed}'` : "exit 1"} ;;
  "repo clone"*)
    git init -q "$5"
    ${online ? 'git -C "$5" remote add origin "git@github.com:$4.git"' : "echo 'no network here' >&2; exit 1"} ;;
  *) exit 97 ;;
esac
`,
  )
  const held = board(on)
  const settings = new ProjectSettings(held)
  const ledger = new Ledger(held, { mask: (text) => text })
  const resolver = () => new Resolver({ root, github: github(), settings, board: ledger })
  const project = (title: string, columns: Record<string, Writing> = {}) => ledger.create("projects", title, columns)
  const asked = () => readFileSync(log, "utf8").split("\n").filter(Boolean)
  return { on, root, clone, settings, ledger, resolver, project, asked }
}

const refusal = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => "",
    (error: unknown) => {
      expect(error).toBeInstanceOf(NoRepository)
      return error instanceof Error ? error.message : ""
    },
  )

it("reads owner and name out of every shape of a remote", () => {
  const name = "SalvadorCardona/trader-ia"
  const [https, ssh] = [`https://github.com/${name}`, `ssh://git@github.com/${name}`]
  for (const url of [TRADER, https, `${https}.git`, `${ssh}.git`]) {
    expect(normalised(url)).toBe("salvadorcardona/trader-ia")
    expect(ownerOf(url)).toBe("salvadorcardona")
  }
  expect(normalised("SalvadorCardona/trader-ia")).toBe("salvadorcardona/trader-ia")
})

describe("locating", () => {
  it("shows a clone by its path or its remote, and never asks GitHub nor clones", async () => {
    const { root, resolver, asked } = workspace({ "mobile-factory": FACTORY }, { online: true })
    const at = resolver()
    const place = join(root, "mobile-factory")
    expect(await at.locate({ github: "SalvadorCardona/mobile-factory" })).toBe(place)
    expect(await at.locate({ path: `${place}/` })).toBe(place)
    expect(await at.locate({ path: join(root, "gone") })).toBeNull()
    expect(await at.locate({ github: "SalvadorCardona/never-cloned" })).toBeNull()
    expect(await at.locate({})).toBeNull()
    expect(asked()).toEqual([])
  })

  it("chooses neither of two clones", async () => {
    const { resolver } = workspace(TWO_CLONES)
    expect(await resolver().locate({ github: "SalvadorCardona/trader-ia" })).toBeNull()
  })

  it("looks where the project's own settings say, for whoever names its page", async () => {
    const { on, settings, resolver, project } = workspace()
    const [own, page] = [join(on.root, "own"), project("Brevo")]
    sh(on.root, "init", "-q", own)
    expect(await resolver().locate({ page })).toBeNull()
    settings.setPath(page, "Brevo", "~/own")
    expect(await resolver().locate({ page })).toBe(own)
    expect(await resolver().locate({})).toBeNull()
    expect((await resolver().resolve(page)).path).toBe(own)
  })

  it("follows a link of the workspace, and looks in no dependency nor hidden folder", async () => {
    const { on, root, clone, resolver } = workspace()
    for (const folder of ["site/node_modules/dep", ".cache/dep", "a/b/c/d/e"]) clone(folder, TRADER)
    expect(await resolver().locate({ github: "SalvadorCardona/trader-ia" })).toBeNull()
    sh(on.root, "init", "-q", join(on.root, "elsewhere"))
    sh(join(on.root, "elsewhere"), "remote", "add", "origin", TRADER)
    symlinkSync(join(on.root, "elsewhere"), join(root, "trader"))
    expect(await resolver().locate({ github: "SalvadorCardona/trader-ia" })).toBe(join(root, "trader"))
  })
})

it("says which projects declare a repository, without looking for it", () => {
  const { settings, resolver, project, asked } = workspace()
  const own = project("Own")
  settings.setPath(own, "Own", "/nowhere")
  const at = resolver()
  expect(at.declares(own)).toBe(true)
  expect(at.declares(project("By path", { path: "/nowhere" }))).toBe(true)
  expect(at.declares(project("By column", { github: "user/repo" }))).toBe(true)
  expect(at.declares(project("Document"))).toBe(false)
  expect(at.declares("f".repeat(32))).toBe(false)
  expect(asked()).toEqual([])
})

describe("resolving", () => {
  it("takes a path that exists before anything else", async () => {
    const { root, resolver, project, asked } = workspace({ "mobile-factory": FACTORY })
    const path = join(root, "mobile-factory")
    const found = await resolver().resolve(project("Jeu", { Path: path, Repository: "SalvadorCardona/somewhere-else" }))
    expect(found).toMatchObject({ name: "Jeu", path, note: "", cloned: "", github: "SalvadorCardona/somewhere-else" })
    expect(asked()).toEqual([])
  })

  it("gives way from a wrong path to the repository, and says which is wrong", async () => {
    const { root, resolver, project, asked } = workspace({ "mobile-factory": FACTORY })
    const page = project("Jeu", {
      Path: join(root, "factory-mobile"),
      Repository: "https://github.com/SalvadorCardona/mobile-factory",
    })
    const found = await resolver().resolve(page)
    expect(found.path).toBe(join(root, "mobile-factory"))
    expect(found.note).toContain("factory-mobile, from the project's Path property, is not a git repository")
    expect(found.note).toContain("Repository found by its origin remote, salvadorcardona/mobile-factory")
    expect(asked()).toEqual([])
  })

  it("finds a repository renamed on GitHub under its new name", async () => {
    const { root, resolver, project, asked } = workspace(
      { "mobile-factory": FACTORY },
      { renamed: "SalvadorCardona/mobile-factory" },
    )
    const found = await resolver().resolve(project("Jeu", { Repository: "SalvadorCardona/factory-mobile" }))
    expect(found.path).toBe(join(root, "mobile-factory"))
    expect(found.note).toContain("which GitHub has renamed salvadorcardona/mobile-factory")
    expect(asked()).toEqual(["repo view --json nameWithOwner -q .nameWithOwner -- salvadorcardona/factory-mobile"])
  })

  it("says everything that was tried when no way leads anywhere", async () => {
    const { root, resolver, project } = workspace({ other: "git@github.com:SalvadorCardona/other.git" })
    const page = project("Jeu d'usine", {
      Path: join(root, "factory-mobile"),
      Repository: "SalvadorCardona/factory-mobile",
    })
    const said = await refusal(resolver().resolve(page))
    for (const part of [
      "“Jeu d'usine”",
      "factory-mobile, from the project's Path property, is not a git repository",
      "salvadorcardona/factory-mobile, from the project's Repository property, matches no origin remote",
      "GitHub gave no other name",
      "Set the path of \"Jeu d'usine\" in the project's Settings",
    ]) {
      expect(said).toContain(part)
    }
  })

  it("does not turn a project with a wrong path into a document", async () => {
    const { resolver, project, asked } = workspace()
    const said = await refusal(resolver().resolve(project("Site", { Path: "/nowhere/at/all" })))
    expect(said).toContain("/nowhere/at/all, from the project's Path property")
    expect(asked()).toEqual([])
  })

  it("does not take a folder for its name", async () => {
    const { resolver, project } = workspace({ "factory-mobile": "git@github.com:SomebodyElse/factory-mobile.git" })
    const page = project("Jeu", { Repository: "SalvadorCardona/factory-mobile" })
    expect(await refusal(resolver().resolve(page))).toContain("matches no origin remote")
  })

  it("answers for neither of two clones, and makes no third", async () => {
    const { resolver, project, asked } = workspace(TWO_CLONES, { online: true })
    const page = project("Trader", { Repository: "SalvadorCardona/trader-ia" })
    const said = await refusal(resolver().resolve(page, { fetch: true }))
    expect(said).toContain("is the remote of 2 repositories")
    expect(said).toContain("trader-ia-copy")
    expect(asked()).toEqual([])
  })

  it("makes no third clone either of a repository renamed", async () => {
    const { resolver, project, asked } = workspace(TWO_CLONES, { online: true, renamed: "SalvadorCardona/trader-ia" })
    const page = project("Trader", { Repository: "SalvadorCardona/old-trader" })
    const said = await refusal(resolver().resolve(page, { fetch: true }))
    expect(said).toContain("is the remote of 2 repositories")
    expect(asked().filter((one) => one.startsWith("repo clone"))).toEqual([])
  })

  it("hands nothing that is no owner/name to gh nor git", async () => {
    const { resolver, project, asked } = workspace({}, { online: true })
    for (const name of ["--upload-pack=evil/x", "owner/..", "owner/na me", "alone"]) {
      const page = project(name, { Repository: name })
      expect(await refusal(resolver().resolve(page, { fetch: true }))).toContain("matches no origin remote")
      await expect(resolver().bring(name)).rejects.toThrow("is not a GitHub repository name")
    }
    expect(asked()).toEqual([])
  })

  it("resolves a project put away, and refuses a deleted one", async () => {
    const { ledger, resolver, project } = workspace()
    const page = project("Rangé", { Shelved: true })
    ledger.replace(page, "Écris en français.")
    expect(isShelved(ledger.page(page))).toBe(true)
    expect(isShelved(ledger.page(project("Courant")))).toBe(false)
    const found = await resolver().resolve(page)
    expect(found).toMatchObject({ name: "Rangé", path: null, brief: "Écris en français." })
    expect(isCode(found)).toBe(false)
    ledger.trash(page)
    await expect(resolver().resolve(page, { fetch: true })).rejects.toThrow(Missing)
    expect(resolver().brief(page)).toBe("")
  })
})

describe("cloning", () => {
  const LINK = { Repository: "https://github.com/SalvadorCardona/trader-ia" }

  it("fetches a project made of its GitHub link alone, once", async () => {
    const { root, resolver, project, asked } = workspace({}, { online: true, renamed: "SalvadorCardona/trader-ia" })
    const [at, page, path] = [resolver(), project("Trader", LINK), join(root, "trader-ia")]
    const found = await at.resolve(page, { fetch: true })
    expect(found).toMatchObject({ path, note: "" })
    expect(found.cloned).toContain("cloned into")
    expect(asked()).toContain(`repo clone -- SalvadorCardona/trader-ia ${path}`)
    expect(await at.resolve(page, { fetch: true })).toMatchObject({ path, cloned: "" })
  })

  it("is made once for two tickets that start together", async () => {
    const { root, resolver, project, asked } = workspace({}, { online: true })
    const [at, page] = [resolver(), project("Trader", LINK)]
    const both = await Promise.all([at.resolve(page, { fetch: true }), at.resolve(page, { fetch: true })])
    expect(both.map(({ path }) => path)).toEqual([join(root, "trader-ia"), join(root, "trader-ia")])
    expect(asked().filter((one) => one.startsWith("repo clone"))).toHaveLength(1)
  })

  it("is not made by reading the board", async () => {
    const { root, resolver, project, asked } = workspace({}, { online: true })
    expect(await refusal(resolver().resolve(project("Trader", LINK)))).toContain("matches no origin remote")
    expect(asked().filter((one) => one.startsWith("repo clone"))).toEqual([])
    expect(existsSync(join(root, "trader-ia"))).toBe(false)
  })

  it("still reports the wrong path it stands in for", async () => {
    const { root, resolver, project } = workspace({}, { online: true })
    const page = project("Trader", { ...LINK, Path: join(root, "elsewhere") })
    const found = await resolver().resolve(page, { fetch: true })
    expect(found.note).toContain("is not a git repository")
    expect(found.note).not.toContain("matches no origin remote")
    expect(found.cloned).not.toBe("")
  })

  it("leaves nothing behind when it fails, and joins the ways that were tried", async () => {
    const { root, resolver, project } = workspace()
    const said = await refusal(resolver().resolve(project("Trader", LINK), { fetch: true }))
    expect(said).toContain("matches no origin remote")
    expect(said).toMatch(/could not be cloned.*no network here/)
    await expect(resolver().bring("SalvadorCardona/trader-ia")).rejects.toThrow("could not be cloned")
    expect(existsSync(join(root, "trader-ia"))).toBe(false)
  })

  it("is never made over a folder with another origin, or with none", async () => {
    const { root, resolver, project, asked } = workspace(
      { "trader-ia": "git@github.com:SomebodyElse/trader-ia.git" },
      { online: true },
    )
    mkdirSync(join(root, "notes"))
    writeFileSync(join(root, "notes", "mine.txt"), "x")
    const said = await refusal(resolver().resolve(project("Trader", LINK), { fetch: true }))
    expect(said).toContain("exists already, with the origin git@github.com:SomebodyElse/trader-ia.git")
    await expect(resolver().bring("SalvadorCardona/trader-ia")).rejects.toThrow("it is not cloned over")
    await expect(resolver().bring("SalvadorCardona/notes")).rejects.toThrow("with no git origin")
    expect(readFileSync(join(root, "notes", "mine.txt"), "utf8")).toBe("x")
    expect(asked().filter((one) => one.startsWith("repo clone"))).toEqual([])
  })
})

describe("bringing a repository", () => {
  it("says whether it made the clone, and finds the one made by hand since", async () => {
    const { root, clone, resolver } = workspace({ factory: FACTORY }, { online: true })
    const at = resolver()
    expect(await at.bring("SalvadorCardona/mobile-factory")).toEqual({ path: join(root, "factory"), made: false })
    expect(await at.bring("SalvadorCardona/trader-ia")).toEqual({ path: join(root, "trader-ia"), made: true })
    expect(await at.locate({ github: "SalvadorCardona/trader-ia" })).toBe(join(root, "trader-ia"))
    clone("late", "https://github.com/SalvadorCardona/late")
    expect(await at.bring("SalvadorCardona/late")).toEqual({ path: join(root, "late"), made: false })
  })

  it("guesses between two clones no more than the rest", async () => {
    const { resolver } = workspace(TWO_CLONES, { online: true })
    const brought = resolver().bring("SalvadorCardona/trader-ia")
    await expect(brought).rejects.toThrow(GitError)
    await expect(brought).rejects.toThrow("is the remote of 2 repositories")
  })
})
