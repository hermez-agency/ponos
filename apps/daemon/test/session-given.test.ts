/** What a session is given besides its prompt: its skills, the desktop, a folder to talk in. */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { COMPUTER } from "@ponos/core/agent"
import { Skills } from "@ponos/db"
import { expect, test } from "vitest"

import { journalPath } from "../src/computer.ts"
import { desktopActions, givesDesktop, heldDesktop, writeDesktopServer } from "../src/desktop.ts"
import { installSkills, skillsInRepository } from "../src/skills.ts"
import { cleanTalks, talkFolder } from "../src/talks.ts"
import { board, executable, machine, sh, write } from "./support.ts"

test("a skill is placed for its scope, invisible to git, and the repository's own wins", () => {
  const on = machine()
  const skills = new Skills(board(on))
  skills.create({ name: "pour-tous", description: "Pour tous.", body: "tous\n" })
  const forX = skills.create({
    name: "pour-x",
    description: "Pour X.",
    body: "x\n",
    scope: ["proj-x"],
    files: new Map([["a/b.txt", Buffer.from("b")]]),
  })
  skills.create({ name: "eteinte", description: "Éteinte.", body: "off\n", enabled: false })
  skills.create({ name: "du-depot", description: "Celle de Ponos.", body: "ponos\n" })
  const [mine, theirs] = ["x", "y"].map((name) => {
    sh(on.root, "init", "-q", name)
    return join(on.root, name)
  }) as [string, string]
  const own = ".claude/skills/du-depot/SKILL.md"
  write(mine, { [own]: "---\nname: du-depot\ndescription: Dépôt\n---\ndépôt\n" })

  expect(installSkills(skills, mine, "proj-x")).toEqual({ placed: ["pour-tous", "pour-x"], keptFromRepository: ["du-depot"] })
  expect(readFileSync(join(mine, own), "utf8")).toContain("dépôt")
  expect(readFileSync(join(mine, ".claude/skills/pour-x/a/b.txt"), "utf8")).toBe("b")
  expect(installSkills(skills, theirs, "proj-y").placed).toEqual(["du-depot", "pour-tous"])
  expect(readdirSync(join(theirs, ".claude/skills"))).toEqual(["du-depot", "pour-tous"])

  sh(mine, "add", "-A")
  expect(sh(mine, "diff", "--cached", "--name-only")).toBe(own)

  // A worktree taken up again: ours are redone, the one switched off goes.
  skills.update(forX.id, { enabled: false })
  expect(installSkills(skills, mine, "proj-x").placed).toEqual(["pour-tous"])
  expect(readdirSync(join(mine, ".claude/skills"))).toEqual(["du-depot", "pour-tous"])
  expect(skillsInRepository(mine)[0]).toEqual({ name: "du-depot", title: "du-depot", description: "Dépôt" })
  expect(skillsInRepository(join(on.root, "nowhere"))).toEqual([])
})

test("the desktop is given when it is on, installed, and names an application", () => {
  const { bin } = machine()
  const computer = { ...COMPUTER, enabled: true, tickets: true, background: ["Files"], foreground: [] }
  expect(givesDesktop(computer, { ticket: true })).toBe(false)
  executable(join(bin, "cua-driver"), "#!/bin/sh\n")
  expect(givesDesktop(computer, { ticket: true })).toBe(true)
  expect(givesDesktop({ ...computer, tickets: false }, { ticket: true })).toBe(false)
  expect(givesDesktop({ ...computer, tickets: false }, { ticket: false })).toBe(true)
  expect(givesDesktop({ ...computer, background: [] }, { ticket: false })).toBe(false)
  expect(givesDesktop({ ...computer, enabled: false }, { ticket: false })).toBe(false)
  expect(heldDesktop(computer)).toMatch(/- Background .*: Files\n- Never/)
})

test("the desktop's server joins those the browser already wrote", () => {
  const { root } = machine()
  const [base, target] = [join(root, "browser.json"), join(root, "sub", "mcp.json")]
  writeFileSync(base, JSON.stringify({ mcpServers: { browser: { command: "b" } } }))
  writeDesktopServer(target, { ...COMPUTER, command: "cua-driver --quiet" }, base)
  expect(JSON.parse(readFileSync(target, "utf8"))).toEqual({
    mcpServers: {
      browser: { command: "b" },
      "cua-driver": { type: "stdio", command: "cua-driver", args: ["--quiet", "mcp"] },
    },
  })
  writeDesktopServer(target, COMPUTER, join(root, "nowhere"))
  expect(Object.keys(JSON.parse(readFileSync(target, "utf8")).mcpServers)).toEqual(["cua-driver"])
})

test("what a session did on the desktop is read back, whatever else its journal holds", () => {
  const rules = join(machine().root, "rules.json")
  expect(desktopActions(rules)).toEqual([])
  writeFileSync(journalPath(rules), '{"tool":"click","app":"Files"}\nrubbish\n[1]\n')
  expect(desktopActions(rules)).toEqual([{ tool: "click", app: "Files" }])
})

test("a conversation keeps its folder until it is forgotten", () => {
  machine()
  expect(cleanTalks([])).toBe(0)
  const [kept, gone] = [talkFolder("aaaa"), talkFolder("bbbb")]
  mkdirSync(join(gone, "x"))
  expect(talkFolder("aaaa")).toBe(kept)
  expect(cleanTalks(["aaaa"])).toBe(1)
  expect([existsSync(kept), existsSync(gone)]).toEqual([true, false])
})
