/** Notes, memories, replies and agents: `test_memory.py`, and what `test_prompt.py` and `test_conversation.py` say of the rest. */

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { FACT_LIMIT, NOTE_LIMIT } from "@ponos/core"
import { installation } from "@ponos/core/agent"
import { expect, test } from "vitest"

import {
  agentOf,
  commentTicket,
  createTicket,
  Memories,
  memoryFolder,
  MemoryRefused,
  Notes,
  NoteRefused,
  ProjectSettings,
  Replies,
} from "../src/index.ts"
import { board, folder, ledger } from "./support.ts"

test("an accepted memory reaches its project, and no other", () => {
  const memories = new Memories(board())
  const made = memories.propose({ text: "The client reads French only.", kind: "project", scope: "proj-x", source: "ticket", ref: "t1" })
  expect(made?.status).toBe("proposed")
  expect(memories.forPrompt("proj-x")).toEqual([])
  memories.accept(made?.id ?? 0)
  memories.add({ text: "It is a ROG Ally X.", kind: "reference" })
  const everywhere = "[reference] It is a ROG Ally X."
  expect(memories.forPrompt("proj-x")).toEqual(["[project] The client reads French only.", everywhere])
  expect(memories.forPrompt("proj-y")).toEqual([everywhere])
})

test("a refused proposal is not proposed again, nor a known fact added twice", () => {
  const memories = new Memories(board())
  const first = memories.propose({ text: "Never deploy on Fridays.", kind: "preference" })
  memories.refuse(first?.id ?? 0)
  expect(memories.propose({ text: "never deploy on fridays" })).toBeNull()
  expect(memories.listing({ status: "refused" }).map(({ id }) => id)).toEqual([first?.id])
  expect(memories.propose({ text: "   " })).toBeNull()
  expect(() => memories.add({ text: "NEVER deploy on Fridays!" })).toThrow(MemoryRefused)
  expect(() => memories.add({ text: "   " })).toThrow(MemoryRefused)
  expect(() => memories.add({ text: "Un fait.", kind: "rumour" })).toThrow("a memory is one of")
})

test("proposals wait for nobody once they are accepted on sight", () => {
  const memories = new Memories(board())
  expect(memories.autoAccept).toBe(false)
  memories.autoAccept = true
  expect(memories.propose({ text: "Prefers short reports.", kind: "preference" })?.status).toBe("accepted")
  expect(memories.forPrompt()).toEqual(["[preference] Prefers short reports."])
})

test("memories are filtered, edited and deleted", () => {
  const memories = new Memories(board())
  const one = memories.add({ text: "Likes tabs.", kind: "preference", scope: "proj-x" })
  const two = memories.add({ text: "Owner is Léa.", kind: "person" })
  const found = (filter: Parameters<Memories["listing"]>[0]) => memories.listing(filter).map(({ id }) => id)
  expect([found({ scope: "proj-x" }), found({ scope: "" }), found({ kind: "person" })]).toEqual([[one.id], [two.id], [two.id]])
  // A `%` is a character here, and no wildcard.
  expect([found({ search: "tabs" }), found({ search: "100%" })]).toEqual([[one.id], []])
  expect(memories.edit(one.id, { text: "Likes spaces.", scope: "" })).toMatchObject({ text: "Likes spaces.", scope: "" })
  memories.delete(two.id)
  expect(found({})).toEqual([one.id])
  expect(() => memories.delete(two.id)).toThrow(MemoryRefused)
})

