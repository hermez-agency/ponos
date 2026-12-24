import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { describe, expect, onTestFinished, test, vi } from "vitest"

import { clone } from "../src/git/clone.ts"
import { changedInOrphan, discard, isOrphan, orphanChanges, residues } from "../src/git/leavings.ts"
import { pushAside, pushBranch, pushedOver, pushLeased, pushPictures } from "../src/git/push.ts"
import { replayPushed } from "../src/git/replay.ts"
import {
  branchDiff,
  defaultBranch,
  git,
  GitError,
  head,
  heldWork,
  identity,
  isDirty,
  isRepositoryName,
  localCommits,
  ownerOf,
  ticketBranch,
  unpushed,
  writing,
} from "../src/git/repository.ts"
import {
  addBaseWorktree,
  addWorktree,
  deleteBranch,
  exclusions,
  fetch,
  removeWorktree,
  repositoryOf,
  rescue,
  save,
} from "../src/git/worktrees.ts"
import { commit, executable, fake, folder, github, land, type Machine, machine, repository, sh, write } from "./support.ts"

const BRANCH = "ticket/le-header-9d2cb790"

function site(files?: Record<string, string>) {
  const on = machine()
  const { clone: repo, remote } = repository(on, files)
  const path = join(on.state, "worktrees", "site-9d2cb790")
  const make = (exclude: string[] = []) => addWorktree(repo, path, { branch: BRANCH, base: "main", exclude })
  return { on, repo, remote, path, make }
}

/** A file its user cannot delete, as a container run as root leaves them. */
function locked(path: string): string {
  write(path, { "vendor/lib/a.php": "x" })
  const shut = join(path, "vendor", "lib")
  chmodSync(shut, 0o500)
  onTestFinished(() => {
    for (const root of [path, ...moved(path)]) if (existsSync(join(root, "vendor", "lib"))) chmodSync(join(root, "vendor", "lib"), 0o700)
  })
  return shut
}

function moved(path: string): string[] {
  const aside = join(process.env["XDG_STATE_HOME"] ?? "", "ponos", "leftovers")
  return existsSync(aside) ? readdirSync(aside).filter((name) => name.startsWith(path.split("/").at(-1) ?? "")).map((name) => join(aside, name)) : []
}

/** Its registration gone from the repository, as a `worktree remove` that stopped halfway leaves it. */
function orphaned(repo: string): void {
  rmSync(join(repo, ".git", "worktrees"), { recursive: true })
}

