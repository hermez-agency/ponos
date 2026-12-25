/** What a machine needs, and the command that gets it here — the cases of `test_web_setup.py` that ask it. */

import { readFileSync, rmSync } from "node:fs"
import { join, resolve } from "node:path"

import { expect, test, vi } from "vitest"

import { CLAUDE_INSTALL, prerequisites, toolInstall } from "../src/prerequisites.ts"
import { fake, type Machine, machine } from "./support.ts"

vi.mock(import("node:os"), async (original) => ({ ...(await original()), platform: () => "linux" }))

const lacking = async ({ state }: Machine, minimum = 0) =>
  (await prerequisites(state, minimum)).filter(({ ok }) => !ok).map(({ name, required }) => [name, required])

test("the installer gives the same install commands", () => {
  const script = readFileSync(resolve(import.meta.dirname, "../../../install.sh"), "utf8")
  expect(script).toContain(CLAUDE_INSTALL)
  const on = machine()
  expect(toolInstall("git"), "no manager here").toBe("")
  for (const manager of ["apt-get", "dnf", "pacman", "brew"]) {
    fake(on, manager, [])
    for (const tool of ["git", "gh", "python3"]) {
      const command = toolInstall(tool)
      const [, named = ""] = /^(?:sudo )?\S+(?: -\S+| install)+ (?:-\S+ )*(.+)$/.exec(command) ?? []
      expect(script, `${manager} ${tool}`).toContain(command.slice(0, -named.length))
      if (named !== tool) expect(script).toContain(`${manager}:${tool}) echo ${named} ;;`)
    }
    rmSync(join(on.bin, manager))
  }
})

test("what is missing is said with whether a ticket can do without it", async () => {
  const on = machine()
  expect(await lacking(on)).toEqual([["gh", false], ["claude", true]])
  fake(on, "claude", [{ when: "auth status", out: JSON.stringify({ loggedIn: false }), code: 1 }])
  fake(on, "gh", [])
  expect(await lacking(on)).toEqual([["claude login", false]])
  const disk = (await prerequisites(on.state, 10 ** 12)).at(-1)
  expect(disk).toMatchObject({ name: "disk", ok: false, required: true, fix: expect.stringContaining("runner.min_free_disk_mb") })
})
