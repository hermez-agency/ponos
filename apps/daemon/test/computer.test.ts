import { spawn } from "node:child_process"
import { symlinkSync } from "node:fs"
import { join } from "node:path"

import { expect, onTestFinished, test } from "vitest"

import { type Applications, type Arguments, decide, describe, entry, PREFIX, processNames } from "../src/computer.ts"
import { folder } from "./support.ts"

const LISTS = { background: ["Thunderbird"], foreground: ["Firefox"] }
const NONE = { background: [], foreground: [] }

const judged = (tool: string, given: Arguments, lists: Applications = LISTS) => decide(`${PREFIX}${tool}`, given, lists)

test("a tool of another server is not judged", () => {
  expect(decide("mcp__other__click", { app: "Terminal" }, NONE)).toBe("")
})

test.each(["KeePassXC", "GNOME Terminal", "Konsole", "Ponos console"])("%s is never driven, even listed", (app) => {
  expect(judged("press", { app })).toContain("ne pilote jamais")
  expect(judged("press", { app }, { background: [app], foreground: [app] })).toContain("ne pilote jamais")
})

test("a window names its application too", () => {
  expect(judged("press", { app: "Firefox", window: "Ponos — Tickets" })).toContain("ne pilote jamais")
})

test("an application of the background is read, and never clicked by pixels", () => {
  expect(judged("press_element", { app: "Thunderbird" })).toBe("")
  expect(judged("click", { app: "Thunderbird" })).toContain("en mode foreground")
  expect(judged("type_text", { app: "Thunderbird", text: "hello" })).toContain("en mode foreground")
  expect(judged("click", { app: "Firefox" })).toBe("")
  expect(judged("press_element", { app: "Firefox" })).toBe("")
})

test("an application in no list is refused, and so is everything without a list", () => {
  expect(judged("press_element", { app: "Gimp" })).toContain("en mode arrière-plan ou premier plan")
  expect(judged("press", { app: "Firefox" }, NONE)).toContain("aucune application n'est autorisée")
})

test("a call that names no application is refused, unless it only lists", () => {
  const calls: [string, Arguments][] = [
    ["click", { x: 1 }],
    ["press_element", { window_id: 3 }],
    ["press_element", { pid: 999_999_999 }],
    ["press_element", { app: " ", pid: true }],
    ["set_value", { element_index: 2, value: "x" }],
  ]
  for (const [tool, given] of calls) expect(judged(tool, given), tool).toContain("ne nomme aucune application")
  expect(judged("list_apps", {})).toBe("")
})

test("a call by number is judged by the process it designates", async () => {
  const program = join(folder(), "xterm")
  symlinkSync("/bin/sleep", program)
  const child = spawn(program, ["5"])
  onTestFinished(() => {
    child.kill()
  })
  await expect.poll(() => processNames(child.pid ?? 0)).toContain("xterm")
  const listed = { background: ["xterm"], foreground: ["xterm"] }
  expect(judged("press", { pid: child.pid }, listed), "a terminal, listed or not").toContain("ne pilote jamais")

  const { pid } = process
  const [name = ""] = processNames(pid)
  expect(judged("press", { pid }, { background: ["nothing"], foreground: [] })).toContain("n'est pas autorisée")
  expect(judged("press", { pid: String(pid) }, { background: [name], foreground: [] })).toBe("")
  expect(judged("click", { pid }, { background: [name], foreground: [] })).toContain("en mode foreground")
  expect(judged("click", { pid }, { background: [], foreground: [name] })).toBe("")
})

test("what is typed is kept as a length, never as text", () => {
  const line = entry(`${PREFIX}type_text`, { app: "Firefox", text: "my secret password" })
  expect(line).toEqual({ tool: "type_text", app: "Firefox", chars: 18 })
  expect(describe(line)).toBe("type_text · Firefox · 18 caractères")
  expect(describe(entry(`${PREFIX}list_apps`, {}))).toBe("list_apps")
})
