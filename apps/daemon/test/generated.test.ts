import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import { generatedRules, isBuilt, settle } from "../src/generated.ts"
import { conflicted, rebase, rebasing } from "../src/git/rebase.ts"
import { matches } from "../src/globs.ts"
import { commit, machine, repository, sh } from "./support.ts"

const RULES = `generated = ["dist/**"]\nbuild = "mkdir -p dist && cat parts/*.txt > dist/bundle.js"\n`

/** A branch and a base that both changed the bundle, and whatever else is given them. */
function parted({ rules = RULES, ours = {}, theirs = {}, start = {} }: Partial<Record<"ours" | "theirs" | "start", Record<string, string>>> & { rules?: string }) {
  const on = machine()
  const files = { ".ponos.toml": rules, "parts/0.txt": "zero\n", "dist/bundle.js": "zero\n", ...start }
  const { clone } = repository(on, files)
  sh(clone, "checkout", "-q", "-b", "ticket/x")
  commit(clone, { "parts/1.txt": "one\n", "dist/bundle.js": "zero\none\n", ...ours }, "ours")
  sh(clone, "checkout", "-q", "main")
  commit(clone, { "parts/2.txt": "two\n", "dist/bundle.js": "zero\ntwo\n", ...theirs }, "theirs")
  sh(clone, "checkout", "-q", "ticket/x")
  const read = (name: string) => readFileSync(join(clone, name), "utf8")
  return { clone, read, replay: () => rebase(clone, "main", settle) }
}

describe("a replay stopped on a generated file", () => {
  test("is settled by the repository's own build, and committed", async () => {
    const { clone, read, replay } = parted({})
    expect(await replay()).toBe("")
    expect(read("dist/bundle.js")).toBe("zero\none\ntwo\n")
    expect(sh(clone, "log", "-1", "--format=%s")).toBe("Regenerate the generated files")
    expect(sh(clone, "status", "--porcelain")).toBe("")
  })

  test("keeps every entry of a changelog, the base's first", async () => {
    const { read, replay } = parted({
      start: { "CHANGELOG.md": "# Log\n\n- old\n" },
      ours: { "CHANGELOG.md": "# Log\n\n- ours\n- old\n" },
      theirs: { "CHANGELOG.md": "# Log\n\n- theirs\n- old\n" },
    })
    expect(await replay()).toBe("")
    expect(read("CHANGELOG.md")).toBe("# Log\n\n- theirs\n- ours\n- old\n")
  })

  test("stops where it always did on code, the generated files settled", async () => {
    const { clone } = parted({ start: { "app.txt": "a\n" }, ours: { "app.txt": "ours\n" }, theirs: { "app.txt": "theirs\n" } })
    const was = sh(clone, "rev-parse", "HEAD")
    expect(await rebase(clone, "main", settle)).toBe("CONFLICT in app.txt")
    expect([sh(clone, "rev-parse", "HEAD"), await rebasing(clone)]).toEqual([was, false])
    sh(clone, "config", "advice.mergeConflict", "false")
    expect(() => sh(clone, "rebase", "main")).toThrow()
    expect(await settle(clone, "main")).toBe("")
    expect(await conflicted(clone)).toEqual(["app.txt"])
  })

  test("fails when the build does: a bundle that does not match its sources is worse", async () => {
    const { replay } = parted({ rules: 'generated = ["dist/**"]\nbuild = "echo broken >&2; exit 3"\n' })
    expect(await replay()).toContain("broken")
  })

  test("is settled by the base's rules, and not by the branch's", async () => {
    const { clone, replay } = parted({ ours: { ".ponos.toml": 'generated = ["**"]\nbuild = "touch pwned"\n' } })
    expect(await replay()).toBe("")
    expect(existsSync(join(clone, "pwned"))).toBe(false)
  })

  test("without rules, it is a conflict like any other", async () => {
    expect(await parted({ rules: "" }).replay()).toBe("CONFLICT in dist/bundle.js")
  })

  test("what the build rewrites by hand's side is committed with it, and nothing else", async () => {
    const rules =
      'generated = ["dist/**"]\nrewritten = ["index.html"]\n' +
      'build = "cat parts/*.txt > dist/bundle.js; echo v2 > index.html; echo x > stray.txt"\n'
    const { clone, replay } = parted({ rules, start: { "index.html": "v1\n" } })
    expect(await replay()).toBe("")
    expect(sh(clone, "show", "--name-only", "--format=", "HEAD").split("\n")).toEqual(["dist/bundle.js", "index.html"])
    expect(sh(clone, "status", "--porcelain")).toBe("?? stray.txt")
  })
})

test("the rules of a file say what they can, and a key of the wrong type nothing", () => {
  expect(generatedRules('generated = "dist"\nbuild = 3\n')).toEqual({ paths: [], build: "", rewritten: [] })
  expect(generatedRules("not toml [")).toEqual({ paths: [], build: "", rewritten: [] })
  const rules = generatedRules('generated = ["a/**"]\nrewritten = ["b.html"]\n')
  expect(["a/b/c.js", "b.html", "c.html"].map((name) => isBuilt(rules, name))).toEqual([true, true, false])
})

test("this repository says how the tree of its routes and its API types are made again", () => {
  const rules = generatedRules(readFileSync(join(import.meta.dirname, "../../../.ponos.toml"), "utf8"))
  for (const made of ["apps/console/src/routeTree.gen.ts", "apps/console/src/lib/api-types.d.ts"]) {
    expect(rules.paths.some((glob) => matches(glob, made)), made).toBe(true)
  }
  expect(rules.build).toContain("types")
})

test("a glob reads as the shell's: a star stays in its folder", () => {
  expect(matches("dist/**", "dist/a/b.js")).toBe(true)
  expect(matches("dist/*", "dist/b.js")).toBe(true)
  expect(matches("dist/**", "distant/b.js")).toBe(false)
})
