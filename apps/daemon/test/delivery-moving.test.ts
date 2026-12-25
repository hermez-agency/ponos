/** A conflict resolved on a base that keeps moving, or on files a build writes — `functional.py`. */

import { join } from "node:path"

import { describe, expect, test, vi } from "vitest"

import { deliver } from "../src/delivery/validated.ts"
import { OUTCOME } from "../src/session/outcome.ts"
import { BRANCH, branchOf, PULL, pull, scene, type Work } from "./delivery-support.ts"
import { executable, land, newTicket, reread, sh, write } from "./support.ts"

const carried = (workdir: string) => sh(workdir, "-c", "core.editor=true", "rebase", "--continue")
const settling =
  (text: string): Work =>
  ({ workdir }) => {
    write(workdir, { "app.txt": text })
    sh(workdir, "add", "-A")
    carried(workdir)
    return { cost: 0.5, summary: "both kept", answer: "Kept both.\n\nRESULT: ok — done" }
  }

test("a resolution the remote refuses is a failed push, and is not merged", async () => {
  const made = scene({ change: { "app.txt": "ours\n" }, run: { work: settling("theirs and ours\n") } })
  land(made.on, { "app.txt": "theirs\n" })
  executable(join(made.remote, "hooks", "pre-receive"), '#!/bin/sh\nread old new ref\ncase $ref in *-rebased-*) exit 0;; esac\necho "protected branch" >&2\nexit 1\n')
  await deliver(made.desk)
  expect(made.desk.stops).toMatchObject([{ code: "merge.push-refused" }])
  expect(sh(made.remote, "branch", "--list", `${BRANCH}-rebased-*`), "set aside, to be read").not.toBe("")
  expect(made.landed("app.txt")).toBe("theirs")
})

test("a base that moves under a resolution leaves the ticket validated, until it has moved too often", async () => {
  let round = 0
  const made = scene({ change: { "app.txt": "ours\n" }, given: { strict: true } })
  const { desk, github, on, ticket } = made
  land(on, { "app.txt": "theirs\n" })
  desk.runSession = (job) => Promise.resolve({ ...OUTCOME, ok: true, ...settling("both\n")(job, "resolve") })
  // Somebody else's work lands between the push of the resolution and its merge.
  const real = desk.github.gh.bind(desk.github)
  vi.spyOn(desk.github, "gh").mockImplementation((reference, args, options) => {
    if (args.includes("merge") && round < 9) land(on, { "other.txt": `${(round += 1)}\n` })
    return real(reference, args, options)
  })
  await deliver(desk)
  expect(reread(desk.board, ticket).status).toBe("validated")
  expect(desk.comments.join("\n")).toContain(desk.voice.say("base-moved-again"))
  for (let pass = 0; pass < 6 && desk.stops.length === 0; pass += 1) await deliver(desk)
  expect(desk.stops).toHaveLength(1)
  expect(github.read().pulls[PULL]?.state).toBe("OPEN")
  round = 9
  desk.set(ticket, { status: "validated", block: "" })
  desk.claimed.clear()
  await deliver(desk)
  expect(made.landed("app.txt")).toBe("both")
})

const RULES = 'generated = ["dist/**"]\nbuild = "mkdir -p dist && cat parts/*.txt > dist/bundle.js"\n'
const BUILT = { ".ponos.toml": RULES, "app.txt": "one\n", "parts/0.txt": "zero\n", "dist/bundle.js": "zero\n" }

describe("files a build writes", () => {
  const ours = { "parts/1.txt": "one\n", "dist/bundle.js": "zero\none\n" }
  const theirs = { "parts/2.txt": "two\n", "dist/bundle.js": "zero\ntwo\n" }

  test("in conflict alone, are rebuilt and merged without a session", async () => {
    const made = scene({ files: { ...BUILT, "CHANGELOG.md": "# Log\n\n- old\n" }, change: { ...ours, "CHANGELOG.md": "# Log\n\n- ours\n- old\n" } })
    land(made.on, { ...theirs, "CHANGELOG.md": "# Log\n\n- theirs\n- old\n" })
    expect(await deliver(made.desk)).toMatchObject([{ status: "done" }])
    expect(made.desk.sent).toEqual([])
    expect(made.landed("dist/bundle.js")).toBe("zero\none\ntwo")
    expect(made.landed("CHANGELOG.md")).toBe("# Log\n\n- theirs\n- ours\n- old")
  })

  test("beside a conflict in the code, are not the session's business, and are rebuilt after it", async () => {
    const made = scene({ files: BUILT, change: { ...ours, "app.txt": "ours\n" }, run: { work: settling("both\n") } })
    land(made.on, { ...theirs, "app.txt": "theirs\n" })
    expect(await deliver(made.desk)).toMatchObject([{ status: "done" }])
    const stopped = made.desk.sent[0]?.body.split("# What landed")[0] ?? ""
    expect(stopped).toContain("- `app.txt`")
    expect(stopped).not.toContain("- `dist/bundle.js`")
    expect(made.landed("dist/bundle.js")).toBe("zero\none\ntwo")
  })

  test("whose build fails stop the merge, and the branch is not moved", async () => {
    const failing = { ...BUILT, ".ponos.toml": 'generated = ["dist/**"]\nbuild = "echo broken >&2; exit 3"\n' }
    const made = scene({ files: failing, change: ours })
    const was = sh(made.remote, "rev-parse", BRANCH)
    land(made.on, theirs)
    await deliver(made.desk)
    expect(made.desk.stops).toHaveLength(1)
    expect(JSON.stringify(made.desk.stops)).toContain("broken")
    expect(sh(made.remote, "rev-parse", BRANCH)).toBe(was)
  })
})

test("three pull requests that conflict with one another land one after the other", async () => {
  const made = scene({ change: { "app.txt": "one\nfirst\n" } })
  const { clone, desk, github } = made
  const urls = [2, 3].map((number) => {
    const branch = `ticket/change-${number}`
    branchOf(clone, branch, { "app.txt": `one\nchange ${number}\n` })
    const url = `https://github.com/x/y/pull/${number}`
    github.change((hub) => void (hub.pulls[url] = pull(branch)))
    newTicket(desk.board, `Change ${number}`, { status: "validated", mission: "x", pull_request: url, kind: "code" })
    return url
  })
  let count = 0
  desk.runSession = (job) => {
    count += 1
    const before = sh(job.workdir, "show", "origin/main:app.txt")
    return Promise.resolve({ ...OUTCOME, ok: true, ...settling(`${before}\nresolved ${count}\n`)(job, "resolve") })
  }
  for (let pass = 0; pass < 3; pass += 1) await deliver(desk)
  const { pulls } = github.read()
  expect([PULL, ...urls].map((url) => pulls[url]?.state)).toEqual(["MERGED", "MERGED", "MERGED"])
  // Whichever went first, the two others were resolved on top of it, and nothing was lost.
  expect(made.landed("app.txt")).toMatch(/^one\n(first|change [23])\nresolved \d\nresolved \d$/)
})