test("a prompt carries a bounded number of memories, and says what it leaves out", () => {
  const memories = new Memories(board())
  for (let number = 0; number < 60; number += 1) memories.add({ text: `Fact number ${number} ${"x".repeat(200)}` })
  const lines = memories.forPrompt()
  expect(lines.length).toBeLessThan(60)
  expect(lines.at(-1)).toMatch(/^\(.*left out/)
  expect(memories.add({ text: "y".repeat(1000) }).text).toHaveLength(FACT_LIMIT)
})

test("the CLI's own memory files are imported once", () => {
  const files = join(folder(), "memory")
  mkdirSync(files)
  const file = (name: string, description: string, type: string) =>
    writeFileSync(join(files, `${name}.md`), `---\nname: ${name}\ndescription: ${description}\nmetadata:\n  type: ${type}\n---\n\nbody\n`)
  writeFileSync(join(files, "MEMORY.md"), "- [x](x.md) — index\n")
  writeFileSync(join(files, "bare.md"), "no frontmatter")
  file("rog", "It is a ROG Ally X", "user")
  file("style", "Short reports", "feedback")
  const memories = new Memories(board())
  expect(memories.importable(files)).toHaveLength(3)
  expect([memories.importFiles(files), memories.importFiles(files)]).toEqual([2, 0])
  expect(memories.importable(files)).toHaveLength(1)
  expect(new Map(memories.listing().map(({ text, kind, source }) => [text, `${kind} ${source}`]))).toEqual(
    new Map([
      ["It is a ROG Ally X", "person chat"],
      ["Short reports", "preference chat"],
    ]),
  )
  const elsewhere = installation({ HOME: "/home/a", CLAUDE_CONFIG_DIR: "/home/ponos/.claude" })
  expect(memoryFolder("/workspace", elsewhere)).toBe("/home/ponos/.claude/projects/-workspace/memory")
})

test("a kept note stays, and a dropped one never returns", () => {
  const notes = new Notes(new ProjectSettings(board()))
  const [project, name] = ["proj-1", "Northwind"]
  expect(notes.propose(project, name, "Run the tests with TMPDIR.")).toBe(true)
  expect(notes.read(project)).toEqual({ kept: [], proposed: ["Run the tests with TMPDIR."] })
  notes.keep(project, name, "Run the tests with TMPDIR.")
  expect(notes.propose(project, name, "run the tests, with tmpdir")).toBe(false)
  expect(notes.propose(project, name, "Never migrate the real ponos.db.")).toBe(true)
  notes.drop(project, name, "Never migrate the real ponos.db.")
  expect(notes.propose(project, name, "never migrate the real ponos.db")).toBe(false)
  expect(notes.read(project)).toEqual({ kept: ["Run the tests with TMPDIR."], proposed: [] })
})

test("the notes of a project stay short", () => {
  const notes = new Notes(new ProjectSettings(board()))
  notes.add("proj-2", "Northwind", "x".repeat(1000))
  expect(notes.read("proj-2").kept[0]).toHaveLength(NOTE_LIMIT)
  const fill = () => {
    for (let number = 0; number < 20; number += 1) notes.add("proj-2", "Northwind", `${number} ${"z".repeat(250)}`)
  }
  expect(fill).toThrow(NoteRefused)
})

test("the session of a thread is kept on its last answer", () => {
  const opened = board()
  const [made, other] = [createTicket(opened, "Un ticket"), createTicket(opened, "Un autre")]
  commentTicket(opened, made.id, "pourquoi ?", { author: "ada", discussion: "d1" })
  commentTicket(opened, made.id, "parce que.", { author: "bot", discussion: "d1" })
  commentTicket(opened, other.id, "et ici ?", { author: "ada", discussion: "d2" })
  const replies = new Replies(opened)
  expect(replies.recent()).toEqual([other.id, made.id])
  expect(replies.last()).toBeGreaterThan(0)
  replies.remember(made.id, "d1", "s-1")
  expect([replies.sessionOf(made.id, "d1"), replies.sessionOf(other.id, "d1")]).toEqual(["s-1", ""])
  expect(replies.talkedOn()).toEqual(new Set([made.id]))
  replies.forget(made.id, "d1")
  expect([replies.sessionOf(made.id, "d1"), replies.talkedOn().size]).toEqual(["", 0])
})

test("a ticket answered too often in a day is stopped until somebody lifts it", () => {
  const opened = board()
  const { id } = createTicket(opened, "Un ticket")
  const replies = new Replies(opened)
  expect([replies.answeredLately(id), replies.stoppedAfter(id)]).toEqual([0, null])
  replies.countAnswer(id)
  replies.countAnswer(id)
  replies.stop(id, 7)
  expect([replies.answeredLately(id), replies.stoppedAfter(id)]).toEqual([2, 7])
  replies.lift(id)
  expect(replies.stoppedAfter(id)).toBeNull()
})

test("an agent is a page, may name its model, and is nobody when it cannot be read", () => {
  const book = ledger(board())
  const id = book.pages.create("agents", "Rédacteur", { Model: "haiku" })
  book.pages.replace(id, "Ton direct, pas d'emoji.")
  expect(agentOf(book, id)).toEqual({ name: "Rédacteur", brief: "Ton direct, pas d'emoji.", model: "haiku" })
  expect(agentOf(book, "nowhere").name).toBe("")
})
