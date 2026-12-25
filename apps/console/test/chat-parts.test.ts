/** What a turn is made of — `test_web_agui.py`, and the parts of `test_web_console.py` that need no console: the title, the files. */

import { chmodSync, existsSync, mkdirSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect, onTestFinished, test } from "vitest"

import { folder } from "../../../packages/db/test/support.ts"
import { lastUser, Turn, userText } from "../src/server/chat/agui.ts"
import { filesBrief, findFile, Folder, prune } from "../src/server/chat/attachments.ts"
import { isTitleDue, titleIn, titlePrompt } from "../src/server/chat/titling.ts"
import { type Card, merged } from "../src/server/touches.ts"

const assistant = (block: object) => ({ type: "assistant", message: { content: [block] } })
const said = (text: string) => assistant({ type: "text", text })
const called = (id: string, name: string, input: object) => assistant({ type: "tool_use", id, name, input })
const answered = (id: string, content: unknown, failed = false) => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, content, ...(failed && { is_error: true }) }] },
})
const kinds = (events: readonly { type: string }[]) => events.map(({ type }) => type)

// -- in AG-UI --------------------------------------------------------------------------

test("a turn is one answer made of its parts, in the order they came", () => {
  const turn = new Turn("thread-1", "run-1")
  const read = [
    assistant({ type: "thinking", thinking: "Where is the board?" }),
    said("I read the board."),
    called("toolu_1", "Bash", { command: "ponos list" }),
    answered("toolu_1", [{ type: "text", text: "13 tickets" }]),
    said("Done."),
    said("The board has 13 tickets."),
  ]
  const events = [...turn.started(), ...read.flatMap((event) => turn.read(event)), ...turn.finished()]
  expect(kinds(events).slice(0, 2)).toEqual(["RUN_STARTED", "TEXT_MESSAGE_START"])
  expect(kinds(events).slice(-2)).toEqual(["TEXT_MESSAGE_END", "RUN_FINISHED"])
  expect(new Set(events.flatMap(({ runId }) => runId ?? []))).toEqual(new Set(["run-1"]))
  expect(kinds(events)).toEqual(expect.arrayContaining(["REASONING_MESSAGE_CONTENT", "TOOL_CALL_RESULT"]))
  const spoken = events.filter(({ type }) => type.startsWith("TEXT_MESSAGE")).map(({ messageId }) => messageId)
  expect(new Set(spoken), "every word lands in the one message the turn opened").toEqual(new Set([turn.message]))
  expect(events.find(({ type }) => type === "TOOL_CALL_START")).toMatchObject({ parentMessageId: turn.message, metadata: { providerExecuted: true } })
  expect(turn.parts).toMatchObject([
    { type: "thinking" },
    { type: "text" },
    { type: "tool-call", arguments: '{"command": "ponos list"}' },
    { type: "tool-result", toolCallId: "toolu_1", content: "13 tickets", state: "complete" },
    { type: "text", content: "Done.\n\nThe board has 13 tickets." },
  ])
})

test("a failed tool is said failed, and a long answer is kept short", () => {
  const turn = new Turn("thread-1")
  turn.read(called("toolu_1", "Bash", { command: "false" }))
  expect(turn.read(answered("toolu_1", "exit 1", true))).toMatchObject([{ state: "output-error" }])
  expect(turn.parts.at(-1)).toMatchObject({ state: "error", error: "exit 1" })
  turn.read(called("toolu_2", "Read", { file_path: "/big" }))
  turn.read(answered("toolu_2", "x".repeat(12_000)))
  expect(turn.parts.at(-1)).toMatchObject({ content: `${"x".repeat(3999)}…` })
  expect(turn.read(answered("toolu_elsewhere", "ok")), "a sub-agent's hangs under nothing").toEqual([])
  expect(turn.read({ type: "result", result: "Done." })).toEqual([])
})

test("a stopped or failed turn still closes what it opened", () => {
  const turn = new Turn("thread-1", "run-9")
  turn.read(called("toolu_1", "Bash", { command: "sleep 600" }))
  const stopped = turn.finished({ stopped: true })
  expect(kinds(stopped)).toEqual(["TOOL_CALL_RESULT", "TEXT_MESSAGE_END", "RUN_FINISHED"])
  expect(stopped.at(-1)?.["finishReason"]).toBeNull()
  expect(turn.parts.at(-1)).toMatchObject({ state: "error", content: "Stopped before it answered." })
  expect(kinds(turn.finished())[0], "said once").toBe("TEXT_MESSAGE_END")
  const why = "claude not found in PATH"
  expect(turn.failed(why).at(-1)).toMatchObject({ type: "RUN_ERROR", runId: "run-9", message: why })
})

test("the message a run answers is read whichever way it is written", () => {
  const question = "what is on the board?"
  const tanstack = { id: "msg-1", role: "user", parts: [{ type: "text", content: question }], content: question }
  const blocks = { role: "user", content: [{ type: "text", text: "and now?" }] }
  const answer = { role: "assistant", content: "13 tickets" }
  expect([tanstack, blocks, { role: "user", content: "  plainly  " }].map(userText)).toEqual([question, "and now?", "plainly"])
  expect(lastUser([tanstack, answer, blocks, answer])).toBe(blocks)
  expect(() => lastUser([answer])).toThrow("a run needs a message from the user")
})

