/** The links and the transcripts of `test_session.py`. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test, vi } from "vitest"

import { deepLink, LinkRefused, NotInstalled, openLink, resuming } from "../src/session/link.ts"
import { filedUnder, pullRequestsOpened, relocate } from "../src/session/transcripts.ts"
import { SESSION, until } from "./fake-claude.ts"
import { executable, type Machine, machine } from "./support.ts"

function installed(on: Machine, ...names: string[]): void {
  // Each says what it was started with, and opens nothing.
  for (const name of names) {
    executable(join(on.bin, name), `#!/bin/sh\nprintf '%s\\n' ${name} "$@" > "${on.root}/opened.part"\nln "${on.root}/opened.part" "${on.root}/opened"\n`)
  }
}

test("a link survives a round trip, and carries its host when the session is elsewhere", () => {
  expect(deepLink("abc")).toBe("ponos://session/abc")
  const link = new URL(deepLink(SESSION, "/home/me/my work", "salva@vps"))
  expect([link.protocol, link.host, link.pathname]).toEqual(["ponos:", "session", `/${SESSION}`])
  expect(Object.fromEntries(link.searchParams)).toEqual({ cwd: "/home/me/my work", host: "salva@vps" })
  expect(deepLink("abc", "/srv/it's (a) + b")).toBe("ponos://session/abc?cwd=/srv/it%27s%20%28a%29%20%2B%20b")
})

test("a link cannot slip an option into ssh or claude", () => {
  installed(machine(), "ssh", "claude")
  for (const uri of [
    `ponos://session/${SESSION}?host=-oProxyCommand=touch%20/tmp/owned`,
    `ponos://session/${SESSION}?host=me%40box%20-oProxyCommand=x`,
    `ponos://session/${SESSION}?host=me;id`,
    "ponos://session/--dangerously-skip-permissions",
    "ponos://session/abc$(id)",
    `https://session/${SESSION}`,
    `ponos://open/${SESSION}`,
    "ponos://session/",
    `ticket-runner://session/${SESSION}`,
    "rubbish",
  ]) {
    expect(() => resuming(uri), uri).toThrow(LinkRefused)
  }
  expect(resuming(`ponos://session/${SESSION}?host=me%40%5B::1%5D`).command[3]).toBe("me@[::1]")
})

test("a remote session is resumed over ssh, its words quoted for the shell there", () => {
  const on = machine()
  const link = deepLink(SESSION, "/srv/my work/it's here", "me@vps")
  expect(() => resuming(link)).toThrow(NotInstalled)
  installed(on, "ssh")
  const { cwd, command } = resuming(link)
  expect(cwd).toBe(on.root)
  expect(command.slice(0, 4)).toEqual(["ssh", "-t", "--", "me@vps"])
  expect(command[4]).toMatch(/^cd '\/srv\/my work\/it'.*'s here' 2>\/dev\/null; claude --resume /)
  expect(() => resuming(deepLink(SESSION))).toThrow("claude not found")
})

test("a local session is resumed in its directory, or at home once that is gone", () => {
  const on = machine()
  installed(on, "claude")
  const work = join(on.root, "work")
  mkdirSync(work)
  expect(resuming(deepLink(SESSION, work))).toEqual({ cwd: work, command: [join(on.bin, "claude"), "--resume", SESSION] })
  expect(resuming(deepLink(SESSION, `${work}/gone`)).cwd).toBe(on.root)
  expect(resuming(deepLink(SESSION)).cwd).toBe(on.root)
})

test("a link opens the terminal you named, else the first installed", async () => {
  for (const [named, terminals, opened] of [
    ["", ["kitty", "foot"], ["kitty", "--directory", "HOME", "CLAUDE", "--resume", SESSION]],
    ["wezterm", ["kitty", "wezterm"], ["wezterm", "-e", "CLAUDE", "--resume", SESSION]],
    ["wezterm", ["xfce4-terminal"], ["xfce4-terminal", "--working-directory=HOME", "-e", `CLAUDE --resume ${SESSION}`]],
  ] as const) {
    const on = machine()
    vi.stubEnv("PONOS_TERMINAL", named)
    executable(join(on.bin, "claude"), "#!/bin/sh\n")
    executable(join(on.bin, "ln"), `#!${process.execPath}\nrequire("node:fs").renameSync(process.argv[2], process.argv[3])\n`)
    installed(on, ...terminals)
    openLink(deepLink(SESSION, "/nowhere"))
    await until(() => existsSync(join(on.root, "opened")))
    const words = readFileSync(join(on.root, "opened"), "utf8").trim().split("\n")
    expect(words).toEqual(opened.map((word) => word.replace("CLAUDE", join(on.bin, "claude")).replace("HOME", on.root)))
  }
})

test("a link with no terminal to open it says which variable names one", () => {
  const on = machine()
  vi.stubEnv("PONOS_TERMINAL", undefined)
  installed(on, "claude")
  expect(() => openLink(deepLink(SESSION))).toThrow(/PONOS_TERMINAL/)
})

function filed(on: Machine, folder: string, session = SESSION): string {
  const path = join(on.root, ".claude", "projects", folder, `${session}.jsonl`)
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, "{}\n")
  return path
}

test("a transcript is moved under the repository it belongs to, and its emptied folder goes", () => {
  const on = machine()
  // As Claude Code names them on a real disk.
  const worktree = "/home/salva/.local/state/ponos/worktrees/trader-ia-3ca45168"
  expect(filedUnder(worktree)).toBe("-home-salva--local-state-ponos-worktrees-trader-ia-3ca45168")
  const repository = "/home/me/work/app"
  expect(relocate(SESSION, repository)).toBe("")
  const source = filed(on, filedUnder(worktree))
  const target = join(on.root, ".claude", "projects", filedUnder(repository), `${SESSION}.jsonl`)
  expect(relocate(SESSION, repository)).toBe(target)
  expect([readFileSync(target, "utf8"), existsSync(join(source, ".."))]).toEqual(["{}\n", false])
  expect(relocate(SESSION, repository)).toBe(target)
})

test("a transcript leaves what else its folder held, and stays where it is when it cannot move", () => {
  const on = machine()
  const source = filed(on, "-worktree")
  const other = filed(on, "-worktree", "other")
  writeFileSync(join(on.root, ".claude", "projects", filedUnder("/taken")), "")
  expect([relocate(SESSION, "/taken"), existsSync(source)]).toEqual(["", true])
  expect(relocate(SESSION, "/repo")).not.toBe("")
  expect([existsSync(other), existsSync(source)]).toEqual([true, false])
})

const url = (number: number) => `https://github.com/acme/app/pull/${number}`
const call = (id: string, command: string) => ({ message: { content: [{ type: "tool_use", id, input: { command } }] } })
const answer = (id: string, content: unknown) => ({ message: { content: [{ type: "tool_result", tool_use_id: id, content }] } })

test("only a pull request the session opened itself is one of its own", () => {
  const log = join(machine().root, "run.jsonl")
  const events = [
    call("a", "gh pr list"),
    answer("a", url(1)),
    call("b", "git push && gh  pr create --fill"),
    answer("b", [{ text: `opened ${url(2)}` }]),
    answer("b", url(2)),
    { message: `see ${url(3)}` },
  ]
  writeFileSync(log, events.map((event) => JSON.stringify(event)).join("\n"))
  expect(pullRequestsOpened(log)).toEqual([url(2)])
  expect(pullRequestsOpened("/nowhere")).toEqual([])
})
