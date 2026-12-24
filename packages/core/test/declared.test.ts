/** The declarations of `test_planning.py`, `test_preview.py`, `test_diagnostic.py`, and the names of attachments. */

import { expect, test } from "vitest"

import {
  accepted,
  checkedAccess,
  DeclarationRefused,
  diagnosticAccess,
  plansFirst,
  planRule,
  previewSetting,
  safeName,
} from "../src/index.ts"

test("a plan rule keeps what it knows and ticks on either of its two words", () => {
  expect(planRule({ priority: 75, subtypes: ["feature", "nobody", "feature"] })).toEqual({ priority: 75, subtypes: ["feature"] })
  for (const nothing of [null, [], "x", { priority: 101 }, { priority: true, subtypes: "feature" }]) {
    expect(planRule(nothing)).toEqual({ priority: null, subtypes: [] })
  }
  const rule = planRule({ priority: 75, subtypes: ["feature"] })
  expect([plansFirst(rule, 75, ""), plansFirst(rule, 10, "feature"), plansFirst(rule, 74, "bug")]).toEqual([true, true, false])
  expect(plansFirst(planRule({}), 100, "")).toBe(false)
})

test("a preview needs a command and a web address", () => {
  const pages = ["/", " /a ", "", 3, "/b", "/c", "/d", "/e", "/f"]
  expect(previewSetting({ command: " make run ", url: "http://localhost:3000//", pages })).toEqual({
    command: "make run",
    url: "http://localhost:3000",
    pages: ["/", "/a", "/b", "/c", "/d", "/e"],
  })
  const none = { command: "", url: "", pages: ["/"] }
  for (const url of ["ftp://a", "http://", "http://:80", "localhost:3000", 3]) {
    expect(previewSetting({ command: "x", url })).toEqual(none)
  }
})

test("a diagnostic's accesses are read leniently and saved strictly", () => {
  const given = {
    mcp: "sentry, sentry\n$bad",
    hosts: [{ address: "root@a.dev:22", entry: "SSH_KEY", label: " the  prod " }, { address: "a b" }, "x"],
    urls: ["https://a.dev", "file:///etc"],
    ready: "yes",
  }
  expect(diagnosticAccess(given)).toEqual({
    mcp: ["sentry"],
    hosts: [{ address: "root@a.dev:22", entry: "SSH_KEY", label: "the prod" }],
    urls: ["https://a.dev"],
    ready: false,
  })
  const refused = [{ mcp: ["$bad"] }, { urls: ["ftp://a"] }, { hosts: "x" }, { hosts: [{ address: "a", entry: "1" }] }, { hosts: ["x"] }]
  for (const wrong of refused) expect(() => checkedAccess(wrong)).toThrow(DeclarationRefused)
  expect(checkedAccess({ ready: true })).toEqual({ mcp: [], hosts: [], urls: [], ready: true })
})

test("a file keeps a name that stays in its folder", () => {
  expect(["../../etc/passwd", "C:\\a\\été 1.PDF", "a$(b).png", "..", "", "a/."].map(safeName)).toEqual([
    "passwd",
    "été 1.PDF",
    "a-b-.png",
    "file",
    "file",
    "a",
  ])
  expect([accepted("a.PDF"), accepted("a.svg"), accepted("pdf"), accepted("a.constructor")]).toEqual([true, false, false, false])
})
