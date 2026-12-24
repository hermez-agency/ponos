/** What a session is told: the text the Python writes, to the character, and the cases of `test_prompt.py`. */

import { writeFileSync } from "node:fs"
import { join } from "node:path"

import type { ContextInput } from "@ponos/core"
import { expect, test } from "vitest"

import { fill, language, template, TemplateError } from "../src/prompts/fill.ts"
import * as frames from "../src/prompts/frames.ts"
import {
  heldBrowser,
  heldProfiles,
  heldSecrets,
  heldWorkers,
  kindSection,
  permissions,
  unheldProfiles,
} from "../src/prompts/held.ts"
import { carryOn, forkPrompt, redCi, reviewFix, reviewPrompt, writeUp } from "../src/prompts/reminders.ts"
import * as sections from "../src/prompts/sections.ts"
import { currentResult, followUp, messageIn, messagePrompt, ticketPrompt, type TicketTold } from "../src/prompts/ticket.ts"
import * as turns from "../src/prompts/turns.ts"
import type { Reading } from "../src/review.ts"
import { python } from "./python.ts"
import { machine } from "./support.ts"

type Asked = [name: string, given: unknown[], keywords?: Record<string, unknown>]

/** Each text of ours beside what is asked of the Python for it. */
function expectSame(pairs: readonly [ours: string, theirs: Asked][]): void {
  const theirs = python(
    "prompts",
    pairs.map(([, [name, given, keywords = {}]]) => [name, given, keywords]),
  ) as string[]
  for (const [index, [ours]] of pairs.entries()) expect(ours).toBe(theirs[index])
}

const PLAIN: TicketTold = {
  title: "Les {accolades}",
  body: 'Le gabarit `{title}` et {"a": 1} restent tels quels.\n',
  url: "u",
  repo: "/r",
  branch: "br",
  base: "main",
  context: { project: "Northwind" },
}
const PLAINLY = {
  project: "Northwind",
  title: PLAIN.title,
  body: PLAIN.body,
  repo: "/r",
  branch: "br",
  base: "main",
  url: "u",
}

const AROUND: ContextInput = {
  project: "Northwind",
  standing: " Je suis Camille. ",
  brief: "Le CSS avant le JS.",
  notes: ["Run the tests with TMPDIR."],
  memories: ["[person] Camille"],
  library: ["`logo.png` — the logo"],
  goal: { name: "Lancer la v1", brief: "Montrer.", criterion: "Dix clients", due: "2026-12-31" },
  agent: { name: "Dev front", brief: "Sobre." },
  comments: ["Camille: c'est pour quand ?", "you: demain"],
}
const AROUND_THEIRS = {
  context: " Je suis Camille. ",
  brief: "Le CSS avant le JS.",
  notes: ["Run the tests with TMPDIR."],
  memories: ["[person] Camille"],
  library: ["`logo.png` — the logo"],
  goal_name: "Lancer la v1",
  goal_brief: "Montrer.",
  goal_criterion: "Dix clients",
  goal_due: "2026-12-31",
  agent_name: "Dev front",
  agent_brief: "Sobre.",
  comments: ["Camille: c'est pour quand ?", "you: demain"],
}

test("every template is the Python's own", () => {
  const ours = Object.entries({ ...frames, ...sections, ...turns })
  expect(ours.length).toBeGreaterThan(25)
  const theirs = python(
    "constants",
    ours.map(([name]) => name),
  )
  expect(ours.map(([, text]) => text)).toEqual(theirs)
})

test("a ticket's prompt is the Python's, whatever the frame and what is given", () => {
  const rules = { allowed: ["relancer une CI", "  "], ask: ["toute dépense"], owners: ["zeta", "Alpha", "zeta", " "] }
  const kind = kindSection("external", "/home/x/northwind")
  const whole: TicketTold = {
    ...PLAIN,
    context: AROUND,
    language: "Write in French.",
    resumed: "\nAlready there.\n",
    kind,
    rules,
    secrets: ["STRIPE_KEY"],
    addresses: ["STRIPE_URL"],
    workers: 3,
  }
  const wholly = {
    ...PLAINLY,
    ...AROUND_THEIRS,
    ...rules,
    language: "Write in French.",
    resumed: "\nAlready there.\n",
    kind,
    secrets: ["STRIPE_KEY"],
    addresses: ["STRIPE_URL"],
    workers: 3,
  }
  const { DEFAULT, DOCUMENT, DELIVERY, RESOLVE } = frames
  expectSame([
    ...Object.entries({ DEFAULT, DOCUMENT, DELIVERY, RESOLVE }).flatMap(([name, frame]): [string, Asked][] => [
      [ticketPrompt(frame, PLAIN), ["build", [name], PLAINLY]],
      [ticketPrompt(frame, whole), ["build", [name], wholly]],
    ]),
    [ticketPrompt("Fais {title}.", whole), ["build", ["Fais {title}."], wholly]],
    [ticketPrompt("Fais {title}.", { ...PLAIN, signed: true }), ["build", ["Fais {title}."], { ...PLAINLY, attribution: true }]],
    [
      ticketPrompt(frames.DOCUMENT, { ...PLAIN, body: " \n", context: {} }),
      ["build", ["DOCUMENT"], { ...PLAINLY, project: "", body: " \n" }],
    ],
  ])
})

