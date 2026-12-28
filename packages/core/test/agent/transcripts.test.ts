/** Where a session is cut before its last prompt — the half of `console.py` that reads Claude Code's files. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { beforeEach, expect, onTestFinished, test } from "vitest"

import { cutBefore, installation, isFiled, resumedModel } from "../../src/agent/index.ts"

let home: string
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "ponos-core-"))
  onTestFinished(() => rmSync(home, { recursive: true }))
  mkdirSync(join(home, ".claude", "projects", "-work"), { recursive: true })
})

const user = (uuid: string, parentUuid: string | null, content: unknown, more = {}) => ({ type: "user", uuid, parentUuid, message: { content }, ...more })
const file = (...lines: unknown[]) =>
  writeFileSync(join(home, ".claude", "projects", "-work", "s.jsonl"), lines.map((line) => (typeof line === "string" ? line : JSON.stringify(line))).join("\n"))
const cut = (text: string, session = "s") => cutBefore(session, text, installation({ HOME: home }))

const FIRST = [
  user("u0", null, "frame\n\none"),
  user("r0", "u0", [{ type: "tool_result", tool_use_id: "t", content: "two" }]),
  { type: "assistant", uuid: "a0", parentUuid: "r0", message: {} },
  { type: "system", uuid: "s0", parentUuid: "a0" },
]

test("a session is cut at the last message of the turn before, past the CLI's own bookkeeping", () => {
  file(...FIRST, user("u1", "s0", [{ type: "text", text: "two" }]), "half a li")
  expect(cut("two")).toBe("a0")
  expect(cut("three"), "the last prompt is another").toBeNull()
})

test("neither a sub-agent's prompt nor the CLI's own is the last one", () => {
  file(...FIRST, user("m", "s0", "one", { isMeta: true }), user("x", "s0", "one", { isSidechain: true }))
  expect(cut("one"), "it opened the session").toBe("")
})

test("a session nobody filed has nothing to cut", () => {
  expect([cut("one"), isFiled("s", installation({ HOME: home }))]).toEqual([null, false])
  file(...FIRST)
  expect(isFiled("s", installation({ HOME: home }))).toBe(true)
})

const model = (environment = {}) => resumedModel("s", environment, installation({ HOME: home }))
const answered = (name: string) => ({ type: "assistant", uuid: name, message: { model: name } })

test("a conversation left by OpenRouter goes back to the default model, and any other keeps its own", () => {
  expect(model(), "nobody filed it").toBe("")
  file(...FIRST, answered("anthropic/claude-opus-5.6"), answered("<synthetic>"))
  expect(model()).toBe("default")
  expect(model({ ANTHROPIC_BASE_URL: "https://openrouter.ai/api" }), "OpenRouter still answers").toBe("")
  file(...FIRST, answered("anthropic/claude-opus-5.6"), answered("claude-opus-5-6"))
  expect(model()).toBe("")
})
