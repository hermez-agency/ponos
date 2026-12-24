import { existsSync } from "node:fs"
import { join } from "node:path"

import { type Kind, PROJECTLESS_ID } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import { chosenRun, commentTicket, RUNNER_NAME, schema, StoreError, type TicketRecord, updateTicket } from "@ponos/db"
import { describe, expect, it, vi } from "vitest"

import { prepare } from "../src/preparation.ts"
import type { PreparedJob } from "../src/preparation/desk.ts"
import { settleModel } from "../src/preparation/model.ts"
import { NoRepository } from "../src/projects.ts"
import { nowSeconds } from "../src/reports/time.ts"
import { fakeClaude, type Play, SESSION } from "./fake-claude.ts"
import { commentsOn, type Given, open, ready, running, type Running } from "./run-support.ts"
import { machine, repository, reread } from "./support.ts"

const BODY = "It costs 12 % of a core for nothing."
/** Any project with a repository: the resolver of `running` finds the clone of the case. */
const PROJECT = "a".repeat(32)

type Values = Partial<TicketRecord>

interface Scene extends Given {
  answer?: string | Play | null
  mission?: string
  /** Settings the file does not carry. */
  runner?: Partial<Config["runner"]>
}

/**
 * A ticket on a clone of the case's own, whose type, sub-type and model are settled unless
 * the case empties them. `answer` is what a short session says; null, no `claude` at all.
 */
function scene(values: Values = {}, { answer = null, mission = BODY, runner = {}, ...given }: Scene = {}) {
  const on = machine()
  repository(on)
  const claude = answer === null ? null : fakeClaude(on, typeof answer === "string" ? { answer } : answer)
  const desk = running(on, given)
  desk.config = { ...desk.config, runner: { ...desk.config.runner, ...runner } }
  const settled = { project: PROJECT, kind: "code", subtype: "Bug", model: "opus", ...values }
  const { title = "Drop the shader", ...rest } = settled
  const ticket = ready(desk, title, mission, rest)
  const asked = () => (claude && existsSync(join(on.root, "seen.jsonl")) ? claude.seen().map(({ prompt }) => prompt) : [])
  return { on, desk, ticket, claude, asked, now: () => reread(desk.board, ticket), take: () => prepare(desk, ticket) }
}

const prepared = (job: PreparedJob | null): PreparedJob => {
  if (!job) throw new Error("the ticket was not prepared")
  return job
}

/** The board refuses to write that column. */
function refusing(desk: Running, column: string): void {
  const change = desk.ledger.change.bind(desk.ledger)
  vi.spyOn(desk.ledger, "change").mockImplementation((id, values) => {
    if (Object.hasOwn(values, column)) throw new StoreError(`${column} is locked`)
    change(id, values)
  })
}

const guess = (given: Record<string, string>): string =>
  JSON.stringify({ reason: "It says so.", confidence: "high", alternative: "", ...given })

describe("the claim", () => {
  it("takes a ready ticket, its session already on it", async () => {
    const { on, desk, take, now, ticket } = scene()
    const job = prepared(await take())
    expect(job).toMatchObject({ base: "main", resume: false, fork: null, planning: "", chosen: false, body: BODY })
    expect(job.branch).toMatch(/^ticket\/drop-the-shader-/)
    expect(job.workdir).toContain(join(on.state, "worktrees", "clone-"))
    expect(now()).toMatchObject({ status: "progress", agent: "ponos@here", session: expect.stringContaining(job.session) })
    expect(commentsOn(desk, ticket)).toEqual([])
  })

  it("does not run a ticket that left ready while it was being prepared", async () => {
    const { desk, ticket, now, take, asked } = scene({ title: "" }, { answer: "Repair the banner", mission: "The banner stays blank." })
    const change = desk.ledger.change.bind(desk.ledger)
    vi.spyOn(desk.ledger, "change").mockImplementation((id, values) => {
      change(id, values)
      if (Object.hasOwn(values, "title")) updateTicket(desk.board, id, { status: "cancelled" })
    })
    expect(await take()).toBeNull()
    expect(asked()).toHaveLength(1)
    expect(now()).toMatchObject({ status: "cancelled", agent: "", block: "" })
    expect([commentsOn(desk, ticket), desk.rung]).toEqual([[], []])
  })

  it("carries on the session a spent window stopped, rather than starting over", async () => {
    const { take, now } = scene({ waiting: true, session: SESSION })
    expect(prepared(await take())).toMatchObject({ session: SESSION, resume: true, fork: null })
    expect(now().waiting).toBe(false)
  })

  it("starts nothing and writes nothing in a dry run", async () => {
    const { desk, take, now, asked } = scene(
      { title: "", kind: "", subtype: "", model: "" },
      { dryRun: true, answer: "Repair the banner", secondAttempt: () => "its twin" },
    )
    const before = now()
    expect(await take()).toMatchObject({ kind: "", subtype: "" })
    expect([asked(), now()]).toEqual([[], before])
    expect(desk.resolved).toEqual([[PROJECT, false]])
    expect(desk.said.join()).toContain("it would be classified before it runs")
    expect(desk.said.join()).not.toContain("its twin")
  })

  it("queues the second attempt of a ticket once it is claimed", async () => {
    const { desk, take } = scene({}, { secondAttempt: () => "its twin" })
    prepared(await take())
    expect(desk.said.at(-1)).toContain("second attempt queued as “its twin”")
  })
})