test("a conversation, and what a session is told on the way, are the Python's", () => {
  const told = { title: "Le header", body: "", url: "u", where: "/r", message: "  Et le mobile ?\n\nVoici. " }
  const { context, brief, agent_name, agent_brief, comments } = AROUND_THEIRS
  const thread = ["Camille: trop haut", "you: je regarde"]
  const french = "Write in French."
  const reading: Reading = {
    base: "main",
    diff: "+a\n",
    cut: true,
    most: 8,
    instructions: "",
    ci: { ran: false, why: "" },
    captures: ["/a.png"],
    model: "",
    effort: "",
    log: "",
  }
  const review = { title: "t", body: "b", base: "main", diff: "+a\n", instructions: "" }
  const red = { ok: false, code: 2, seconds: 61.4, tail: "one\ntwo\n" }
  expectSame([
    [
      messagePrompt(frames.CONVERSATION, { ...told, context: AROUND, thread, language: french }),
      [
        "conversation",
        ["CONVERSATION"],
        { ...told, project: "Northwind", thread, language: french, context, brief, agent_name, agent_brief, comments },
      ],
    ],
    [messagePrompt(frames.CONVERSATION, { ...told, context: {} }), ["conversation", ["CONVERSATION"], { ...told, project: "" }]],
    [followUp("Et sur Safari ?", french), ["follow_up", ["Et sur Safari ?", french]]],
    [carryOn(french), ["carry_on", [french]]],
    [carryOn(), ["carry_on", []]],
    [forkPrompt(" autrement ", french), ["fork", [" autrement ", french]]],
    [forkPrompt(), ["fork", []]],
    [writeUp("/tmp/x", french), ["write_up", ["/tmp/x", french]]],
    [writeUp(), ["write_up", []]],
    [redCi({ command: "make ci", output: "\n FAILED \n", attempt: 2, attempts: 3 }, french), ["local_ci", ["make ci", "\n FAILED \n", 2, 3, french]]],
    [redCi({ command: "make ci", output: " ", attempt: 1, attempts: 1 }), ["local_ci", ["make ci", " ", 1, 1]]],
    [currentResult(" Un post. ", 2), ["current_result", [" Un post. ", 2]]],
    [currentResult("  ", 1), ["current_result", ["  ", 1]]],
    [reviewFix(["`a.ts`: b", "c"], french), ["review_fix", [["`a.ts`: b", "c"], french]]],
    [
      reviewPrompt({ title: "t", body: "b" }, reading),
      ["review", [], { ...review, cut: true, captures: ["/a.png"], ci: { ran: null } }],
    ],
    ...[false, true].map((late): [string, Asked] => [
      reviewPrompt(
        { title: "t", body: "b" },
        { ...reading, cut: false, captures: [], ci: { ...red, ran: true, command: "make ci", timedOut: late } },
      ),
      ["review", [], { ...review, ci: { shown: "make ci", ran: { ...red, timed_out: late } } }],
    ]),
  ])
})

test("what a session holds is said as the Python says it", () => {
  const hermez = { name: "hermez", folder: "/p", identity: "la page Hermez" }
  const perso = { name: "perso", folder: "/q", identity: "" }
  const logins = { site: "https://Shop.example/login", other: "", bare: "example.org/x" }
  const kinds = ["code", "writing", "external", "publication", "diagnostic", ""] as const
  expectSame([
    [permissions(), ["permissions", []]],
    [heldSecrets([]), ["held_secrets", [[]]]],
    [heldSecrets(["A", "B"], ["A_URL"]), ["held_secrets", [["A", "B"], ["A_URL"]]]],
    [heldBrowser(logins), ["held_browser", [logins]]],
    [heldBrowser({}), ["held_browser", [{}]]],
    [heldProfiles([hermez, perso], [perso]), ["held_profiles", [[hermez, perso], [perso]]]],
    [heldProfiles([hermez], []), ["held_profiles", [[hermez], []]]],
    [unheldProfiles([hermez, perso], true), ["unheld_profiles", [[hermez, perso]], { container: true }]],
    [unheldProfiles([hermez], false), ["unheld_profiles", [[hermez]], { container: false }]],
    ...[0, 1, 3].map((count): [string, Asked] => [heldWorkers(count), ["held_workers", [count]]]),
    ...kinds.flatMap((kind): [string, Asked][] => [
      [kindSection(kind), ["kind", [kind]]],
      [kindSection(kind, "/r"), ["kind", [kind, "/r"]]],
    ]),
  ])
})

test("the message of a built conversation is what a resumed session is sent", () => {
  const told = { title: "t", body: "b", url: "u", where: "w", context: { project: "N" } }
  const message = "Et pour le mobile ?\n\nAvec une capture."
  expect(messageIn(messagePrompt(frames.CONVERSATION, { ...told, message }))).toBe(message)
  expect(messageIn("  Une ligne seule.  \n")).toBe("Une ligne seule.")
})

test("the secrets come last, whatever the template", () => {
  for (const frame of [frames.DEFAULT, frames.DOCUMENT, frames.RESOLVE, "{title}"]) {
    const text = ticketPrompt(frame, { ...PLAIN, secrets: ["STRIPE_KEY"], workers: 2 })
    expect(text.trimEnd().endsWith(heldSecrets(["STRIPE_KEY"]).trimEnd())).toBe(true)
  }
})

test("a prompt file of your own is read as written, and one that is not there is said", () => {
  const { root } = machine()
  writeFileSync(join(root, "prompt.md"), "Fais {title}, en français.\n")
  expect(template("", "fallback")).toBe("fallback")
  expect(template("~/prompt.md", "")).toBe("Fais {title}, en français.\n")
  expect(() => template(join(root, "nowhere.md"), "")).toThrow(join(root, "nowhere.md"))
})

test("a template is filled as Python fills one", () => {
  expect(fill("{{a}} {b} {c}", { b: "{c}", c: 2 })).toBe("{a} {c} 2")
  for (const wrong of ["{nobody}", "a } b", "a { b", "{toString}"]) expect(() => fill(wrong, {})).toThrow(TemplateError)
  expect([language(" "), language(" Write. ")]).toEqual(["", "\nWrite.\n"])
})
