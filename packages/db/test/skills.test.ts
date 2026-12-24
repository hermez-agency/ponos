/** The skills of `test_skills.py`, as they are kept; where they are put is the daemon's. */

import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect, test } from "vitest"

import { composeSkill, readSkill, type SkillFiles, Skills, SkillRefused } from "../src/index.ts"
import { board, folder } from "./support.ts"

const SKILL = `---
name: lint-fr
description: >
  Relit un texte français.
  Utile avant une publication.
allowed-tools: Read
---

# Lint
Vérifie l'orthographe.
`

const filesOf = (files: Record<string, string>): SkillFiles =>
  new Map(Object.entries(files).map(([path, text]) => [path, Buffer.from(text)]))

/** An archive as a real tool writes one. */
function archive(files: Record<string, string>): Uint8Array {
  const root = folder()
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, "in", name)), { recursive: true })
    writeFileSync(join(root, "in", name), text)
  }
  execFileSync("python3", ["-I", "-c", "import shutil, sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2])", join(root, "out"), join(root, "in")])
  return readFileSync(join(root, "out.zip"))
}

test("a SKILL.md is read, and rewritten with its other keys kept", () => {
  const read = readSkill(SKILL)
  expect(read).toMatchObject({ name: "lint-fr", description: "Relit un texte français. Utile avant une publication." })
  expect(read.body).toMatch(/^# Lint/)
  const changed = { name: "lint-fr", description: 'Dit "oui": vraiment', body: "# Neuf\n" }
  const again = composeSkill(SKILL, changed)
  expect(readSkill(again)).toEqual(changed)
  expect(again).toContain("allowed-tools: Read")
})

test("a skill is created, edited, switched off and deleted", () => {
  const skills = new Skills(board())
  const made = skills.create({ name: "revue", description: "Relit une PR.", body: "# Revue\n", scope: ["Proj-X"] })
  expect(made).toMatchObject({ scope: ["projx"], enabled: true })
  for (const name of ["revue", "Revue", "a b", "../x", ""]) {
    expect(() => skills.create({ name, description: "d", body: "" }), name).toThrow(SkillRefused)
  }
  skills.putFile(made.id, "scripts/run.sh", Buffer.from("echo hi\n"))
  const changed = skills.update(made.id, { body: "# Neuf\n", enabled: false, scope: null })
  expect(changed).toMatchObject({ enabled: false, scope: [], attached: [{ path: "scripts/run.sh", size: 8 }] })
  expect(changed.body).toMatch(/^# Neuf/)
  expect(Buffer.from(skills.readFile(made.id, "scripts/run.sh")).toString()).toBe("echo hi\n")
  for (const path of ["../x", "/etc/passwd", "a/../../b", ".ponos-skill"]) {
    expect(() => skills.putFile(made.id, path, Buffer.from("x")), path).toThrow(SkillRefused)
  }
  skills.removeFile(made.id, "scripts/run.sh")
  expect(skills.get(made.id).attached).toEqual([])
  skills.delete(made.id)
  expect(skills.listing()).toEqual([])
})

test("a skill comes in from a folder or an archive, and never over another", () => {
  const skills = new Skills(board())
  const fromFolder = skills.importFiles(filesOf({ "mon-dossier/SKILL.md": SKILL, "mon-dossier/a/b.txt": "b" }))
  expect(fromFolder).toMatchObject({ name: "lint-fr", attached: [{ path: "a/b.txt", size: 1 }] })
  const other = SKILL.replace("lint-fr", "autre")
  const fromArchive = skills.importArchive(archive({ "__MACOSX/x": "junk", "autre/SKILL.md": other, "autre/n.md": "n".repeat(5000) }))
  expect(fromArchive).toMatchObject({ name: "autre", attached: [{ path: "n.md", size: 5000 }] })
  expect(() => skills.importArchive(Buffer.from("not a zip"))).toThrow(SkillRefused)
  expect(() => skills.importArchive(archive({ "readme.md": "no skill here" }))).toThrow(SkillRefused)
  expect(() => skills.importFiles(filesOf({ "x/SKILL.md": SKILL }))).toThrow(SkillRefused)
})