const unfound = () => Promise.reject(new NoRepository("no path for project p-runner on this machine"))

describe("a ticket that cannot be used", () => {
  it("is blocked before anything is read when nobody can find its project", async () => {
    const { desk, ticket, now, take, asked } = scene({ title: "" }, { answer: "x", resolver: { declares: () => true, resolve: unfound } })
    expect(await take()).toBeNull()
    expect(asked()).toEqual([])
    expect(now()).toMatchObject({ status: "blocked", block: "project.no-repo", session: "" })
    expect(commentsOn(desk, ticket)[0]).toContain("p-runner")
  })

  it("fails when the board will not hand over its body", async () => {
    const { desk, now, take } = scene()
    vi.spyOn(desk.ledger, "text").mockImplementation(() => {
      throw new StoreError("the disk went away")
    })
    expect(await take()).toBeNull()
    expect(now().block).toBe("board.read-failed")
    // A board that hiccups is a failure, not a question.
    expect(desk.rung).toEqual(["failed"])
  })

  it("is asked about when it has neither a title nor content", async () => {
    const { now, take, asked } = scene({ title: "" }, { answer: "Made up", mission: "## What to do\n## How we will know\n" })
    expect(await take()).toBeNull()
    expect(asked()).toEqual([])
    expect(now()).toMatchObject({ title: "", status: "blocked", block: "ticket.empty" })
  })

  it("is blocked on credentials when its model needs a key there is not", async () => {
    const { desk, ticket, now, take } = scene({ model: "openai/gpt-5" })
    expect(await take()).toBeNull()
    expect(now()).toMatchObject({ status: "blocked", block: "access.credentials", session: "" })
    expect(commentsOn(desk, ticket)[0]).toContain("openai/gpt-5")
  })
})

