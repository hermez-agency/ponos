/** What may be typed into the page, and what becomes of it: the first cases of `test_web_console.py`. */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { installation } from "@ponos/core/agent"
import { expect, test, vi } from "vitest"

import { VERBS } from "../../cli/src/commands.ts"
import { folder } from "../../../packages/db/test/support.ts"
import { commandOf, Commands, OFFERED } from "../src/server/commands.ts"
import { Hub } from "../src/server/hub.ts"

test("a typed line is split as a shell quotes it, and no shell reads it", () => {
  expect(commandOf(">status")).toEqual(["status"])
  expect(commandOf("history -n 5")).toEqual(["history", "-n", "5"])
  expect(commandOf('logs "à faire"')).toEqual(["logs", "à faire"])
  expect(commandOf("logs 'a \"b\"' c\\ d \"\" ;rm")).toEqual(["logs", 'a "b"', "c d", "", ";rm"])
  expect(commandOf("logs -f 1a2b --follow"), "a log that is followed never ends").toEqual(["logs", "1a2b"])
  expect(() => commandOf("logs 'open")).toThrow("unbalanced quotes")
})

test.each(["rm -rf /", "run; rm -rf /", "sh -c whoami", "../../bin/sh", "constructor"])("%s is no command of Ponos", (line) => {
  expect(() => commandOf(line)).toThrow("unknown command")
})

test("what would hang a page or cut what runs is refused by its name, and never offered", () => {
  for (const verb of ["config", "open", "service", "run", "update", "clean", "mcp", "machine"]) {
    expect(OFFERED).not.toContain(verb)
    expect(() => commandOf(`${verb} --force`)).toThrow(new RegExp(`^${verb} `))
  }
  for (const verb of OFFERED) expect(VERBS, "never a verb the command line does not have").toContain(verb)
})

function commands() {
  const hub = new Hub()
  const said: [string, unknown][] = []
  vi.spyOn(hub, "publish").mockImplementation((kind, payload) => void said.push([kind, payload]))
  return { made: new Commands(hub, installation()), said }
}

test("what it says comes line by line, then its code", async () => {
  const { made, said } = commands()
  await made.run(["sh", "-c", "echo un; echo deux >&2; exit 3"])
  expect(said.map(([kind]) => kind)).toEqual(["command", "command", "command"])
  expect(said.slice(0, 2).map(([, payload]) => payload)).toEqual(
    expect.arrayContaining([
      { stage: "line", text: "un" },
      { stage: "line", text: "deux" },
    ]),
  )
  expect(said.at(-1)?.[1]).toEqual({ stage: "ended", code: 3 })
  expect(made.busy).toBe(false)
  await made.run(["/nowhere/at-all"])
  expect(said.at(-1)?.[1]).toEqual({ stage: "ended", code: -1 })
})

test("a command that runs too long takes what it started with it", async () => {
  const { made, said } = commands()
  const marker = join(folder(), "child")
  await made.run(["sh", "-c", `sleep 60 & echo $! > ${marker}; echo started; wait`], 0.5)
  expect(said.some(([, payload]) => JSON.stringify(payload).includes("stopped after"))).toBe(true)
  expect(said.at(-1)?.[1]).not.toMatchObject({ code: 0 })
  const child = Number(readFileSync(marker, "utf8"))
  const alive = () => {
    try {
      process.kill(child, 0)
      // Dead, and not yet taken back by whoever adopted it, still answers.
      return !/^State:\s+Z/m.test(readFileSync(`/proc/${child}/status`, "utf8"))
    } catch {
      return false
    }
  }
  await expect.poll(alive, { timeout: 25_000 }).toBe(false)
}, 30_000)