describe("a ticket's worktree", () => {
  test("of a ticket that never ran is a fresh branch off the newest base", async () => {
    const { on, repo, path, make } = site()
    const newest = land(on, { "theirs.txt": "x\n" })
    await fetch(repo)
    expect(await make()).toMatchObject({ reused: false, cleared: "", backup: "" })
    expect(sh(path, "rev-parse", "HEAD")).toBe(newest)
    expect(sh(path, "branch", "--show-current")).toBe(BRANCH)
    expect(sh(repo, "branch", "--show-current")).toBe("main")
  })

  test("whose branch an earlier attempt left is picked up and replayed", async () => {
    const { on, repo, path, make } = site()
    await make()
    commit(path, { "ours.txt": "x\n" })
    await removeWorktree(repo, path)
    land(on, { "theirs.txt": "x\n" })
    await fetch(repo)
    expect(await make()).toMatchObject({ reused: true, why: "left", carried: 1, failure: "", start: "origin/main" })
    expect([existsSync(join(path, "ours.txt")), existsSync(join(path, "theirs.txt"))]).toEqual([true, true])
  })

  test("whose branch is only on origin comes back with its commits", async () => {
    const { on, repo, path, make } = site()
    sh(repo, "push", "-q", "origin", `main:refs/heads/${BRANCH}`)
    land(on, { "ours.txt": "x\n" }, BRANCH)
    await fetch(repo)
    expect(await make()).toMatchObject({ reused: true, why: "pushed", carried: 1 })
    expect(existsSync(join(path, "ours.txt"))).toBe(true)
  })

  test("kept for a post-mortem is worked in again, with what was never committed", async () => {
    const { path, make } = site()
    await make()
    write(path, { "README.md": "half done\n" })
    expect(await make()).toMatchObject({ reused: true, why: "held" })
    expect(readFileSync(join(path, "README.md"), "utf8")).toBe("half done\n")
  })

  test("is refused while another worktree holds its branch, which is left alone", async () => {
    const { on, repo, make } = site()
    const elsewhere = join(on.root, "elsewhere")
    sh(repo, "worktree", "add", "-q", "-b", BRANCH, elsewhere)
    await expect(make()).rejects.toThrow(/elsewhere[\s\S]*worktree remove/)
    expect(sh(elsewhere, "branch", "--show-current")).toBe(BRANCH)
  })

  test("whose replay conflicts is given back as it was, and says so", async () => {
    const { on, repo, path, make } = site()
    await make()
    const was = commit(path, { "README.md": "ours\n" })
    await removeWorktree(repo, path)
    land(on, { "README.md": "theirs\n" })
    await fetch(repo)
    const made = await make()
    expect(made.failure).toBe("CONFLICT in README.md")
    expect([await head(path), await isDirty(path)]).toEqual([was, false])
  })

  test("is made without the excluded folders, which the main checkout keeps", async () => {
    expect(exclusions(" docs/media/, ,assets ")).toEqual(["docs/media", "assets"])
    const { repo, path, make } = site({ "docs/media/promo.mp4": "big", "src/a.py": "x" })
    await make(["docs/media"])
    expect([existsSync(join(path, "src/a.py")), existsSync(join(path, "docs/media"))]).toEqual([true, false])
    expect([await isDirty(path), await isDirty(repo)]).toEqual([false, false])
    expect(existsSync(join(repo, "docs/media/promo.mp4"))).toBe(true)
  })

  test("is not made where a directory still holds work, committed or not", async () => {
    const { repo, path, make } = site()
    sh(repo, "worktree", "add", "-q", "-b", "other", path)
    write(path, { "README.md": "not committed\n" })
    await expect(make()).rejects.toThrow(/still holds work[\s\S]*clean --force/)
    commit(path, {}, "a commit of its own")
    await expect(make()).rejects.toThrow(/still holds work/)
    expect(readFileSync(join(path, "README.md"), "utf8")).toBe("not committed\n")
  })

  test("is not made over a directory git cannot answer about", async () => {
    const { path, make } = site()
    write(path, { ".git/HEAD": "nonsense", "work.txt": "x" })
    await expect(make()).rejects.toThrow(GitError)
    await expect(heldWork(path, "main")).rejects.toThrow("cannot be checked")
    expect(existsSync(join(path, "work.txt"))).toBe(true)
  })
})

const stopped = async () => {
  const made = site()
  const { on, repo, path, make } = made
  await make()
  commit(path, { "README.md": "ours\n" })
  land(on, { "README.md": "theirs\n" })
  await fetch(repo)
  expect((await git(["rebase", "origin/main"], path)).ok).toBe(false)
  write(path, { "README.md": "half resolved\n" })
  return made
}

