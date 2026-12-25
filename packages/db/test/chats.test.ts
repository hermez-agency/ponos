/** The conversations as rows — what `test_web_console.py` asks of `web/chats.py`. */

import { expect, onTestFinished, test, vi } from "vitest"

import {
  type Chat,
  chatMessages,
  chatTitle,
  chatTranscript,
  type Database,
  deleteChat,
  findChat,
  latestChat,
  listChats,
  loadChat,
  recentChatModels,
  saveChat,
} from "../src/index.ts"
import { board } from "./support.ts"

/** A second apart each, as they are told apart. */
function kept(on: Database, id: string, given: Partial<Chat> = {}, messages: unknown[] = []): void {
  vi.setSystemTime(Date.now() + 1000)
  saveChat(on, { id, title: "", renamed: false, model: "", project: "", claude: "", turns: 0, folder: "", created: "2026-11-01T09:00:00+00:00", ...given }, messages)
}

function clocked(): Database {
  vi.useFakeTimers({ now: new Date("2026-11-02T09:00:00Z"), toFake: ["Date"] })
  onTestFinished(() => void vi.useRealTimers())
  return board()
}

test("a conversation is written whole, over itself, and read back", () => {
  const on = clocked()
  kept(on, "a1", { title: "Un", renamed: true, model: "opus" }, [{ role: "you", text: "x" }])
  kept(on, "b2")
  kept(on, "a1", { title: "Deux", created: "2030-01-01T00:00:00+00:00", turns: 2 }, [{ role: "you", text: "y" }, "nonsense"])
  const read = loadChat(on, "a1")
  expect(read).toMatchObject({ title: "Deux", renamed: false, turns: 2, created: "2026-11-01T09:00:00+00:00" })
  expect(read && chatMessages(read)).toEqual([{ role: "you", text: "y" }])
  expect(latestChat(on)?.id).toBe("a1")
  deleteChat(on, "a1")
  expect([loadChat(on, "a1"), latestChat(on)?.id]).toEqual([null, "b2"])
})

test("they are searched by title, project and content, each word a word", () => {
  const on = clocked()
  kept(on, "a1", { title: "Token rotation", project: "Website" }, [{ role: "workspace", text: "seen, 50% done" }])
  kept(on, "b2", { title: "Notes" })
  const found = (query: string) => listChats(on, query).map(({ id, matched }) => [id, matched])
  expect(listChats(on).map(({ id }) => id)).toEqual(["b2", "a1"])
  expect(listChats(on)[0]).not.toHaveProperty("matched")
  expect([found("ROTATION"), found("website"), found("50%"), found("5_%")]).toEqual([[["a1", "title"]], [["a1", "content"]], [["a1", "content"]], []])
})

test("the models last used are named once each, the latest first", () => {
  const on = clocked()
  for (const [id, model] of [["a1", "opus"], ["b2", "a/b"], ["c3", ""], ["d4", "opus"]] as const) kept(on, id, { model })
  expect(recentChatModels(on)).toEqual(["opus", "a/b"])
  expect(recentChatModels(on, 1)).toEqual(["opus"])
})

test("a title is the first line that says something, cut short", () => {
  expect(chatTitle("\n  How  do I?\nSecond")).toBe("How do I?")
  expect(chatTitle("x".repeat(80))).toBe(`${"x".repeat(59)}…`)
  expect(chatTitle(" \n ")).toBe("")
})

test("a conversation is read from the start of its id, without the noise of its tools", () => {
  const on = clocked()
  const parts = [{ type: "tool-call", name: "Bash", arguments: "{}" }, { type: "tool-result", content: "ok" }]
  kept(on, "abcd00000000", { title: "Un" }, [{ role: "you", text: "How do I?" }, { role: "workspace", text: "seen", parts }])
  const { chat } = findChat(on, "ABCD")
  expect(findChat(on, "abc").chat, "too short a prefix names nothing").toBeNull()
  const told = (tools: boolean) => (chat ? chatTranscript(chat, { tools }) : "")
  for (const said of ["id: abcd00000000", "## User", "How do I?", "## Assistant", "seen"]) expect(told(false)).toContain(said)
  expect([told(false).includes("→ Bash"), told(true).includes("→ Bash")]).toEqual([false, true])
  kept(on, "abcd11111111")
  expect(findChat(on, "abcd").several).toEqual(["abcd11111111", "abcd00000000"])
})
