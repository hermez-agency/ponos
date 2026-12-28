/** What a session is told, to the character. */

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
import { currentResult, followUp, messageIn, messagePrompt, ticketPrompt, type TicketTold } from "../src/prompts/ticket.ts"
import type { Reading } from "../src/review.ts"
import { machine } from "./support.ts"

const PLAIN: TicketTold = {
  title: "Les {accolades}",
  body: 'Le gabarit `{title}` et {"a": 1} restent tels quels.\n',
  url: "u",
  repo: "/r",
  branch: "br",
  base: "main",
  context: { project: "Northwind" },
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
test("a ticket's prompt, whatever the frame and what is given", () => {
  const whole: TicketTold = {
    ...PLAIN,
    context: AROUND,
    language: "Write in French.",
    resumed: "\nAlready there.\n",
    kind: kindSection("external", "/home/x/northwind"),
    rules: { allowed: ["relancer une CI", "  "], ask: ["toute dépense"], owners: ["zeta", "Alpha", "zeta", " "] },
    secrets: ["STRIPE_KEY"],
    addresses: ["STRIPE_URL"],
    workers: 3,
  }
  const { DEFAULT, DOCUMENT, DELIVERY, RESOLVE } = frames
  for (const [name, frame] of Object.entries({ DEFAULT, DOCUMENT, DELIVERY, RESOLVE })) {
    expect(ticketPrompt(frame, PLAIN)).toMatchSnapshot(name)
    expect(ticketPrompt(frame, whole)).toMatchSnapshot(`${name}, with everything`)
  }
  expect(ticketPrompt("Fais {title}.", whole)).toMatchSnapshot("a template of one's own")
  expect(ticketPrompt("Fais {title}.", { ...PLAIN, signed: true })).toMatchSnapshot("signed")
  expect(ticketPrompt(frames.DOCUMENT, { ...PLAIN, body: " \n", context: {} })).toMatchSnapshot("a title alone")
})

test("a conversation, and what a session is told on the way", () => {
  const told = { title: "Le header", body: "", url: "u", where: "/r", message: "  Et le mobile ?\n\nVoici. " }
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
  const red = { ok: false, code: 2, seconds: 61.4, tail: "one\ntwo\n", ran: true as const, command: "make ci" }
  expect([
    messagePrompt(frames.CONVERSATION, { ...told, context: AROUND, thread, language: french }),
    messagePrompt(frames.CONVERSATION, { ...told, context: {} }),
    followUp("Et sur Safari ?", french),
    carryOn(french),
    carryOn(),
    forkPrompt(" autrement ", french),
    forkPrompt(),
    writeUp("/tmp/x", french),
    writeUp(),
    redCi({ command: "make ci", output: "\n FAILED \n", attempt: 2, attempts: 3 }, french),
    redCi({ command: "make ci", output: " ", attempt: 1, attempts: 1 }),
    currentResult(" Un post. ", 2),
    currentResult("  ", 1),
    reviewFix(["`a.ts`: b", "c"], french),
    reviewPrompt({ title: "t", body: "b" }, reading),
    ...[false, true].map((timedOut) =>
      reviewPrompt({ title: "t", body: "b" }, { ...reading, cut: false, captures: [], ci: { ...red, timedOut } }),
    ),
  ]).toMatchSnapshot()
})

test("what a session holds is said", () => {
  const hermez = { name: "hermez", folder: "/p", identity: "la page Hermez" }
  const perso = { name: "perso", folder: "/q", identity: "" }
  const kinds = ["code", "writing", "external", "publication", "diagnostic", ""] as const
  expect([
    permissions(),
    heldSecrets([]),
    heldSecrets(["A", "B"], ["A_URL"]),
    heldBrowser({ site: "https://Shop.example/login", other: "", bare: "example.org/x" }),
    heldBrowser({}),
    heldProfiles([hermez, perso], [perso]),
    heldProfiles([hermez], []),
    unheldProfiles([hermez, perso], true),
    unheldProfiles([hermez], false),
    ...[0, 1, 3].map((count) => heldWorkers(count)),
    ...kinds.flatMap((kind) => [kindSection(kind), kindSection(kind, "/r")]),
  ]).toMatchSnapshot()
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

test("a template is filled", () => {
  expect(fill("{{a}} {b} {c}", { b: "{c}", c: 2 })).toBe("{a} {c} 2")
  for (const wrong of ["{nobody}", "a } b", "a { b", "{toString}"]) expect(() => fill(wrong, {})).toThrow(TemplateError)
  expect([language(" "), language(" Write. ")]).toEqual(["", "\nWrite.\n"])
})
