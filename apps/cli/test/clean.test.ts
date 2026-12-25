/** `ponos clean` on real worktrees of a throwaway repository, compared with the installed one. */

import { execFileSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, readdirSync, utimesSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect, test } from "vitest"

import { type Home, home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

/** What failures leave, each its own way, beside the worktree of the ticket in progress. */
function leftovers(at: Home, going: string) {
  const root = dirname(dirname(at.state))
  const [remote, clone] = [join(root, "remote.git"), join(root, "workspace", "app")]
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, env: at.environment, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  git(root, "init", "-q", "--bare", "-b", "main", remote)
  git(root, "clone", "-q", remote, clone)
  git(clone, "checkout", "-q", "-B", "main")
  writeFileSync(join(clone, "README.md"), "one\n")
  git(clone, "add", "-A")
  git(clone, "commit", "-q", "-m", "first")
  git(clone, "push", "-q", "-u", "origin", "main")
  const worktree = (name: string, branch: string) => {
    const path = join(at.state, "worktrees", `app-${name}`)
    git(clone, "worktree", "add", "-q", "-b", branch, path, "main")
    return path
  }
  worktree("aaaa1111", "ticket/nothing")
  const committed = worktree("bbbb2222", "ticket/committed")
  writeFileSync(join(committed, "work.md"), "work\n")
  git(committed, "add", "-A")
  git(committed, "commit", "-q", "-m", "work")
  appendFileSync(join(worktree("cccc3333", "ticket/dirty"), "README.md"), "not committed\n")
  worktree(going, "ticket/going")
  // A worktree git forgot: its folder is there, its registration is not.
  const orphan = join(at.state, "worktrees", "app-dddd4444")
  mkdirSync(orphan)
  writeFileSync(join(orphan, ".git"), `gitdir: ${clone}/.git/worktrees/app-dddd4444\n`)
  writeFileSync(join(orphan, "left.md"), "left\n")
  mkdirSync(join(at.state, "worktrees", "app-eeee5555", "node_modules"), { recursive: true })
  mkdirSync(join(at.state, "scratch", "app-ffff6666"), { recursive: true })
  writeFileSync(join(at.state, "scratch", "app-ffff6666", "ANSWER.md"), "an answer\n")
  mkdirSync(join(at.state, "logs"), { recursive: true })
  const old = join(at.state, "logs", "20260101-000000-aaaa1111.jsonl")
  writeFileSync(old, "{}\n")
  utimesSync(old, new Date("2026-01-01"), new Date("2026-01-01"))
  const inside = (folder: string) => (existsSync(join(at.state, folder)) ? readdirSync(join(at.state, folder)).toSorted() : [])
  return () => ({
    branches: git(clone, "branch", "--format=%(refname:short)").trim().split("\n"),
    worktrees: inside("worktrees"),
    scratch: inside("scratch"),
    logs: inside("logs").filter((name) => name.endsWith(".jsonl")),
  })
}

test("what failures left is listed, then removed, and nothing somebody could still want", { timeout: 120_000 }, async () => {
  const at = home(CONFIGURATION)
  const { held = "" } = seed(at, "cards")
  const lines = Lines.on(at)
  const { built, python } = lines.homes
  const [ours, theirs] = [built, python].map((one) => leftovers(one, held.slice(-8)))
  for (const line of [["clean"], ["clean", "--force", "--days", "3"], ["clean"], ["clean", "--force"]]) {
    await lines.same(line)
    expect([line, ours?.()]).toEqual([line, theirs?.()])
  }
  const left = ours?.()
  expect(left?.branches).toContain("ticket/committed")
  expect(left?.branches).not.toContain("ticket/nothing")
  expect(left?.logs).toEqual([])
  // The twin copied the path of a project's icon with its board, and `clean` writes on no page.
  lines.expectSameTables("board_pages")
})
