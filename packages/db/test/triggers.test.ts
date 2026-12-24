/** `test_web_hooks.py`: a template filled, a key kept, an event counted once. The route is in the console's contract. */

import { expect, test } from "vitest"

import {
  acceptsEvent,
  claimEvent,
  createTrigger,
  eventName,
  type Hook,
  hookOf,
  listTriggers,
  maskedPath,
  purgeEvents,
  renderTemplate,
  revokeTrigger,
  settleEvent,
  tidyBrief,
} from "../src/index.ts"
import { board } from "./support.ts"

const RUN = { id: 7, run_attempt: 1, conclusion: "failure", head_branch: "main" }
const FAILED = { action: "completed", repository: { default_branch: "main" }, workflow_run: RUN }

test("a template takes its values from the JSON and leaves the rest empty", () => {
  expect(renderTemplate("{{ event.a.b }} / {{ c }}", { a: { b: "x" }, c: 3 })).toBe("x / 3")
  expect(renderTemplate("[{{ event.nope }}]", {})).toBe("[]")
  expect(renderTemplate("{{ event.a.0.n | event.b }}", { a: [{ n: "first" }] })).toBe("first")
  expect(renderTemplate("{{ event.a | event.b }}", { b: "fallback" })).toBe("fallback")
  expect(renderTemplate("{{ event.constructor.name }}", {}), "only what was sent").toBe("")
  // What the JSON holds is never read as a template.
  expect(renderTemplate("{{ event.a }}", { a: "{{ event.b }}", b: "no" })).toBe("{{ event.b }}")
  expect(tidyBrief("- Lien : \n- Où : ici\n\n\n\nfin")).toBe("- Où : ici\n\nfin")
})

test("the presets keep only the events they are made for", () => {
  const issue = { action: "created", data: { issue: { id: "1" } } }
  expect(acceptsEvent("sentry", issue)).toBe(true)
  expect(acceptsEvent("sentry", { ...issue, action: "resolved" })).toBe(false)
  expect(acceptsEvent("github", FAILED)).toBe(true)
  expect(acceptsEvent("github", { zen: "ping" })).toBe(false)
  expect(acceptsEvent("github", { ...FAILED, workflow_run: { ...RUN, head_branch: "feature" } })).toBe(false)
  expect(acceptsEvent("github", { ...FAILED, workflow_run: { ...RUN, conclusion: "success" } })).toBe(false)
})

test("a key is kept as its digest, and a revoked one is found no more", () => {
  const on = board()
  const { hook, key } = createTrigger(on, { name: "Sentry", preset: "sentry", project: "p1" })
  expect(hook).toMatchObject({ status: "draft", kind: "code", per_hour: 10 })
  expect(hookOf(on, key)?.id).toBe(hook.id)
  expect(hookOf(on, "x".repeat(32))).toBeNull()
  expect(JSON.stringify(on.client.prepare("SELECT * FROM hooks").all())).not.toContain(key)
  expect(maskedPath(`/api/hooks/${key}`)).toBe("/api/hooks/…")
  expect(revokeTrigger(on, hook.id)).toBe(true)
  expect(revokeTrigger(on, hook.id)).toBe(false)
  expect(hookOf(on, key)).toBeNull()
  expect(listTriggers(on).map(({ revoked }) => revoked)).toEqual([true])
  for (const bad of [{ name: "" }, { name: "x", preset: "nope" }, { name: "x", status: "done" }]) {
    expect(() => createTrigger(on, bad), JSON.stringify(bad)).toThrow()
  }
})

function made(values: object): { on: ReturnType<typeof board>; hook: Hook } {
  const on = board()
  const hook = hookOf(on, createTrigger(on, { name: "CI", project: "p1", ...values }).key)
  if (!hook) throw new Error("the key just given answers")
  return { on, hook }
}

test("a key makes no more tickets than its ceiling an hour, and an event only one", () => {
  const { on, hook } = made({ per_hour: 2 })
  const now = new Date("2026-12-01T12:00:00Z")
  const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
  expect(claimEvent(on, hook, "1", now)).toEqual({ state: "new" })
  settleEvent(on, hook, "1", "t1")
  expect(claimEvent(on, hook, "1", now)).toEqual({ state: "duplicate", ticket: "t1" })
  expect(claimEvent(on, hook, "2", later(10))).toEqual({ state: "new" })
  // The refused one is not written down: it passes once there is room.
  const refused = claimEvent(on, hook, "3", later(20))
  expect(refused.state).toBe("limited")
  expect(claimEvent(on, hook, "3", later(61))).toEqual({ state: "new" })
  // An event whose ticket could not be made is let go of: its sender may try again.
  settleEvent(on, hook, "3", "")
  expect(claimEvent(on, hook, "3", later(61))).toEqual({ state: "new" })
  purgeEvents(on, later(31 * 24 * 60))
  expect(claimEvent(on, hook, "1", later(31 * 24 * 60))).toEqual({ state: "new" })
})

test("an event is named by what its tool says, or by its digest", () => {
  const { hook } = made({ preset: "github" })
  expect(eventName(hook, FAILED, "")).toBe("7#1")
  const { hook: plain } = made({})
  expect(eventName(plain, { title: "Disque plein" }, "raw")).toMatch(/^sha256:[0-9a-f]{64}$/)
})
