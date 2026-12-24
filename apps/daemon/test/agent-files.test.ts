import { existsSync, readFileSync, rmSync, symlinkSync, unlinkSync } from "node:fs"
import { join } from "node:path"

import { expect, it } from "vitest"

import { BEGIN, committedAgentFiles, exclude, excludeFile, isAgentFile, prepareAgentFiles } from "../src/agent-files.ts"
import { instructions } from "../src/review.ts"
import { commit, folder, machine, repository, sh, write } from "./support.ts"

const RULES = { "AGENTS.md": "The rules.\n" }

/** A repository with those files on main, and the worktree of a ticket. */
function project(files: Record<string, string>) {
  const on = machine()
  const { clone } = repository(on, { "README.md": "project\n", ...files })
  const worktree = join(on.root, "ticket")
  sh(clone, "worktree", "add", "-q", "-b", "ticket/x", worktree, "main")
  const text = (name: string) => readFileSync(join(worktree, name), "utf8")
  const staged = () => {
    sh(worktree, "add", "-A")
    return sh(worktree, "diff", "--cached", "--name-only").split("\n").filter(Boolean)
  }
  return { clone, worktree, text, staged }
}

it("never stages what Claude Code leaves in a worktree", async () => {
  const { clone, worktree, staged } = project(RULES)
  await prepareAgentFiles(worktree)
  write(worktree, {
    ".claude/skills/lint/SKILL.md": "x",
    ".claude/settings.local.json": "{}",
    "skills-lock.json": "{}",
    "CLAUDE.local.md": "x",
    "code.py": "x = 1\n",
  })
  expect(staged()).toEqual(["code.py"])
  expect(existsSync(join(worktree, ".gitignore"))).toBe(false)
  expect(sh(clone, "status", "--porcelain")).toBe("")
})

it("writes the exclusions once, beside what was there", async () => {
  const { worktree } = project({})
  const path = await excludeFile(worktree)
  write(join(path, ".."), { exclude: "*.log\n" })
  expect(await exclude(worktree)).toBe(true)
  const once = readFileSync(path, "utf8")
  expect(await exclude(worktree)).toBe(false)
  expect(readFileSync(path, "utf8")).toBe(once)
  expect(once.startsWith("*.log\n")).toBe(true)
  expect(once.split(BEGIN)).toHaveLength(2)
  expect(once).toContain("/.claude/\n/skills-lock.json\n")
})

it("gives a repository with only AGENTS.md a CLAUDE.md that imports it, until it goes", async () => {
  const { worktree, text, staged } = project(RULES)
  expect(await prepareAgentFiles(worktree)).toBe(true)
  expect(text("CLAUDE.md")).toBe("@AGENTS.md\n")
  expect(staged()).toEqual([])
  unlinkSync(join(worktree, "AGENTS.md"))
  expect(await prepareAgentFiles(worktree)).toBe(false)
  expect(existsSync(join(worktree, "CLAUDE.md"))).toBe(false)
})

it("does not write through a link a session left to AGENTS.md", async () => {
  const { worktree, text } = project(RULES)
  symlinkSync("AGENTS.md", join(worktree, "CLAUDE.md"))
  expect(await prepareAgentFiles(worktree)).toBe(true)
  expect(text("AGENTS.md")).toBe("The rules.\n")
  expect(text("CLAUDE.md")).toBe("@AGENTS.md\n")
})

it("never touches a CLAUDE.md the repository tracks", async () => {
  const { worktree, text } = project({ ...RULES, "CLAUDE.md": "The old ones.\n" })
  expect(await prepareAgentFiles(worktree)).toBe(false)
  expect(text("CLAUDE.md")).toBe("The old ones.\n")
  expect(instructions(worktree)).toBe("The rules.\n")
})

it("leaves a CLAUDE.md alone where git cannot say whether it is tracked", async () => {
  machine()
  const nowhere = folder()
  write(nowhere, { ...RULES, "CLAUDE.md": "Mine.\n" })
  expect(await prepareAgentFiles(nowhere)).toBe(false)
  expect(readFileSync(join(nowhere, "CLAUDE.md"), "utf8")).toBe("Mine.\n")
})

it("gives no CLAUDE.md to a repository without AGENTS.md, and keeps one a session wrote", async () => {
  const { worktree, text } = project({})
  expect(await prepareAgentFiles(worktree)).toBe(false)
  expect(existsSync(join(worktree, "CLAUDE.md"))).toBe(false)
  write(worktree, { "CLAUDE.md": "Notes.\n" })
  await prepareAgentFiles(worktree)
  expect(text("CLAUDE.md")).toBe("Notes.\n")
})

it("catches a branch that forces agent files into a commit, taken back since or not", async () => {
  const { worktree } = project({ "CLAUDE.md": "The rules.\n" })
  await prepareAgentFiles(worktree)
  commit(worktree, { "code.py": "x = 1\n" })
  // Changing or removing the one the repository already had is its own business.
  commit(worktree, { "CLAUDE.md": "The rules, again.\n" })
  sh(worktree, "mv", "CLAUDE.md", "AGENTS.md")
  sh(worktree, "commit", "-q", "-m", "renamed")
  expect(await committedAgentFiles(worktree, "main")).toEqual([])
  write(worktree, { ".claude/settings.local.json": "{}", "skills-lock.json": "{}" })
  sh(worktree, "add", "-f", ".claude/settings.local.json", "skills-lock.json")
  sh(worktree, "commit", "-q", "-m", "forced")
  sh(worktree, "rm", "-q", "--cached", "skills-lock.json")
  rmSync(join(worktree, "skills-lock.json"))
  sh(worktree, "commit", "-q", "-m", "taken back")
  expect(await committedAgentFiles(worktree, "main")).toEqual([".claude/settings.local.json", "skills-lock.json"])
})

it("tells an agent's files from the project's", () => {
  for (const path of [".claude", ".claude/settings.json", '".claude/\\303\\251.md"', "skills-lock.json", "CLAUDE.md"]) {
    expect(isAgentFile(path), path).toBe(true)
  }
  for (const path of ["AGENTS.md", "docs/CLAUDE.md", ".claudeignore", "src/.claude/x", "README.md"]) {
    expect(isAgentFile(path), path).toBe(false)
  }
})