describe("the name of a nameless ticket", () => {
  const nameless = { title: "" }

  it("comes from what it says, before the branch is drawn", async () => {
    const { desk, now, take, asked, ticket } = scene(nameless, { answer: "Repair the blank banner", mission: "The banner stays blank." })
    const job = prepared(await take())
    expect(asked()[0]).toContain("The banner stays blank.")
    expect([now().title, ticket.title]).toEqual(["Repair the blank banner", "Repair the blank banner"])
    expect(job.branch).toMatch(/^ticket\/repair-the-blank-banner-/)
    // Paid like any other session, before the ticket has even started.
    expect(desk.spending.today()).toBe(0.25)
  })

  it("costs nothing when it has one", async () => {
    const { take, now, asked } = scene({}, { answer: "Nobody asked for that" })
    await take()
    expect([asked(), now().title]).toEqual([[], "Drop the shader"])
  })

  it("falls back on the first line that says something", async () => {
    const mission = "## What to do\nDrop the shader of the console's banner, which costs 12 % of a core for nothing."
    const { desk, now, take } = scene(nameless, { mission })
    expect(prepared(await take()).branch).toMatch(/^ticket\/drop-the-shader-of/)
    expect(now().title).toMatch(/^Drop the shader of the console's banner.*…$/)
    expect(desk.said.join()).toContain("could not be named by a session")
  })

  it("is not kept when the board refuses it, and the ticket still runs", async () => {
    const { desk, ticket, take } = scene(nameless, { answer: "Repair the blank banner" })
    refusing(desk, "title")
    expect(prepared(await take()).branch).toMatch(/^ticket\/untitled-ticket-/)
    expect(ticket.title).toBe("")
  })
})

const found = (said: { note?: string; cloned?: string }): Given => {
  const project = { name: "ponos", path: null, page_id: PROJECT, github: "", brief: "", note: "", cloned: "", ...said }
  return { resolver: { declares: () => true, resolve: () => Promise.resolve(project) } }
}

describe("what the project has to say", () => {
  it("is a note of the ticket's report", async () => {
    const note = "Repository found by its origin remote, but the project's Path property is wrong."
    expect(prepared(await scene({}, found({ note })).take()).notes).toEqual([note])
    const cloned = "`x/site` was nowhere under ~/workspace — cloned into /repo."
    expect(prepared(await scene({}, found({ cloned })).take()).notes).toEqual([cloned])
  })

  it("fetches a repository only for a ticket about to run", async () => {
    const { desk, take } = scene()
    await take()
    expect(desk.resolved).toEqual([[PROJECT, true]])
  })
})

describe("the model", () => {
  const free = { model: "" }

  it("is chosen, written on the ticket and explained when nobody wrote one", async () => {
    const { desk, ticket, now, take } = scene(
      { ...free, title: "Retirer un paragraphe des Réglages", subtype: "" },
      { text: '[runner]\nlanguage = "fr"\n', runner: { classify: false }, mission: "Le texte sous le titre." },
    )
    expect(prepared(await take())).toMatchObject({ model: "haiku", chosen: true, escalated: false })
    expect(now().model).toBe("haiku")
    expect(commentsOn(desk, ticket)).toEqual([
      "🧠 Modèle choisi automatiquement — haiku\nTicket Code, petite modification ciblée (retirer).",
    ])
  })

  it("is taken as written when somebody wrote it, and left to the configuration when told so", async () => {
    const theirs = scene()
    expect(prepared(await theirs.take())).toMatchObject({ model: "opus", chosen: false })
    const off = scene(free, { runner: { auto_model: false } })
    expect(prepared(await off.take())).toMatchObject({ model: "", chosen: false })
    expect([commentsOn(theirs.desk, theirs.ticket), commentsOn(off.desk, off.ticket)]).toEqual([[], []])
  })

  /** The same ticket, back in ready after a run the runner chose `model` for came to `status`. */
  const after = async (model: string, status: string, column: string, escalated = false) => {
    const one = scene({ ...free, title: "Remove a paragraph" })
    const { run } = open(one.desk, one.ticket)
    run.end(status)
    one.desk.board.write((orm) => orm.update(schema.runs).set({ model, chosen: true, escalated }).run())
    updateTicket(one.desk.board, one.ticket.id, { model: column })
    one.ticket.model = column
    return { ...one, job: prepared(await one.take()) }
  }

  it("climbs one level after a run it was chosen for failed, once", async () => {
    const first = await after("haiku", "failed", "haiku")
    expect(first.job).toMatchObject({ model: "sonnet", chosen: true, escalated: true })
    expect(first.now().model).toBe("sonnet")
    expect(commentsOn(first.desk, first.ticket)[0]).toContain("one level up after a failed run on haiku")
    expect(chosenRun(first.desk.board, first.ticket.id)?.model).toBe("haiku")
    // Another model there is somebody's.
    expect((await after("haiku", "failed", "opus")).job).toMatchObject({ model: "opus", chosen: false })
  })

  it("carries a run it began on Fable on Opus", async () => {
    expect((await after("fable", "failed", "", true)).job.model).toBe("opus")
    expect((await after("fable", "waiting", "")).job.model).toBe("opus")
  })

  it("runs on Fable only when the ticket says so", async () => {
    const { desk, take } = scene({ model: "fable" })
    const job = prepared(await take())
    expect(job).toMatchObject({ model: "fable", chosen: false, notes: [desk.voice.say("fable-by-hand")] })
    const agents = { ...job, model: "", notes: [], agent: { ...job.agent, model: "fable" } }
    expect(settleModel(desk, agents)).toBe(true)
    expect(agents).toMatchObject({ model: "opus", notes: [desk.voice.say("fable-refused")] })
  })

  it("is run on and explained even when the board refuses it", async () => {
    const { desk, ticket, take } = scene(free)
    refusing(desk, "model")
    const job = prepared(await take())
    expect(job.chosen).toBe(true)
    expect(desk.said.join()).toContain("the model could not be written")
    expect(commentsOn(desk, ticket)[0]).toContain(job.model)
  })
})

describe("the type", () => {
  const untyped = { kind: "", title: "Announce v2" }
  const mission = "Post the announcement of v2 on LinkedIn."

  it("is read by a short session, written on the ticket and explained", async () => {
    const { on, desk, ticket, now, take, asked } = scene(untyped, { answer: guess({ type: "writing", reason: "It asks for a text." }), mission })
    const job = prepared(await take())
    expect(asked()).toHaveLength(1)
    expect(asked()[0]).toContain("say what kind of ticket it is")
    expect(now().kind).toBe("writing")
    expect(commentsOn(desk, ticket)[0]).toMatch(/^🏷️.*\n.*It asks for a text\./s)
    // A text is not worked in the repository, only allowed to read it.
    expect(job).toMatchObject({ kind: "writing", branch: "", reference: join(on.root, "clone"), project: { path: null } })
    expect(desk.spending.today()).toBe(0.25)
  })

  it("is left alone when somebody chose it, and when nobody classifies", async () => {
    const chosen = scene({}, { answer: guess({ type: "publication" }) })
    expect(prepared(await chosen.take()).kind).toBe("code")
    const off = scene({ kind: "", subtype: "" }, { answer: guess({ type: "publication" }), runner: { classify: false } })
    expect(prepared(await off.take())).toMatchObject({ kind: "", subtype: "" })
    expect([chosen.asked(), off.asked()]).toEqual([[], []])
  })

  it("blocks the ticket with the question when it is not sure, and writes no type", async () => {
    const doubts: (string | null)[] = [
      guess({ type: "writing", alternative: "publication", reason: "Write, or publish?" }),
      guess({ type: "code", confidence: "low" }),
      null,
    ]
    const said: string[] = []
    for (const answer of doubts) {
      const { desk, ticket, now, take } = scene(untyped, { answer, mission })
      expect(await take()).toBeNull()
      expect(now()).toMatchObject({ kind: "", status: "blocked", block: "ticket.kind-unsure", session: "" })
      said.push(...commentsOn(desk, ticket))
    }
    expect(said[0]).toContain("Rédaction or Publication?")
    expect(said[0]).toContain("Write, or publish?")
    expect(said[0]).toContain("I would take Publication")
  })

  it("says a ticket settled off code was", async () => {
    const answer = guess({ type: "code", confidence: "low", alternative: "external" })
    const { desk, ticket, now, take } = scene(untyped, { answer, mission: "Vérifie que la prod répond, ne code rien." })
    expect(prepared(await take())).toMatchObject({ kind: "external", project: { path: null } })
    expect(now().kind).toBe("external")
    expect(commentsOn(desk, ticket)[0]).toMatch(/Code.*commit/s)
  })

  it("is run as classified even when the board refuses to keep it", async () => {
    const { desk, ticket, now, take } = scene(untyped, { answer: guess({ type: "writing", reason: "A text." }) })
    refusing(desk, "kind")
    expect(prepared(await take()).kind).toBe("writing")
    expect(now().kind).toBe("")
    expect(commentsOn(desk, ticket)[0]).toContain("A text.")
  })

  it("leaves the ticket in ready when the credits ran out before it could be read", async () => {
    const limit = `Claude AI usage limit reached|${Math.floor(nowSeconds()) + 3600}`
    const events = [{ type: "result", subtype: "success", is_error: true, result: limit, session_id: SESSION }]
    const { desk, now, take } = scene(untyped, { answer: { events, code: 1 } })
    expect(await take()).toBeNull()
    expect(now()).toMatchObject({ status: "ready", kind: "", block: "" })
    expect(desk.waits.held("spent")).toBeGreaterThan(nowSeconds())
  })

  /** The ticket stopped on its type, answered on its page, and taken again. */
  const answered = async (answers: string[], then: string) => {
    const hesitant = guess({ type: "writing", alternative: "external", reason: "Write, or act?" })
    const one = scene({ ...untyped, model: "opus" }, { answer: hesitant, mission })
    expect(await one.take()).toBeNull()
    for (const text of answers) commentTicket(one.desk.board, one.ticket.id, text, { author: "you" })
    updateTicket(one.desk.board, one.ticket.id, { status: "ready" })
    one.claude?.play({ answer: then })
    const job = await prepare(one.desk, one.now())
    return { ...one, job, sessions: one.asked().length - 1 }
  }

  it.each([
    [["action externe"]],
    [["Répondu depuis la console.\nDécision : réponse à la question.\naction externe"]],
    [["Répondu depuis la console.\nDécision : option 2, « Action externe ».\nOption 2 : Action externe."]],
    [["2"]],
    [["readction", "Décision : réponse à la question. action externe"]],
  ])("is the one answered on the ticket, rather than asked again: %j", async (answers) => {
    const { job, now, sessions } = await answered(answers, guess({ type: "writing", confidence: "low" }))
    expect([sessions, now().kind, job?.kind]).toEqual([0, "external", "external"])
  })

  it.each(["je ne sais pas", "rédaction ou action externe, je ne sais pas"])(
    "is classified as before when the answer names none, or two: %s",
    async (text) => {
      const { job, sessions } = await answered([text], guess({ type: "writing" }))
      expect([sessions, job?.kind]).toEqual([1, "writing"])
    },
  )

  it("takes the browser profile nobody took with the place, or waits for it", async () => {
    let busy = ["default"]
    const asked: Kind[] = []
    const takeProfiles = (_: TicketRecord, kind: Kind) => {
      asked.push(kind)
      return busy
    }
    const { desk, now, take } = scene(untyped, { answer: guess({ type: "external" }), takeProfiles })
    expect(await take()).toBeNull()
    expect(now()).toMatchObject({ status: "ready", session: "" })
    expect(desk.said.join()).toContain("its browser profile default is in use")
    busy = []
    expect(prepared(await take()).kind).toBe("external")
    expect(asked).toEqual(["external", "external"])
  })
})

describe("the sub-type", () => {
  const unsaid = { subtype: "", title: "The Send button no longer answers" }

  it("is the title's prefix, for nothing", async () => {
    const { now, take, asked } = scene({ ...unsaid, title: "[Bug] The button" }, { answer: guess({ subtype: "feature" }) })
    expect(prepared(await take()).subtype).toBe("bug")
    expect([asked(), now().subtype]).toEqual([[], "Bug"])
  })

  it("is deduced by a short session, and said in the report", async () => {
    const { desk, now, take, asked } = scene(unsaid, { answer: guess({ subtype: "bug", reason: "It stopped working." }) })
    const job = prepared(await take())
    expect(asked()).toHaveLength(1)
    expect(asked()[0]).toContain("what kind of change it is")
    expect([job.subtype, now().subtype]).toEqual(["bug", "Bug"])
    expect(job.notes.join()).toContain("It stopped working.")
    expect(desk.spending.today()).toBe(0.25)
  })

  it("comes with the type when neither is known, in one session", async () => {
    const answer = guess({ type: "code", subtype: "perf", subtype_confidence: "medium" })
    const { now, take, asked } = scene({ ...unsaid, kind: "" }, { answer })
    expect(prepared(await take())).toMatchObject({ kind: "code", subtype: "perf" })
    expect([asked().length, now().subtype]).toEqual([1, "Perf"])
  })

  it("is an improvement when in doubt, which the report says", async () => {
    const doubt = scene(unsaid, { answer: guess({ subtype: "bug", confidence: "low" }) })
    const job = prepared(await doubt.take())
    expect([job.subtype, doubt.now().subtype]).toEqual(["improvement", "Amélioration"])
    expect(job.notes.join()).toMatch(/Amélioration/)
    // No answer at all is not a doubt worth keeping: asked again next time.
    const silent = scene(unsaid)
    expect(prepared(await silent.take())).toMatchObject({ subtype: "improvement", notes: [expect.any(String)] })
    expect(silent.now().subtype).toBe("")
  })

  it("is never written over, nor read on another type", async () => {
    const theirs = scene({ title: "[Bug] The README", subtype: "Docs" }, { answer: guess({ subtype: "bug" }) })
    expect(prepared(await theirs.take()).subtype).toBe("docs")
    const unknown = scene({ subtype: "Spike" }, { answer: guess({ subtype: "bug" }) })
    expect(prepared(await unknown.take()).subtype).toBe("")
    const text = scene({ ...unsaid, title: "[Bug] Announce v2", kind: "writing" }, { answer: "{}" })
    expect(prepared(await text.take()).subtype).toBe("")
    expect([theirs, unknown, text].map((one) => [one.asked(), one.now().subtype])).toEqual([[[], "Docs"], [[], "Spike"], [[], ""]])
  })

  it("holds even when the board refuses it", async () => {
    const { desk, now, take } = scene({ ...unsaid, title: "[Bug] The button" })
    refusing(desk, "subtype")
    expect(prepared(await take()).subtype).toBe("bug")
    expect(now().subtype).toBe("")
  })
})

const two = (values: Values = {}) => {
  const one = scene({ project: PROJECTLESS_ID, ...values })
  const site = one.desk.ledger.create("projects", "Site")
  const shop = one.desk.ledger.create("projects", "Boutique")
  return { ...one, site, shop }
}

describe("a ticket without a project", () => {
  it("runs in an empty folder, and nothing is looked for", async () => {
    for (const project of ["", PROJECTLESS_ID]) {
      const { on, desk, take } = scene({ project, kind: "writing", subtype: "" })
      const job = prepared(await take())
      expect(job).toMatchObject({ branch: "", project: { name: "", path: null } })
      expect(job.workdir).toContain(join(on.state, "scratch"))
      expect(desk.resolved).toEqual([])
    }
  })

  it("asks which repository a code ticket is about, rather than guess", async () => {
    const { desk, ticket, now, take } = two()
    expect(await take()).toBeNull()
    expect(now()).toMatchObject({ status: "blocked", block: "project.which-repo" })
    expect(commentsOn(desk, ticket)[0]).toContain("1. Boutique · 2. Site")
  })

  it("works in the one answered, written on the ticket", async () => {
    const { desk, ticket, now, take, site } = two()
    await take()
    commentTicket(desk.board, ticket.id, "2", { author: "you" })
    updateTicket(desk.board, ticket.id, { status: "ready" })
    const job = prepared(await prepare(desk, now()))
    expect(job.project.page_id).toBe(site)
    expect(now()).toMatchObject({ project: site, status: "progress" })
  })
})

/** A plan was proposed, and answered or not. */
const planned = async (answer: string, ticked = true) => {
  const one = scene({ plan_first: ticked })
  const { voice } = one.desk
  const report = voice.report(voice.verdict("blocked", voice.say("plan-done")), `${voice.say("plan-ask")} → x`)
  const text = voice.paragraphs(report, `${voice.say("plan-heading")}\n\n1. Remove the shader.`)
  commentTicket(one.desk.board, one.ticket.id, text, { author: RUNNER_NAME })
  if (answer) commentTicket(one.desk.board, one.ticket.id, answer, { author: "you" })
  return { ...one, job: prepared(await one.take()) }
}

describe("« Plan d'abord »", () => {
  it("plans a ticket whose box is ticked, and only a code ticket", async () => {
    const { take, now } = scene({ plan_first: true })
    expect(prepared(await take()).planning).toBe("propose")
    expect(now().plan_first).toBe(true)
    expect(prepared(await scene({ plan_first: true, kind: "writing", subtype: "" }).take()).planning).toBe("")
  })

  it("plans by the project's rule on a first run only, and ticks the box", async () => {
    const first = scene()
    first.desk.settings.setPlan(PROJECT, "clone", { priority: null, subtypes: ["bug"] })
    const job = prepared(await first.take())
    expect([job.planning, first.now().plan_first]).toEqual(["propose", true])
    expect(job.notes).toEqual([first.desk.voice.say("plan-ticked")])
    const again = scene()
    again.desk.settings.setPlan(PROJECT, "clone", { priority: null, subtypes: ["bug"] })
    commentTicket(again.desk.board, again.ticket.id, again.desk.voice.report("✅ Done", "x"), { author: RUNNER_NAME })
    expect(prepared(await again.take()).planning).toBe("")
  })

  it("carries out a plan once it is approved, by a yes or by the box", async () => {
    const yes = await planned("yes")
    expect(yes.job).toMatchObject({ planning: "carry", plan: "1. Remove the shader.", answer: "yes" })
    expect(yes.job.notes).toEqual([yes.desk.voice.say("plan-approved")])
    expect(yes.now().plan_first).toBe(false)
    expect((await planned("", false)).job.planning).toBe("carry")
  })

  it("plans again, amended, on any other answer", async () => {
    const { job, now } = await planned("Keep the shader on the home page.")
    expect(job).toMatchObject({ planning: "propose", plan: "1. Remove the shader." })
    expect(now().plan_first).toBe(true)
  })
})
