/** `test_preview.py`, and the captures of `tests/functional.py`: pages before and after, and nothing left running. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"

import { previewShots, previewsDir, writePreviewPages } from "@ponos/db"
import { expect, onTestFinished, test } from "vitest"

import { pass } from "../src/pass.ts"
import { answers, shoot } from "../src/previews.ts"
import { bench, coded, pulls } from "./bench.ts"
import { executable, type Machine, machine, sh } from "./support.ts"

/** A Chrome that writes what the page answered where a picture would be. */
const CHROME = `#!${process.execPath}
const target = process.argv.find((one) => one.startsWith("--screenshot=")).slice(13)
fetch(process.argv.at(-1)).then(async (said) => {
  require("node:fs").writeFileSync(target, said.ok ? await said.text() : "HTTP " + said.status)
})
`
/** The files of its folder, served by a grandchild that will not hear SIGTERM. */
const SERVER = `process.on("SIGTERM", () => {})
require("node:http").createServer((asked, answer) => {
  try { answer.end(require("node:fs").readFileSync("." + asked.url)) } catch { answer.writeHead(404).end() }
}).listen(Number(process.argv[2]), "127.0.0.1")
`

async function free(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((over) => probe.listen(0, "127.0.0.1", over))
  const { port } = probe.address() as { port: number }
  await new Promise((over) => probe.close(over))
  return port
}

function chrome({ bin, root }: Machine) {
  executable(join(bin, "google-chrome"), CHROME)
  const server = join(root, "server.cjs")
  writeFileSync(server, SERVER)
  return (port: number) => `${process.execPath} ${server} ${port} & wait`
}

function site(on: Machine) {
  const [workdir, folder] = [join(on.root, "site"), join(on.root, "shots")]
  mkdirSync(workdir)
  writeFileSync(join(workdir, "one"), "1")
  writeFileSync(join(workdir, "two"), "2")
  return { workdir, folder, side: "after" as const, log: join(on.root, "shots.log") }
}

test("the server is photographed, then killed with everything it started", async () => {
  const on = machine()
  const serve = chrome(on)
  const port = await free()
  const url = `http://127.0.0.1:${port}`
  const where = site(on)
  const taken = await shoot({ command: serve(port), url, pages: ["/one", "two"] }, where)
  expect(taken).toEqual({ files: [join(where.folder, "after-0.png"), join(where.folder, "after-1.png")], skipped: "" })
  expect(taken.files.map((file) => readFileSync(file, "utf8"))).toEqual(["1", "2"])
  expect(await answers(url)).toBe(false)
}, 30_000)

test("an address that already answers is never photographed", async () => {
  const on = machine()
  chrome(on)
  const busy = createServer((socket) => socket.destroy())
  await new Promise<void>((over) => busy.listen(0, "127.0.0.1", over))
  onTestFinished(() => void busy.close())
  const url = `http://127.0.0.1:${(busy.address() as { port: number }).port}`
  const taken = await shoot({ command: "touch started", url, pages: ["/"] }, site(on))
  expect(taken).toEqual({ files: [], skipped: `${url} already answers before the project is started` })
  expect(existsSync(join(on.root, "site", "started"))).toBe(false)
})

test("a server that stops at once, and a machine without Chrome, say so", async () => {
  const on = machine()
  const where = site(on)
  const setting = { command: "exit 3", url: `http://127.0.0.1:${await free()}`, pages: ["/"] }
  expect(await shoot(setting, where)).toEqual({ files: [], skipped: "no Chrome found" })
  chrome(on)
  expect(await shoot(setting, where)).toEqual({ files: [], skipped: "`exit 3` stopped with exit 3" })
})

test("the captures of a ticket are listed in page order", () => {
  const { state } = machine()
  const folder = previewsDir(state, "1234-5678")
  writePreviewPages(folder, ["/", "/settings"])
  for (const name of ["after-1", "before-1", "before-0", "after-0"]) writeFileSync(join(folder, `${name}.png`), "png")
  expect(previewShots(state, "12345678")).toEqual([
    { side: "before", page: "/", file: "before-0.png" },
    { side: "before", page: "/settings", file: "before-1.png" },
    { side: "after", page: "/", file: "after-0.png" },
    { side: "after", page: "/settings", file: "after-1.png" },
  ])
  expect(previewShots(state, "nothing")).toEqual([])
})

test("an interface ticket comes back with its pages before and after on the pull request", async () => {
  const at = bench({ play: coded() })
  const port = await free()
  const url = `http://127.0.0.1:${port}`
  at.run.settings.setPreview(at.site, "Site", { command: chrome(at.on)(port), url, pages: ["/new.txt"] })
  const ticket = at.ticket("Change the colour")
  expect(await pass(at.run)).toMatchObject([{ status: "done" }])
  expect(previewShots(at.on.state, ticket.id).map(({ page, side }) => [side, page])).toEqual([
    ["before", "/new.txt"],
    ["after", "/new.txt"],
  ])
  const shot = (name: string) => readFileSync(join(previewsDir(at.on.state, ticket.id), name), "utf8")
  expect([shot("before-0.png"), shot("after-0.png")]).toEqual(["HTTP 404", "ours\n"])
  expect(await answers(url)).toBe(false)
  expect(sh(at.clone, "worktree", "list").split("\n")).toHaveLength(1)
  const [name = ""] = sh(at.remote, "for-each-ref", "--format=%(refname)", "refs/ponos/previews").split("\n")
  const commit = sh(at.remote, "rev-parse", name)
  const [pull] = pulls(at)
  expect(pull?.comments).toHaveLength(1)
  expect(pull?.comments[0]).toContain(`/blob/${commit}/after-0.png?raw=true)`)
  expect(pull?.comments[0]).toContain("![before](https://github.com/")
}, 60_000)

test("a project that cannot be photographed goes to review all the same, and says why", async () => {
  const at = bench({ play: coded() })
  chrome(at.on)
  at.run.settings.setPreview(at.site, "Site", { command: "exit 3", url: `http://127.0.0.1:${await free()}`, pages: ["/"] })
  const ticket = at.ticket("Change the colour")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.comments(ticket)).toContain("stopped with exit 3")
  expect(previewShots(at.on.state, ticket.id)).toEqual([])
  expect(pulls(at)[0]?.comments).toEqual([])
}, 30_000)