describe("a worktree left in the middle of something", () => {
  test("is saved to a branch of its own before it is given up", async () => {
    const { repo, path, make } = await stopped()
    expect(await save(path, "wip")).toBe(false)
    const made = await make()
    expect(made.backup).toMatch(/^ponos\/backup\/9d2cb790-\d{8}-\d{6}$/)
    expect(sh(repo, "show", `${made.backup}:README.md`)).toBe("half resolved")
    expect(made).toMatchObject({ reused: true, carried: 1 })
  })

  test("is kept, and stops the ticket, when it cannot be saved", async () => {
    const { repo, path } = await stopped()
    writeFileSync(join(repo, ".git", "refs", "heads", "ponos"), "in the way of the backup\n")
    await expect(rescue(repo, path, BRANCH)).rejects.toThrow("could not be saved")
    expect(existsSync(path)).toBe(true)
  })

  test("one on its branch is not touched, and what it holds is saved there", async () => {
    const { repo, path, make } = site()
    await make()
    write(path, { "new.txt": "x\n" })
    executable(join(repo, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n")
    expect(await rescue(repo, path, BRANCH)).toBe("")
    expect(await save(path, "wip")).toBe(true)
    expect([await isDirty(path), await unpushed(path)]).toEqual([false, 1])
    expect(await save(path, "wip")).toBe(false)
  })
})

describe("what is left of a worktree", () => {
  test("a clone, or a worktree git knows, is neither residue nor orphan, and stays", async () => {
    const { on, repo, path, make } = site()
    await make()
    const root = dirname(path)
    mkdirSync(join(root, "left-22222222", "vendor"), { recursive: true })
    expect(residues(root)).toEqual([join(root, "left-22222222")])
    for (const kept of [repo, path]) {
      expect(isOrphan(kept)).toBe(false)
      expect(await discard(kept)).toBe("")
      expect(existsSync(join(kept, ".git"))).toBe(true)
    }
    renameSync(path, join(on.root, "elsewhere"))
    expect(isOrphan(join(on.root, "elsewhere"))).toBe(true)
  })

  test("a residue goes, or is moved aside when its files cannot be deleted", async () => {
    const { on } = site()
    const gone = join(on.root, "gone-1")
    write(gone, { "cache/a": "x" })
    expect(await discard(gone)).toBe("")
    expect(existsSync(gone)).toBe(false)
    const stuck = join(on.root, "leadz-9d2cb790")
    locked(stuck)
    const aside = await discard(stuck)
    expect(dirname(aside)).toBe(join(on.state, "leftovers"))
    expect([existsSync(stuck), existsSync(aside)]).toEqual([false, true])
  })

  test("a container empties it when docker is there, told nothing a shell would read", async () => {
    const { on } = site()
    const docker = fake(on, "docker", [{ when: "run --rm" }])
    const stuck = join(on.root, "leadz-9d2cb790")
    locked(stuck)
    await discard(stuck)
    const [asked] = docker.calls()
    expect(asked?.args).toEqual(["run", "--rm", "-v", `${stuck}:/w`, "alpine", "find", "/w", "-mindepth", "1", "-delete"])
  })

  test("a worktree that cannot be emptied leaves no orphan in its place", async () => {
    const { on, repo, path, make } = site()
    await make()
    locked(path)
    const aside = await removeWorktree(repo, path)
    expect(dirname(aside)).toBe(join(on.state, "leftovers"))
    expect([existsSync(path), isOrphan(aside), existsSync(join(aside, ".git"))]).toEqual([false, false, false])
  })

  test("an orphan with nothing uncommitted is cleared, and the ticket gets its worktree", async () => {
    const { repo, path, make } = site()
    await make()
    orphaned(repo)
    expect(isOrphan(path)).toBe(true)
    expect((await make()).cleared).toContain("removed")
    expect(isOrphan(path)).toBe(false)
    expect(await repositoryOf(path)).toBe(repo)
  })

  test("an orphan holding changes stops the ticket, says where, and stays", async () => {
    const { repo, path, make } = site()
    await make()
    write(path, { "README.md": "not committed\n" })
    orphaned(repo)
    await expect(make()).rejects.toThrow(/README\.md[\s\S]*mv /)
    expect(readFileSync(join(path, "README.md"), "utf8")).toBe("not committed\n")
    expect(await orphanChanges(path, "ticket/", "main")).toEqual(["README.md"])
  })

  test("an orphan that cannot be compared counts as holding something", async () => {
    const { repo, path, make } = site()
    await make()
    orphaned(repo)
    expect(await changedInOrphan(repo, path, "nowhere", "ticket/none")).toHaveLength(1)
    renameSync(repo, `${repo}-gone`)
    expect(await orphanChanges(path, "ticket/")).toEqual(["(the repository it was a worktree of is gone)"])
  })

  test("the repository of a worktree is only named when it lists that very directory", async () => {
    const { on, repo, path, make } = site()
    await make()
    expect(await repositoryOf(path)).toBe(repo)
    expect(await repositoryOf(repo)).toBe("")
    const inside = join(repo, "nested")
    mkdirSync(inside)
    expect(await repositoryOf(inside)).toBe("")
    write(join(on.root, "copy"), { ".git": readFileSync(join(path, ".git"), "utf8") })
    expect(await repositoryOf(join(on.root, "copy"))).toBe("")
  })
})

describe("one repository, several tickets", () => {
  test("its git directory is written by one of them at a time, and inside its own turn again", async () => {
    let [busy, most] = [0, 0]
    const work = () =>
      writing("/repo", async () => {
        busy += 1
        most = Math.max(most, busy)
        await writing("/repo", () => Promise.resolve())
        await new Promise((done) => setTimeout(done, 2))
        busy -= 1
      })
    const failing = writing("/repo", () => Promise.reject(new Error("no")))
    await Promise.all([work(), expect(failing).rejects.toThrow("no"), work(), work()])
    expect(most).toBe(1)
  })

  test("four worktrees made at once all come out", async () => {
    const { on, repo } = site()
    const indexes = [0, 1, 2, 3]
    for (const index of indexes) sh(repo, "push", "-q", "origin", `main:refs/heads/ticket/t-${index}`)
    const made = await Promise.all(
      indexes.map(async (index) => {
        const path = join(on.state, "worktrees", `site-${index}`)
        await fetch(repo)
        await addWorktree(repo, path, { branch: `ticket/t-${index}`, base: "main" })
        return sh(path, "branch", "--show-current")
      }),
    )
    expect(made).toEqual(indexes.map((index) => `ticket/t-${index}`))
  })
})

const ready = async () => {
  const made = site()
  await made.make()
  commit(made.path, { "ours.txt": "1\n" })
  expect((await pushBranch(github(), made.path, BRANCH)).ok).toBe(true)
  return { ...made, tip: () => sh(made.remote, "rev-parse", BRANCH) }
}

describe("what leaves for origin", () => {
  test("a branch is only forced when it was replayed", async () => {
    const { path, tip } = await ready()
    const was = tip()
    sh(path, "commit", "-q", "--amend", "-m", "rewritten")
    expect((await pushBranch(github(), path, BRANCH)).ok).toBe(false)
    expect(tip()).toBe(was)
    expect((await pushBranch(github(), path, BRANCH, { replayed: true })).ok).toBe(true)
    expect(tip()).toBe(await head(path))
  })

  test("even replayed, never over a commit somebody else pushed", async () => {
    const { on, path, tip } = await ready()
    const theirs = land(on, { "theirs.txt": "x\n" }, BRANCH)
    sh(path, "commit", "-q", "--amend", "-m", "rewritten")
    expect((await pushBranch(github(), path, BRANCH, { replayed: true })).ok).toBe(false)
    const refusal = await pushLeased(github(), path, BRANCH, sh(path, "rev-parse", `origin/${BRANCH}`))
    expect(pushedOver(refusal)).toBe(true)
    expect(tip()).toBe(theirs)
  })

  test("a branch replayed on its base is pushed on its lease, and a conflict leaves it as it was", async () => {
    const { on, repo, path, tip } = await ready()
    land(on, { "theirs.txt": "x\n" })
    const workdir = join(on.state, "scratch", "rebase")
    const replay = { branch: BRANCH, onto: "main", workdir }
    expect(await replayPushed(github(), repo, replay)).toBe("")
    expect(sh(repo, "ls-tree", "--name-only", tip())).toContain("theirs.txt")
    land(on, { "ours.txt": "theirs\n" })
    const was = tip()
    expect(await replayPushed(github(), repo, replay)).toBe("CONFLICT in ours.txt")
    expect([tip(), existsSync(workdir), await head(path)]).toEqual([was, false, sh(path, "rev-parse", BRANCH)])
  })

  test("a replay of what is not on origin says so", async () => {
    const { on, repo } = site()
    const failure = await replayPushed(github(), repo, { branch: "ticket/none", onto: "main", workdir: join(on.root, "w") })
    expect(failure).toContain("origin/ticket/none is not here")
  })

  test("pictures go alone, under a reference no CI watches", async () => {
    const { remote, path } = await ready()
    write(path, { "shot.png": "png" })
    const branch = await head(path)
    const made = await pushPictures(github(), path, "9d2cb790", [join(path, "shot.png")])
    expect(sh(remote, "rev-parse", "refs/ponos/9d2cb790")).toBe(made)
    expect(sh(remote, "ls-tree", "--name-only", made)).toBe("shot.png")
    expect([await head(path), sh(path, "status", "--porcelain")]).toEqual([branch, "?? shot.png"])
    expect(await pushAside(github(), path, "ticket/aside")).toBe("")
  })
})

describe("what a repository says", () => {
  test("a ticket's branch is found by its short id, whatever its title, local first", async () => {
    const { repo } = site()
    expect(await ticketBranch(repo, "ticket/", "9d2cb790")).toBe("")
    const at = (name: string) => sh(repo, "update-ref", name, "HEAD")
    at("refs/remotes/origin/ticket/pushed-9d2cb790")
    at("refs/heads/ponos/backup/9d2cb790-20261024-101010")
    at("refs/heads/ticket/another-11111111")
    expect(await ticketBranch(repo, "ticket/", "9d2cb790")).toBe("ticket/pushed-9d2cb790")
    at("refs/heads/ticket/older-title-9d2cb790")
    expect(await ticketBranch(repo, "ticket/", "9d2cb790")).toBe("ticket/older-title-9d2cb790")
  })

  test("commits nobody pushed are told by branch, the runner's own left out", async () => {
    const { repo } = site()
    commit(repo, { "journal.md": "x\n" })
    sh(repo, "branch", "ticket/beside")
    expect(await localCommits(repo, new Date(Date.now() - 60_000), "ticket/")).toEqual(new Map([["main", ["journal.md"]]]))
  })

  test("what landed on the base is not read as the branch taking it away", async () => {
    const { on, repo, path, make } = site()
    await make()
    commit(path, { "ours.txt": "x\n" })
    land(on, { "theirs.txt": "x\n" })
    await fetch(repo)
    const diff = await branchDiff(path, "main")
    expect(diff).toContain("ours.txt")
    expect(diff).not.toContain("theirs.txt")
  })

  test("its base is looked at in a checkout of its own", async () => {
    const { on, repo } = site()
    const landed = land(on, { "theirs.txt": "x\n" })
    await fetch(repo)
    const at = join(on.state, "scratch", "base")
    expect(await addBaseWorktree(repo, at, "main")).toBe("")
    expect(await head(at)).toBe(landed)
    expect(await defaultBranch(repo)).toBe("main")
    await removeWorktree(repo, at)
    sh(repo, "branch", "spent")
    expect(await deleteBranch(repo, "spent")).toBe(true)
  })

  test("a machine without an identity is lent one, and no other", async () => {
    const { on, repo } = site()
    expect(await identity(repo)).toEqual({})
    writeFileSync(join(on.root, "gitconfig"), "")
    expect(await identity(repo)).toMatchObject({ GIT_COMMITTER_EMAIL: "ponos@localhost" })
  })

  test("the owner is read off whatever names a repository", () => {
    for (const reference of [
      "https://github.com/Northwind/site/pull/12",
      "git@github.com:northwind/site.git",
      "northwind/site",
    ])
      expect(ownerOf(reference)).toBe("northwind")
    expect(ownerOf("site")).toBe("")
  })

  test("a name that is not owner/name is never cloned", async () => {
    const on: Machine = machine()
    const gh = fake(on, "gh", [{ when: "", code: 1, err: "not found" }])
    for (const name of ["--upload-pack=x", "../x", "a/b/c", "a b/c", ""]) {
      expect(isRepositoryName(name)).toBe(false)
      await expect(clone(github(), name, join(folder(), "x"))).rejects.toThrow("not cloned")
    }
    expect(gh.calls()).toEqual([])
    await expect(clone(github(), "x/y", join(on.root, "deep", "y"))).rejects.toThrow("could not be cloned")
    expect(gh.calls()[0]?.args.slice(0, 4)).toEqual(["repo", "clone", "--", "x/y"])
    vi.unstubAllEnvs()
  })
})