test("an answer said only in the result is kept as the last words", () => {
  const turn = new Turn("thread-1")
  turn.read(said("Let me look."))
  turn.read(called("toolu_1", "Read", { file_path: "/a.py" }))
  const done = "Done. The board has 13 tickets."
  expect(kinds(turn.concluded(done))).toEqual(["TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT"])
  expect(turn.parts.at(-1)).toEqual({ type: "text", content: done })
  expect([turn.concluded(done), turn.concluded("")], "already said").toEqual([[], []])
})

// -- the cards -------------------------------------------------------------------------

test("the strongest action of an item is the one kept", () => {
  const held: Card[] = []
  const base: Card = { kind: "ticket", id: "d".repeat(32), action: "created", ref: "", title: "T", project: "", icon: {}, status: "" }
  const told = () => held.map(({ action, title }) => [action, title])
  merged(held, base)
  merged(held, { ...base, action: "modified", title: "T2" })
  expect(told()).toEqual([["created", "T2"]])
  merged(held, { ...base, action: "deleted" })
  merged(held, { ...base, id: "e".repeat(32), action: "modified" })
  expect(told()).toEqual([["deleted", "T"], ["modified", "T"]])
})

// -- the title -------------------------------------------------------------------------

test("the summary is asked after two exchanges, then every ten", () => {
  expect(Array.from({ length: 31 }, (_, turns) => turns).filter(isTitleDue)).toEqual([2, 10, 20, 30])
  expect(titleIn("Titre : « Les panneaux côte à côte ». \nautre")).toBe("Les panneaux côte à côte")
  expect(["x".repeat(300), "", "   "].map(titleIn)).toEqual(["", "", ""])
  const asked = titlePrompt([{ role: "you", text: "salut" }, { role: "workspace", text: "bonjour" }, { role: "error", text: "boom" }])
  expect(asked.endsWith("User: salut\nAssistant: bonjour")).toBe(true)
})

// -- the files -------------------------------------------------------------------------

const mode = (path: string) => statSync(path).mode & 0o777

test("a file is the owner's alone, in a folder only they enter, and goes after its days", async () => {
  const root = join(folder(), "web", "attachments")
  mkdirSync(root, { recursive: true })
  // Made before with the umask: tightened.
  chmodSync(root, 0o775)
  const before = process.umask(0o002)
  onTestFinished(() => void process.umask(before))
  const talk = new Folder(root, "talk")
  const [old, fresh] = [await talk.save("x.png", [Buffer.from("png")], 3, 100), await talk.save("y.png", [Buffer.from("png")], 3, 100)]
  expect([mode(old.path), mode(join(root, "talk")), mode(root)]).toEqual([0o600, 0o700, 0o700])
  expect(findFile(root, old.id)).toEqual(old)
  const longAgo = new Date(Date.now() - 9 * 86_400_000)
  utimesSync(old.path, longAgo, longAgo)
  prune(root, 7)
  expect([existsSync(old.path), existsSync(fresh.path)]).toEqual([false, true])
  utimesSync(fresh.path, longAgo, longAgo)
  prune(root, 7)
  expect(existsSync(join(root, "talk")), "an emptied folder goes too").toBe(false)
})

test("a file that arrives cut short, or empty, is not kept", async () => {
  const root = folder()
  const talk = new Folder(root, "talk")
  await expect(talk.save("a.png", [Buffer.from("pn")], 3, 100)).rejects.toThrow("cut short (2 of 3 bytes)")
  await expect(talk.save("a.png", [], 0, 100)).rejects.toThrow("is empty")
  expect(() => findFile(root, "0123456789ab")).toThrow("no such attachment")
  prune(root, 7)
  expect(existsSync(join(root, "talk"))).toBe(false)
})

test("a video is looked at through frames, or said to be unseen", async () => {
  const [root, bin] = [folder(), folder()]
  const kept = await new Folder(root, "talk").save("clip.mp4", [Buffer.alloc(64)], 64, 100)
  expect(await filesBrief([kept], bin)).toMatch(/ffmpeg is not installed.*rather than guess/s)
  const command = (name: string, source: string) => writeFileSync(join(bin, name), `#!/bin/sh\n${source}\n`, { mode: 0o755 })
  command("ffmpeg", "exit 1")
  expect(await filesBrief([kept], bin)).toContain("ffmpeg could not take a frame from it")
  // Its last argument is where the frames go.
  command("ffmpeg", 'for last; do :; done\necho "$*" > "$(/usr/bin/dirname "$last")/asked"\n: > "$(/usr/bin/dirname "$last")/frame-01.jpg"')
  command("ffprobe", "echo 40.0")
  expect(await filesBrief([kept], bin)).toMatch(/1 frames were taken along it.*frame-01\.jpg/s)
  expect(await filesBrief([], bin)).toBe("")
})
