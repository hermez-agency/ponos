/**
 * The contract of what is written: the installed console and the rewritten one, each on its
 * own copy of one board, told the same things. They answer the same, and the two databases
 * hold the same rows at the end.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { scheduling } from "@ponos/db"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { type Answer, ask, deafDaemon, type Home, home, seed } from "./support.ts"
import { answering, letGo, type Of, type Sides, told, type ToldSession, Twins } from "./twins.ts"

const TOKEN = "a-token-somebody-chose"
const at = home('[web]\nurl = "https://ponos.example"\n\n[runner]\nlanguage = "fr"\n', { PONOS_WEB_TOKEN: TOKEN })
const { project, beta, ticket, second, public: publicId, goal, hook, key, workflow, run, over, entry, files, dropped } = seed(at)
/** Said in before either console opened: `conversations` of python_side.py. */
const [talk, older] = ["a".repeat(12), "b".repeat(12)] as const
const KEY = { Authorization: `Bearer ${TOKEN}` }
const NOBODY = "0".repeat(32)

// The assistant's own memory files: a workspace that is not said is the home's.
const memories = join(at.config, "memories")
mkdirSync(memories, { recursive: true })

let twins: Twins
beforeAll(async () => {
  twins = await Twins.of(at, KEY)
}, 60_000)

const said = ({ body }: Answer, name: string) => String((body as Record<string, unknown>)[name])
const field = (name: string) => ({ python, built }: Sides<Answer>) => ({ python: said(python, name), built: said(built, name) })
const idOf = field("id")

/** Until both databases say so: a move is written a moment after it is answered. */
async function until(table: string, enough: (rows: Record<string, unknown>[]) => boolean): Promise<void> {
  await expect.poll(() => Object.values(twins.rows(table)).every(enough), { timeout: 10_000, interval: 50 }).toBe(true)
}

const path = (name: string) => `/api/tickets/${ticket}/${name}`

describe("tickets", () => {
  test("a ticket is opened with all that a form says of it", async () => {
    const made = await twins.post("/api/tickets", {
      title: "  Été & Co — Ranger la page  ",
      body: "Relis npm-façade-123456 avant.\n\n## Fait\n\nRien.",
      project,
      ready: false,
      priority: "70",
      type: "code",
      model: "fable",
      effort: "max",
      subtype: "bug",
      on: "quand c'est validé, préviens",
      goal,
      plan: true,
      attempts: 5,
      validation: "on",
      after: [publicId],
    })
    const id = idOf(made)
    await twins.ask("GET", (of) => `/api/tickets/${of(id)}/audit`)
    await twins.post("/api/tickets", { title: "Nu" })
    await twins.post("/api/tickets", { title: 12, scheduled: "2040-01-02T09:00+01:00", ready: "yes", type: "writing", plan: true, subtype: "bug" })
    await twins.post("/api/tickets", { title: "Après", after: `${publicId}, ${second}`, project: "beta", validation: "inherit" })
  })

  test.each<[number, unknown]>([
    [400, {}],
    [400, { title: "x", type: "poem" }],
    [400, { title: "x", subtype: "poem" }],
    [400, { title: "x", priority: 101 }],
    [400, { title: "x", effort: "huge" }],
    [400, { title: "x", validation: "maybe" }],
    [400, { title: "x", scheduled: "bientôt" }],
    [400, { title: "x", after: "PON-999" }],
    [400, { title: ["x"] }],
    [400, "not json"],
    [422, { title: "x", project: "Bta" }],
  ])("%i for a ticket that says %j", async (status, body) => {
    await twins.post("/api/tickets", body, status)
  })

  test("each thing a ticket says is changed on its own", async () => {
    await twins.post(path("priority"), { priority: 12 })
    await twins.post(path("priority"), {})
    await twins.post(path("priority"), { priority: "beaucoup" }, 400)
    await twins.post(path("model"), { model: " opus " })
    await twins.post(path("effort"), { effort: "HIGH" })
    await twins.post(path("effort"), { effort: "huge" }, 400)
    await twins.post(path("validation"), { validation: "off" })
    await twins.post(path("validation"), { validation: "?" }, 400)
    await twins.post(path("goal"), { goal })
    await twins.post(path("goal"), { goal: "" })
    await twins.post(path("goal"), { goal: NOBODY }, 404)
    await twins.post(path("on"), { on: " Crée la suite. " })
    await twins.ask("GET", path("transitions"))
    await twins.post(path("result"), { text: "Livré, avec npm-façade-123456." })
    await twins.post(path("result"), { text: "Livré, relu." })
    await twins.post(path("result"), { text: "  " }, 400)
    await twins.post(path("project"), { project: "beta" })
    await twins.post(path("project"), { project: "Bta" }, 422)
    await twins.post(path("project"), {})
    await twins.post(path("project"), { project })
    await twins.ask("GET", path("audit"))
  })

  test("a date and another ticket hold it back, and let it go", async () => {
    await twins.post(path("scheduled"), { scheduled: "2040-01-02 09:00" })
    expect(twins.rows("tickets").built.find((row) => row["id"] === ticket)?.["status"]).toBe("waiting")
    await twins.post(path("scheduled"), { scheduled: "2020-01-02 09:00" }, 400)
    await twins.post(path("scheduled"), {})
    await twins.post(path("after"), { after: [second] })
    await twins.post(`/api/tickets/${second}/after`, { after: publicId }, 400)
    await twins.post(path("after"), { after: [publicId] }, 400)
    await twins.post(path("after"), { after: ["nothing"] }, 400)
    await twins.post(path("after"), { after: [] })
  })

  test("a ticket nobody has is not there, whatever is asked of it", async () => {
    for (const name of ["scheduled", "after", "validation", "project"]) await twins.post(`/api/tickets/PON-999/${name}`, {}, 404)
    await twins.post("/api/tickets/PON-999/result", { text: "x" }, 404)
    await twins.post("/api/tickets/PON-999/priority", { priority: 1 }, 502)
  })

  test("a move is answered at once, and on the board a moment later", async () => {
    await twins.post(`/api/tickets/${ticket}/status`, { column: "somewhere" }, 400)
    await twins.post(`/api/tickets/${ticket}/status`, { column: "review", from: "ready" })
    await until("sync_journal", (rows) => rows.length === 1)
    // The page showed it ready, and it is not any more: left as it is, and said.
    await twins.post(`/api/tickets/${ticket}/status`, { column: "done", from: "ready" })
    await until("sync_journal", (rows) => rows.length === 2)
    await twins.post("/api/refresh")
    await twins.post(`/api/tickets/${ticket}/status`, { column: "done", from: "review" })
    await until("sync_journal", (rows) => rows.length === 3)
    await twins.post(`/api/tickets/${ticket}/scheduled`, { scheduled: "+2h" }, 400)
    await twins.post(`/api/tickets/${ticket}/after`, { after: [] }, 400)
    await twins.post(`/api/tickets/${ticket}/validation`, { validation: "on" }, 400)
  })
})

describe("Ponos as a whole", () => {
  test("a pause is changed, ended, and refused an end nobody can read", async () => {
    await twins.post("/api/runner/pause", { mode: "now", until: "2040-01-02T09:00:00+01:00" })
    await twins.ask("GET", "/api/runner")
    await twins.post("/api/runner/pause", { mode: "later" }, 400)
    await twins.post("/api/runner/pause", { until: "hier" }, 400)
    await twins.post("/api/runner/resume")
    await twins.post("/api/runner/resume")
    await twins.post("/api/runner/pause")
    await twins.post("/api/runner/resume")
  })

  test("the bell is read, one line or all of them", async () => {
    await twins.post("/api/notifications/read", { id: "x" }, 400)
    await twins.post("/api/notifications/read", { id: 2 })
    await twins.post("/api/notifications/read")
  })

  test("the context is replaced", async () => {
    await twins.post("/api/context", { text: "  Réponds en français.\n\nJamais npm-façade-123456.  " })
    await twins.ask("GET", "/api/context")
    await twins.post("/api/context", { text: ["x"] }, 400)
  })
})

const memoryFile = (type: string, text: string) => `---\nname: x\ndescription: "${text}"\nmetadata:\n  type: ${type}\n---\n\ncorps\n`

describe("the memory", () => {
  test("a fact is added once, changed, and decided on", async () => {
    await twins.post("/api/memories", { text: "  Un   fait\nneuf ", kind: "project", scope: project })
    await twins.post("/api/memories", { text: "un FAIT, neuf !", scope: project }, 400)
    await twins.post("/api/memories", { text: "Partout.", scope: "global" })
    await twins.post("/api/memories", { text: " " }, 400)
    await twins.post("/api/memories", { text: "x", kind: "poem" }, 400)
    await twins.post("/api/memories", { text: "x", scope: 3 }, 400)
    await twins.ask("PUT", "/api/memories/1", { body: { text: "Le dépôt se teste avec pnpm 10.", kind: "reference", scope: "" } })
    await twins.ask("PUT", "/api/memories/1", { body: { text: "Partout" } }, 400)
    await twins.ask("PUT", "/api/memories/99", { body: { text: "x" } }, 400)
    await twins.ask("PUT", "/api/memories/x", {}, 400)
    await twins.post("/api/memories/3/accept")
    await twins.post("/api/memories/3/refuse")
    await twins.post("/api/memories/3/forget", {}, 400)
    await twins.ask("DELETE", "/api/memories/2")
    await twins.ask("DELETE", "/api/memories/2", {}, 400)
    await twins.post("/api/memories/options", { auto_accept: true })
    await twins.post("/api/memories/options", { auto_accept: "yes" })
  })

  test("the assistant's files are imported once", async () => {
    for (const { state, environment } of Object.values(twins.homes)) {
      const root = environment["HOME"] ?? dirname(dirname(state))
      const folder = join(root, ".claude", "projects", root.replace(/[^A-Za-z0-9]/g, "-"), "memory")
      for (const place of [folder, join(`${dirname(dirname(folder))}/${`${root}/workspace`.replace(/[^A-Za-z0-9]/g, "-")}`, "memory")]) {
        mkdirSync(place, { recursive: true })
        writeFileSync(join(place, "MEMORY.md"), "- index\n")
        writeFileSync(join(place, "bare.md"), "sans en-tête")
        writeFileSync(join(place, "rog.md"), memoryFile("user", "Une ROG Ally X"))
        writeFileSync(join(place, "style.md"), memoryFile("feedback", "Des rapports courts"))
      }
    }
    const { built } = await twins.post("/api/memories/import")
    expect(built.body).toMatchObject({ imported: 2, importable: 1 })
    await twins.post("/api/memories/import")
  })
})

const upload = (name: string, body: string, headers = {}) =>
  [`/api/library/upload?name=${encodeURIComponent(name)}&tags=Zoo,%20%C3%A9t%C3%A9&projects=${project},&description=Un%20%20plan`, { body, headers }] as const

describe("the library", () => {
  test("a file is sent, described and taken away", async () => {
    await twins.ask("POST", ...upload("plan été.txt", "le plan"))
    await twins.ask("POST", ...upload("plan.exe", "le plan"), 400)
    await twins.ask("POST", ...upload("vide.txt", ""), 400)
    const file = `/api/library/${files[1]}`
    await twins.ask("PUT", file, { body: { name: "relevé.txt", description: " Un  relevé ", tags: ["A", "a", "b"], projects: [project] } })
    await twins.ask("PUT", file, { body: { tags: "x, y" } })
    await twins.ask("PUT", file, { body: { name: "relevé.pdf" } }, 400)
    await twins.ask("PUT", "/api/library/999", { body: { name: "x.txt" } }, 404)
    await twins.ask("DELETE", file)
    await twins.ask("DELETE", file, {}, 404)
  })
})

describe("the vault", () => {
  test("is locked until the password is typed, and closed again", async () => {
    await twins.post("/api/vault", { name: "a", value: "secret-value" }, 403)
    await twins.post("/api/vault/unlock", {}, 400)
    // From an address of its own, which has to wait after it.
    const elsewhere = { "X-Forwarded-For": "203.0.113.200" }
    await twins.ask("POST", "/api/vault/unlock", { body: { password: "wrong" }, headers: elsewhere }, 403)
    await twins.ask("POST", "/api/vault/unlock", { body: { password: TOKEN }, headers: { Origin: "https://evil.example" } }, 403)
    await twins.post("/api/vault/unlock", { password: TOKEN })
  })

  test("an entry is written, changed and revoked, and its value never said", async () => {
    const made = await twins.post("/api/vault", { name: "clé api", value: "valeur-très-secrète", projects: ["beta"], description: "Une clé" })
    const id = field("id")(made)
    await twins.post("/api/vault", { name: "clé api", value: "valeur-très-secrète" }, 400)
    await twins.post("/api/vault", { name: "", value: "valeur-très-secrète" }, 400)
    await twins.post("/api/vault", { name: "x", kind: "poem", value: "valeur-très-secrète" }, 400)
    await twins.post("/api/vault", { name: "x", projects: "beta" }, 400)
    await twins.post("/api/vault", { name: "Compte", kind: "login", user: "bob", password: "un autre mot", url: "https://x.example" })
    await twins.ask("PUT", (of) => `/api/vault/${of(id)}`, { body: { value: "autre-valeur-secrète", projects: [], expires: "2040-01-02" } })
    await twins.ask("PUT", (of) => `/api/vault/${of(id)}`, { body: { value: "abc" } }, 400)
    await twins.ask("PUT", "/api/vault/nothing", { body: { description: "x" } }, 404)
    await twins.ask("GET", (of) => `/api/vault/${of(id)}/history`)
    await twins.ask("DELETE", `/api/vault/${entry}`)
    await twins.ask("DELETE", `/api/vault/${entry}`, {}, 404)
    await twins.ask("GET", "/api/vault")
    await twins.post("/api/vault/lock")
    await twins.ask("DELETE", (of) => `/api/vault/${of(id)}`, {}, 403)
  })
})

const sentry = (id: string) => ({ action: "created", data: { issue: { id, title: "Boom — npm-façade-123456", level: "error", project: { slug: "web" } } } })

describe("the triggers", () => {
  test("an event makes one ticket, and what is no event none", async () => {
    await twins.post(`/api/hooks/${key}`, sentry("i1"), 201)
    await twins.post(`/api/hooks/${key}`, sentry("i1"))
    await twins.post(`/api/hooks/${key}`, { action: "resolved" })
    await twins.post(`/api/hooks/${key}`, "{", 400)
    // A guess, from an address that has to wait after it.
    const guessing = { body: sentry("i2"), headers: { "X-Forwarded-For": "203.0.113.201" } }
    await twins.ask("POST", `/api/hooks/${"x".repeat(32)}`, guessing, 404)
    await twins.ask("POST", `/api/hooks/${key}`, guessing, 429)
    await twins.ask("GET", "/api/triggers")
  })

  test("a trigger is made with its key, kept to its ceiling, and revoked", async () => {
    const made = await twins.post("/api/triggers", {
      name: " Le  mien ",
      project,
      status: "ready",
      priority: 80,
      per_hour: 1,
      title: "{{ event.nom | sujet }} {{ liste }}",
      brief: "- Qui : {{ qui }}\n- Quoi : {{ quoi.0.nom }}\n- Rien : {{ rien }}\n\n\n\nFin {{ vrai }}",
    })
    const drawn = field("key")(made)
    const event = { sujet: "Bonjour", liste: [1, { a: "é" }], quoi: [{ nom: "ça" }], vrai: true }
    await twins.post((of) => `/api/hooks/${of(drawn)}`, event, 201)
    await twins.post((of) => `/api/hooks/${of(drawn)}`, event)
    await twins.post((of) => `/api/hooks/${of(drawn)}`, { sujet: "Encore" }, 429)
    for (const wrong of [
      {},
      { project },
      { name: "x", project: NOBODY },
      { name: "x", project, preset: "nope" },
      { name: "x", project, kind: "nope" },
      { name: "x", project, subtype: "nope" },
      { name: "x", project, status: "done" },
      { name: "x", project, priority: 300 },
      { name: "x", project, per_hour: 5000 },
      { name: "x", project, per_hour: "beaucoup" },
    ]) {
      await twins.post("/api/triggers", wrong, 400)
    }
    await twins.post(`/api/triggers/${hook}/revoke`)
    await twins.post(`/api/triggers/${hook}/revoke`, {}, 404)
    await twins.ask("POST", `/api/hooks/${key}`, { body: sentry("i3"), headers: { "X-Forwarded-For": "203.0.113.202" } }, 404)
  })
})

describe("the workflows", () => {
  const nodes = [
    { id: "a", type: "prompt", title: "Écrire", text: "Écris.", status: "done", position: { x: 1.5, y: 2 } },
    { id: "s", type: "switch", text: "Où ?", outputs: [{ id: "o1", label: "Ici" }, { id: "default", label: "non" }] },
    { id: "b", type: "prompt", text: "Publie" },
  ]
  const edges = [
    { id: "e1", source: "a", target: "s", output: "next" },
    { id: "e2", source: "s", target: "b", output: "o1" },
    { id: "e3", source: "b", target: "gone", output: "next" },
  ]

  test("one is drawn, launched, stopped and deleted", async () => {
    const made = idOf(await twins.post("/api/workflows", { name: " Un  flux ", project, nodes, edges }))
    await twins.post((of) => `/api/workflows/${of(made)}`, { name: "Renommé" })
    const launched = idOf(await twins.post((of) => `/api/workflows/${of(made)}/launch`))
    await twins.post((of) => `/api/workflows/${of(made)}/delete`, {}, 400)
    await twins.post((of) => `/api/workflow-runs/${of(launched)}/stop`)
    await twins.post((of) => `/api/workflow-runs/${of(launched)}/stop`, {}, 400)
    const from = idOf(await twins.post(`/api/tickets/${ticket}/workflows`, { workflow }))
    await twins.ask("GET", (of) => `/api/workflow-runs/${of(from)}`)
    await twins.post((of) => `/api/workflows/${of(made)}/delete`)
    await twins.post(`/api/workflow-runs/${run}/stop`)
    await twins.post(`/api/workflow-runs/${over}/stop`, {}, 400)
    await twins.post(`/api/workflow-runs/${NOBODY}/stop`, {}, 404)
    for (const what of ["", "/delete", "/launch"]) await twins.post(`/api/workflows/${NOBODY}${what}`, {}, 404)
  })

  test("a prompt's settings are kept, read back, and shown on its execution", async () => {
    const settings = { kind: "external", model: "sonnet", effort: "high", validation: "forced" }
    const drawn = [{ ...nodes[0], ...settings }, { ...nodes[1], ...settings }, { ...nodes[2], kind: "", effort: "max", validation: "inherit" }]
    const made = idOf(await twins.post("/api/workflows", { name: "Réglé", project, nodes: drawn, edges }))
    const read = await twins.ask("GET", (of) => `/api/workflows/${of(made)}`)
    const [first, which, last] = (read.built.body as { nodes: object[] }).nodes
    expect(first).toMatchObject(settings)
    expect(which).not.toHaveProperty("kind")
    expect(last).toMatchObject({ effort: "xhigh" })
    expect(last).not.toHaveProperty("validation")
    const launched = idOf(await twins.post((of) => `/api/workflows/${of(made)}/launch`))
    const going = await twins.ask("GET", (of) => `/api/workflow-runs/${of(launched)}`)
    expect((going.built.body as { nodes: object[] }).nodes[0]).toMatchObject(settings)
    await twins.post((of) => `/api/workflow-runs/${of(launched)}/stop`)
    await twins.post((of) => `/api/workflows/${of(made)}/delete`)
  })

  test.each<[string, unknown]>([
    ["an unknown type", { name: "x", nodes: [{ ...nodes[0], kind: "poem" }] }],
    ["an unknown effort", { name: "x", nodes: [{ ...nodes[0], effort: "huge" }] }],
    ["an unknown validation", { name: "x", nodes: [{ ...nodes[0], validation: "maybe" }] }],
    ["no name", { nodes, edges }],
    ["no list", { name: "x", nodes: 3 }],
    ["a fourth type", { name: "x", nodes: [{ id: "a", type: "http" }] }],
    ["one id twice", { name: "x", nodes: [nodes[0], nodes[0]] }],
    ["too many nodes", { name: "x", nodes: Array.from({ length: 21 }, (_, id) => ({ id: String(id), type: "prompt" })) }],
  ])("a graph with %s is not kept", async (_, body) => {
    await twins.post("/api/workflows", body, 400)
  })

  test.each<[string, object]>([
    ["nothing in it", {}],
    ["no text", { nodes: [{ id: "a", type: "prompt", title: "Vide" }] }],
    ["two starts", { nodes: [nodes[0], nodes[2]] }],
    ["a loop", { nodes: [nodes[0], nodes[2]], edges: [{ source: "a", target: "b", output: "next" }, { source: "b", target: "a", output: "next" }] }],
    ["a link from nowhere", { nodes: [nodes[0], nodes[2]], edges: [{ source: "a", target: "b", output: "yes" }] }],
    ["an unnamed output", { nodes: [{ id: "s", type: "switch", text: "Où ?", outputs: [{ id: "o", label: " " }] }] }],
  ])("a workflow with %s is kept, and not launched", async (_, graph) => {
    const made = idOf(await twins.post("/api/workflows", { name: "Brouillon", ...graph }))
    await twins.post((of) => `/api/workflows/${of(made)}/launch`, {}, 400)
  })
})

describe("the goals", () => {
  test("one is written, given its tickets, and deleted", async () => {
    await twins.ask("GET", "/api/board")
    const form = { description: "Pourquoi", criterion: "Dix clients", due: "2040-01-02", status: "En cours", priority: "70" }
    const made = idOf(await twins.post("/api/goals", { name: "  Dix clients  ", ...form, projects: [project], tickets: [ticket] }))
    await twins.post((of) => `/api/goals/${of(made)}`, { tickets: [second] })
    await twins.post((of) => `/api/goals/${of(made)}`, { tickets: [second, NOBODY] })
    await twins.post((of) => `/api/goals/${of(made)}`, { name: "Vingt", priority: "", projects: [], due: "" })
    await twins.ask("GET", "/api/goals")
    await twins.post(`/api/goals/${goal}`, { tickets: [second], status: "Atteint" })
    await twins.post(`/api/goals/${goal}`, { tickets: [] })
    await twins.post((of) => `/api/goals/${of(made)}/delete`)
    await twins.post((of) => `/api/goals/${of(made)}/delete`, {}, 404)
    await twins.ask("GET", "/api/goals")
  })

  test("one that does not hold is refused, and leaves nothing behind", async () => {
    await twins.post("/api/goals", { name: " " }, 400)
    await twins.post("/api/goals", { name: "Refusé", priority: 300 }, 400)
    await twins.post(`/api/goals/${goal}`, {}, 400)
    await twins.post(`/api/goals/${goal}`, { name: "" }, 400)
    await twins.post(`/api/goals/${NOBODY}`, { tickets: [ticket] }, 404)
    await twins.post(`/api/goals/${NOBODY}`, { description: "x" }, 502)
    await twins.post(`/api/goals/${NOBODY}/delete`, {}, 404)
    await twins.ask("GET", "/api/goals")
  })
})

test("a schedule deleted is off the board, and nothing is born of it", async () => {
  const made = idOf(await twins.post("/api/schedules", { name: "Le lundi", cadence: "Weekly", day: "Monday", at: "09:00" }))
  await twins.ask("GET", (of) => `/api/schedules/${of(made)}/activity`)
  await twins.post((of) => `/api/schedules/${of(made)}/delete`)
  await twins.post((of) => `/api/schedules/${of(made)}/delete`, {}, 404)
  await twins.ask("GET", (of) => `/api/schedules/${of(made)}/activity`, {}, 404)
  await twins.post(`/api/schedules/${NOBODY}/delete`, {}, 404)
})

/** Something of the first project's. */
const of = (name: string) => `/api/projects/${project}/${name}`

/** A folder of each home, a git repository when it is asked. */
function foldersOf(name: string, git = true): Sides<string> {
  const made = ({ state }: Home) => {
    const root = join(dirname(dirname(state)), name)
    mkdirSync(join(root, git ? ".git" : "."), { recursive: true })
    return root
  }
  return { python: made(twins.homes.python), built: made(twins.homes.built) }
}

const prefixed = (side: "python" | "built") =>
  ask(twins.address(side), "POST", of("settings"), { headers: { Authorization: `Bearer ${TOKEN}` }, body: { prefix: { value: "ABC" } } })

const save = (settings: object, more: object = {}, status = 200) => twins.post("/api/settings", { settings, ...more }, status)
const file = ({ config }: Home) => readFileSync(join(config, "config.toml"), "utf8")

describe("the projects", () => {
  const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(32)])
  const png = { headers: { "Content-Type": "image/png" }, body: PNG }

  test("one is created, changed, and its brief rewritten", async () => {
    const made = idOf(
      await twins.post("/api/projects", {
        name: "  Un   projet ",
        description: "Pour voir",
        repository: "git@github.com:acme/shop.git",
        site: "https://shop.example",
        content: "# Le brief\n\n- un\n- deux",
      }),
    )
    await twins.post("/api/projects", { name: "Des mots", kind: "document", repository: "acme/shop", path: "/x" })
    await twins.ask("GET", (its: Of) => `/api/projects/${its(made)}/brief`)
    const { python } = await twins.ask("GET", (its: Of) => `/api/projects/${its(made)}`)
    const base = said(python, "version")
    await twins.post((its: Of) => `/api/projects/${its(made)}`, { name: "Renommé", description: "", site: "" })
    await twins.post((its: Of) => `/api/projects/${its(made)}`, { content: "Autre brief", base })
    await twins.post((its: Of) => `/api/projects/${its(made)}`, { content: "Trop tard", base: "0".repeat(64) }, 409)
    await twins.post((its: Of) => `/api/projects/${its(made)}`, { shelved: true })
    await twins.post((its: Of) => `/api/projects/${its(made)}`, { shelved: false, repository: "https://github.com/acme/other" })
    await twins.post((its: Of) => `/api/projects/${its(made)}`, {}, 400)
    await twins.post((its: Of) => `/api/projects/${its(made)}`, { name: " " }, 400)
    await twins.ask("GET", "/api/projects")
  })

  test("what is changed goes to the column its page already has", async () => {
    await twins.post(`/api/projects/${beta}`, { repository: "acme/other", description: "  Le  runner. " })
    const page = twins.rows("board_pages").built.find(({ id }) => String(id).replaceAll("-", "") === beta)
    expect(JSON.stringify(page)).toContain("acme/other")
    expect(JSON.stringify(page)).not.toContain("Repository")
    await twins.post(`/api/projects/${beta}`, { site: "ponos.dev" }, 400)
    await twins.post(`/api/projects/${beta}`, { kind: "code", repository: "", path: "" }, 400)
    await twins.post(`/api/projects/${beta}`, { kind: "document", repository: "acme/other" })
    await twins.post(`/api/projects/${beta}`, { kind: "code", repository: "acme/beta" })
    await twins.post(`/api/projects/${NOBODY.replaceAll("0", "a")}`, { name: "x" }, 502)
  })

  test("a folder of this machine is one only when it is a git repository", async () => {
    const [kept, bare] = [foldersOf("depot"), foldersOf("vide", false)]
    await twins.post("/api/projects", (its: Of) => ({ name: "Vide", path: its(bare) }), 400)
    await twins.ask("GET", (its: Of) => `/api/projects/check?path=${encodeURIComponent(its(bare))}`)
    // Without `origin`, both say the folder; and only the daemon could have said one.
    await twins.ask("GET", (its: Of) => `/api/projects/check?path=${encodeURIComponent(its(kept))}`)
    await twins.post("/api/projects", (its: Of) => ({ name: "Dossier", path: `${its(kept)}/`, repository: "acme/depot" }))
  })

  test.each<[string, unknown]>([
    ["no name", {}],
    ["a name another has", { name: "BETA", repository: "acme/x" }],
    ["neither a repository nor a folder", { name: "Neuf" }],
    ["a repository that is not GitHub's", { name: "Neuf", repository: "https://gitlab.com/a/b" }],
    ["a relative folder", { name: "Neuf", path: "src/x" }],
    ["a folder that is not there", { name: "Neuf", path: "/nowhere/at-all" }],
    ["a site that is none", { name: "Neuf", repository: "acme/x", site: "ftp://x" }],
  ])("one with %s is not created", async (_, body) => {
    await twins.post("/api/projects", body, 400)
  })

  test("its pictures: sent, pointed at, an emoji, or none", async () => {
    for (const slot of ["cover", "icon"]) {
      await twins.ask("POST", of(`image/${slot}`), png)
      const { python, built } = await twins.ask("GET", of(`image/${slot}`))
      expect(built.headers["content-security-policy"]).toBe(python.headers["content-security-policy"])
    }
    await twins.post(of("image/icon"), { emoji: "🛒" })
    await twins.post(of("image/cover"), { url: "https://pictures.invalid/a.png" })
    await twins.post(of("image/cover"), { remove: true })
    await twins.post(of("image/cover"), { emoji: "🛒" }, 400)
    await twins.post(of("image/cover"), { url: "ftp://x/a.png" }, 400)
    await twins.post(of("image/cover"), {}, 400)
    await twins.ask("POST", of("image/cover"), { headers: { "Content-Type": "image/png" }, body: "" }, 413)
    await twins.ask("POST", of("image/cover"), { headers: { "Content-Type": "image/tiff" }, body: "du texte" }, 400)
  })

  test("what it decides for itself, and hands back", async () => {
    const saved: object[] = [
      { validation: { own: true, values: { code: true, writing: false } } },
      { validation: { own: false } },
      { ideas: { enabled: false } },
      { ideas: { enabled: true } },
      { self_review: { enabled: false } },
      { setup: { command: "pnpm install" }, preview: { command: "pnpm dev", url: "http://localhost:3000", pages: ["/", "/été"] } },
      { plan: { priority: 60, subtypes: ["bug"] } },
      { plan: { priority: null, subtypes: [] } },
      { diagnostic: { description: "les logs", ready: true } },
      { path: { value: "/srv/depot" } },
      { path: { value: "" } },
      { vault: { entries: { NPM_TOKEN: "npm token", "": "" } } },
      { browser: { value: "chrome" } },
      { local_ci: { enabled: false, command: "make test" } },
      // Beside another: alone, the Python refuses it, see parite.md.
      { prefix: { value: "abc" }, setup: { command: "" } },
    ]
    for (const settings of saved) await twins.post(of("settings"), settings)
  })

  test("a prefix alone is kept, where the Python refuses it: see parite.md", async () => {
    const [python, built] = await Promise.all([prefixed("python"), prefixed("built")])
    expect([python.status, built.status]).toEqual([400, 200])
    expect(built.body).toMatchObject({ prefix: { value: "ABC" } })
  })

  test.each<[string, object]>([
    ["nothing", {}],
    ["a validation that is no table", { validation: 3 }],
    ["a validation of no type", { validation: { own: true, values: { poem: true } } }],
    ["ideas", { ideas: { enabled: "oui" } }],
    ["a local CI without Docker", { local_ci: { enabled: true, command: "" } }],
    ["a review", { self_review: {} }],
    ["a preparation", { setup: { command: 3 } }],
    ["a preview", { preview: { command: "x" } }],
    ["a plan", { plan: { priority: 101 } }],
    ["a plan's types", { plan: { subtypes: ["poem"] } }],
    ["a folder", { path: {} }],
    ["a variable", { vault: { entries: { "a-b": "x" } } }],
    ["a variable of the runner's", { vault: { entries: { PONOS_X: "x" } } }],
    ["a variable without its entry", { vault: { entries: { TOKEN: "" } } }],
    ["a browser", { browser: { value: "lynx" } }],
    ["a prefix", { prefix: { value: "trop long pour un préfixe" }, setup: { command: "jamais" } }],
    ["a prefix another has", { prefix: { value: "BET" }, setup: { command: "" } }],
  ])("a setting that does not hold is refused: %s", async (_, body) => {
    const { python } = await twins.ask("POST", of("settings"), { body }, 400)
    expect(python.body).toHaveProperty("error")
  })

  test("its notes are kept, edited and deleted", async () => {
    await twins.post(of("notes"), { action: "add", text: "Les tests se lancent avec pnpm." })
    await twins.post(of("notes"), { action: "add", text: "Une seconde." })
    await twins.post(of("notes"), { action: "edit", index: 1, text: "Une autre." })
    await twins.post(of("notes"), { action: "delete", index: 0 })
    await twins.post(of("notes"), { action: "delete", index: 9 }, 400)
    await twins.post(of("notes"), { action: "keep", text: "jamais proposée" }, 400)
    await twins.post(of("notes"), { action: "drop", text: "jamais proposée" }, 400)
    await twins.post(of("notes"), { action: "add", text: " " }, 400)
    await twins.post(of("notes"), { action: "sing" }, 400)
    await twins.post(of("notes"), { action: "edit", index: "1" }, 400)
    await twins.ask("GET", of("notes"))
  })

  test("one is deleted once its name is typed, and its tickets are blocked or go with it", async () => {
    for (const trash_tickets of [false, true]) {
      const made = idOf(await twins.post("/api/projects", { name: "À jeter", repository: "acme/x" }))
      await twins.post("/api/tickets", (its: Of) => ({ title: "Un ticket", project: its(made), ready: true }))
      await twins.post((its: Of) => `/api/projects/${its(made)}/delete`, {}, 400)
      await twins.post((its: Of) => `/api/projects/${its(made)}/delete`, { confirm: "À jeter", trash_tickets })
      await twins.post((its: Of) => `/api/projects/${its(made)}/delete`, { confirm: "À jeter" }, 404)
    }
  })
})

test("a project whose ticket has a session in flight is not deleted", async () => {
  const made = idOf(await twins.post("/api/projects", { name: "Au travail", kind: "document" }))
  const going = idOf(await twins.post("/api/tickets", (its: Of) => ({ title: "En vol", project: its(made) })))
  const logs = (["python", "built"] as const).map((side) => {
    return join(twins.homes[side].state, "logs", `20261224-100000-${going[side].replaceAll("-", "").slice(-8)}.jsonl`)
  })
  for (const log of logs) writeFileSync(log, `${JSON.stringify({ type: "system", subtype: "init" })}\n`)
  // Nobody writes a log while no daemon runs: one is played by its lock.
  const daemons = Object.values(twins.homes).map(({ state }: Home) => scheduling(state))
  try {
    await twins.post((its) => `/api/projects/${its(made)}/delete`, { confirm: "Au travail" }, 409)
  } finally {
    for (const daemon of daemons) daemon.release()
  }
  for (const log of logs) rmSync(log)
  await twins.post((its) => `/api/projects/${its(made)}/delete`, { confirm: "Au travail" })
})

describe("the settings", () => {
  test("a key is written, or its line taken away", async () => {
    await save({ "runner.model": "opus", "runner.max_concurrent": "3", "runner.wait_for_credits": false })
    await save({ "runner.model": null, "runner.max_concurrent": 3 })
    await save({ "runner.credit_stop_percent": 90 })
    await save({ "runner.force_validated_code": true, "runner.force_validated_writing": false })
    await save({ "notify.events": ["done", "blocked"], "notify.telegram.chat": " 42 " })
    await save({ "budget.daily_usd": "12,50" })
    await save({ "permissions.allowed": [" relancer   une CI ", "", "fusionner"], "permissions.ask": [] })
    await save({ "permissions.allowed": null })
    await save({}, { github: [{ name: "Été & Co", value: "/srv/a" }, { name: "beta", value: "acme/beta" }, { name: "", value: "" }] })
    await save({}, { github: [{ name: "beta", value: "acme/beta" }] })
    await save({ "notify.telegram.token": "123456:abcdefghijklmnop" })
    await twins.ask("GET", "/api/settings")
    await save({ "notify.telegram.token": null })
    twins.expectAlike(file(twins.homes.built), file(twins.homes.python), "config.toml")
  })

  test.each<[string, unknown]>([
    ["no table", { settings: 3 }],
    ["nothing known", { settings: { "runner.nothing": 1 } }],
    ["not a number", { settings: { "runner.max_concurrent": "deux" } }],
    ["too few", { settings: { "runner.max_concurrent": -1 } }],
    ["too many", { settings: { "runner.credit_stop_percent": 400 } }],
    ["no choice of it", { settings: { "runner.language": "xx" } }],
    ["no yes or no", { settings: { "runner.wait_for_credits": "oui" } }],
    ["no list", { settings: { "notify.events": "done" } }],
    ["no moment", { settings: { "notify.events": ["lunch"] } }],
    ["what needs a Docker that is not here", { settings: { "runner.local_ci": true } }],
    ["no amount", { settings: { "budget.daily_usd": "beaucoup" } }],
    ["a negative amount", { settings: { "budget.daily_usd": "-1" } }],
    ["a row with no name", { github: [{ name: "", value: "x" }] }],
    ["a row of nothing", { github: [{ name: "x", value: "" }] }],
    ["a row twice", { github: [{ name: "x", value: "a/b" }, { name: "x", value: "a/c" }] }],
  ])("%s is refused, and the file left as it is", async (_, body) => {
    const before = file(twins.homes.built)
    await twins.post("/api/settings", body, 400)
    expect(file(twins.homes.built)).toBe(before)
  })
})

describe("a command, and an update", () => {
  test.each(["", ">", "nothing", "config", "service stop", "update", 'add "sans fin'])("%j is not run", async (line) => {
    await twins.post("/api/command", { line, command: line }, 400)
  })

  test("nothing newer is known: there is nothing to install, nor to call off", async () => {
    await twins.post("/api/update", {}, 409)
    await twins.post("/api/update/cancel", {}, 409)
    const outside = { headers: { "X-Forwarded-For": "203.0.113.9" } }
    await twins.ask("POST", "/api/update", outside, 403)
    await twins.ask("POST", "/api/update/cancel", outside, 403)
  })
})

const chat = (id: string, name = "") => `/api/chat/${id}${name && `/${name}`}`
const isTitle = ({ prompt }: ToldSession) => prompt.startsWith("Give a title")
/** The sessions that answer, without those a title is asked of: one of these starts beside the turns, when it can. */
const answers = (side: Home) => told(side).filter((one) => !isTitle(one))
/** The name each side gave the message that waits there. */
function waiting(answered: Sides<Answer>, place: number): Sides<string> {
  const nameIn = ({ body }: Answer) => (body as { queue: { id: string }[] }).queue[place]?.id ?? ""
  return { python: nameIn(answered.python), built: nameIn(answered.built) }
}

/** Both have ended their turn, and been given the title asked for after the second. */
const settled = async (id: Sides<string>) => {
  await expect
    .poll(async () => {
      const asked = [ask(twins.address("python"), "GET", chat(id.python), { headers: KEY }), ask(twins.address("built"), "GET", chat(id.built), { headers: KEY })]
      return (await Promise.all(asked)).map(({ body }) => {
        const { busy, title, turns } = body as { busy: boolean; title: string; turns: number }
        return !busy && (turns < 2 || title === "Compter les tickets")
      })
    }, { timeout: 20_000, interval: 50 })
    .toEqual([true, true])
}
const shown = async (id: Sides<string>) => {
  await twins.ask("GET", (its) => chat(its(id)))
  await twins.ask("GET", (its) => chat(its(id), "agui"))
}
const say = async (id: Sides<string>, text: string, more: object = {}) => {
  await twins.post((its) => chat(its(id)), { text, ...more })
  await settled(id)
}
const begun = async (sessions: number) => {
  await expect.poll(() => Object.values(twins.homes).every((side) => answers(side).length >= sessions), { timeout: 20_000, interval: 20 }).toBe(true)
}
const titles = (side: Home) => told(side).filter(isTitle).map(({ prompt }) => prompt)
/** What the sessions of each side were told, and how they were started. */
const sameSessions = async () => {
  const [python, built] = (["python", "built"] as const).map((side) =>
    answers(twins.homes[side]).map(({ args, prompt }) => ({ prompt: prompt.replaceAll(twins.address(side), "HERE"), args })),
  )
  twins.expectAlike(built, python, "the sessions")
  // Waited for: asked again for a message said again, it changes nothing `settled` could see.
  const same = () => JSON.stringify(titles(twins.homes.built)) === JSON.stringify(titles(twins.homes.python))
  await expect.poll(same, { timeout: 20_000, interval: 50 }).toBe(true)
  return python ?? []
}

describe("the conversations", () => {
  test("without a session to answer, a message is refused and nothing is kept", async () => {
    const id = idOf(await twins.post("/api/chat/new"))
    // Why is each one's own: here no daemon runs, and there no `claude` is installed.
    for (const side of ["python", "built"] as const) {
      expect((await ask(twins.address(side), "POST", chat(id[side]), { headers: KEY, body: { text: "Bonjour" } })).status).toBe(503)
    }
    await twins.post((its) => chat(its(id)), { text: " " }, 400)
    await shown(id)
  })

  describe("with a session that answers", () => {
    let playing: Awaited<ReturnType<typeof answering>> | undefined
    beforeAll(async () => {
      playing = await answering(twins)
    }, 30_000)
    afterAll(() => playing?.over())

    test("is said something, answered, and titled after two exchanges", async () => {
      const id = idOf(await twins.post("/api/chat/new"))
      await say(id, "  Combien de tickets ?\nEt lesquels ?")
      await shown(id)
      await twins.post((its) => chat(its(id), "project"), { project: "  Été &   Co " })
      await twins.post((its) => chat(its(id), "read"))
      await say(id, "Et les brouillons ?")
      await settled(id)
      await shown(id)
      const sessions = await sameSessions()
      expect(sessions[0]?.prompt).toMatch(/^You are the assistant of a ponos workspace/)
      expect(sessions[1]?.prompt).toBe("[This conversation is about the project “Été & Co”.]\n\nEt les brouillons ?")
    })

    test("in AG-UI, its last message is said again, and the session cut before it", async () => {
      const id = idOf(await twins.post("/api/chat/new", { like: talk }))
      const saying = (text: string, name: string, more: object = {}, status = 200) =>
        twins.post((its) => chat(its(id), "agui"), (its: Of) => {
          const parts = [{ type: "text", content: text }]
          return { threadId: its(id), runId: `run-${name}`, messages: [{ id: name, role: "user", parts }], ...more }
        }, status)
      await saying("Un", "one")
      await settled(id)
      await saying("Deux", "two")
      await settled(id)
      await saying("Trois", "three", { forwardedProps: { replaces: "one" } }, 400)
      await saying("Trois", "three", { forwardedProps: { replaces: "two" } })
      await settled(id)
      await shown(id)
      expect((await sameSessions()).at(-1)?.args).toContain("--resume-session-at")
      await saying("Un", "one", { threadId: "0123456789ab" }, 409)
      await saying("Un", "one", { messages: [{ role: "assistant", content: "Un" }] }, 400)
      await saying("Un", "one", { messages: 3 }, 400)
    })

    test("carries its files, which the library may keep", async () => {
      const id = idOf(await twins.post("/api/chat/new"))
      const drop = (name: string, status = 200) =>
        twins.ask("POST", (its) => `${chat(its(id), "attachments")}?name=${encodeURIComponent(name)}`, { headers: { "Content-Type": "image/png" }, body: Buffer.from("%PDF") }, status)
      const sheet = idOf(await drop("../devis été (2).pdf"))
      const gone = idOf(await drop("notes.txt"))
      await drop("page.html", 400)
      await twins.post((its) => chat(its(id), `attachments/${its(gone)}/remove`))
      await twins.post((its) => chat(its(id), `attachments/${its(gone)}/remove`), {}, 404)
      await twins.post((its) => chat(its(id), `attachments/${its(sheet)}/keep`))
      await twins.ask("GET", (its) => `/api/chat/attachments/${its(sheet)}`)
      await twins.post((its) => chat(its(id)), (its: Of) => ({ text: "Lis-le", attachments: [its(gone)] }), 404)
      await twins.post((its) => chat(its(id)), (its: Of) => ({ text: "", attachments: [its(sheet)] }))
      await settled(id)
      await shown(id)
      expect((await sameSessions()).at(-1)?.prompt).toContain("Attached to this message")
      await twins.post((its) => chat(its(id), "delete"))
      await twins.ask("GET", (its) => `/api/chat/attachments/${its(sheet)}`, {}, 404)
    })

    test("holds what waits behind a turn, and a Stop leaves it there", async () => {
      const id = idOf(await twins.post("/api/chat/new"))
      const before = answers(twins.homes.python).length
      await twins.post((its) => chat(its(id)), { text: "Un moment, attends" })
      await begun(before + 1)
      const first = waiting(await twins.post((its) => chat(its(id)), { text: "Puis ceci" }), 0)
      const next = waiting(await twins.post((its) => chat(its(id)), { text: "Et cela" }), 1)
      await twins.post((its) => chat(its(id), `queue/${its(first)}/edit`), { text: "Puis ceci, relu" })
      await twins.post((its) => chat(its(id), `queue/${its(first)}/edit`), { text: "" }, 400)
      await twins.post((its) => chat(its(id), `queue/${its(next)}/remove`))
      await twins.post((its) => chat(its(id), `queue/${its(next)}/remove`), {}, 404)
      // The page is shown what was said so far: the same on both, once both have said it.
      await twins.post((its) => chat(its(id), "stop"))
      await settled(id)
      await shown(id)
      await twins.post((its) => chat(its(id), "queue/send"))
      await settled(id)
      await twins.post((its) => chat(its(id)), { text: "Encore, attends" })
      await begun(before + 3)
      await twins.post((its) => chat(its(id)), { text: "Au panier" })
      await twins.post((its) => chat(its(id), "stop"))
      await settled(id)
      await twins.post((its) => chat(its(id), "queue/discard"))
      await twins.post((its) => chat(its(id), "stop"))
      await twins.post((its) => chat(its(id)), { text: "Une fois encore, attends" })
      letGo(twins)
      await settled(id)
      letGo(twins, false)
      await shown(id)
      await sameSessions()
    })

    test("a session that fails says why, and may be asked again", async () => {
      const id = idOf(await twins.post("/api/chat/new"))
      await say(id, "Ceci échoue")
      await shown(id)
      await say(id, "Et maintenant ?")
      await shown(id)
      await sameSessions()
    })

    test("a write that names it is a card under its answer", async () => {
      const id = idOf(await twins.post("/api/chat/new"))
      const before = answers(twins.homes.python).length
      await twins.post((its) => chat(its(id)), { text: "Crée-le, attends" })
      await begun(before + 1)
      const naming = (body: object) => (its: Of) => ({ headers: { "X-Ponos-Chat": its(id) }, body })
      const made = idOf(await twins.ask("POST", "/api/tickets", naming({ title: "Né d’une conversation" })))
      await twins.ask("POST", (its) => `/api/tickets/${its(made)}/priority`, naming({ priority: 12 }))
      await twins.ask("POST", "/api/projects", naming({ name: "Né ici", kind: "document" }))
      letGo(twins)
      await settled(id)
      letGo(twins, false)
      const { built } = await twins.ask("GET", (its) => chat(its(id)))
      const { messages } = built.body as { messages: { touches?: { action: string }[] }[] }
      expect(messages.at(-1)?.touches?.map(({ action }) => action)).toEqual(["created", "created"])
    })
  })

  test("its model, its name and its project are chosen, whatever was said in it", async () => {
    await twins.post(chat(talk, "model"), { model: " sonnet " })
    for (const model of ["a/b", "--dangerous", "a b"]) await twins.post(chat(talk, "model"), { model }, 400)
    await twins.post(chat(talk, "model"))
    await twins.post(chat(talk, "rename"), { title: "  Un   autre\nnom " })
    await twins.post(chat(talk, "rename"), { title: " " }, 400)
    await twins.post(chat(talk, "project"), { project: "" })
    await twins.post(chat("0123456789ab", "rename"), { title: "x" }, 404)
    await twins.post(chat("0123456789ab", "project"), { project: "x" }, 404)
    await twins.post(chat("0123456789ab", "delete"), {}, 404)
    await twins.post(chat(talk, `attachments/${dropped}/keep`))
    await twins.post(chat(older, "delete"))
    await twins.post(chat(older, "delete"), {}, 404)
    await twins.post("/api/chat/new", { like: talk })
    await twins.post("/api/chat/new", { like: "nobody" })
  })

  test("a recording needs the key that transcribes it, and words", async () => {
    const audio = { headers: { "Content-Type": "audio/webm" }, body: Buffer.from("audio") }
    await twins.ask("POST", "/api/chat/transcribe?lang=fr", audio, 503)
  })
})

test("the two boards hold the same rows", () => {
  // Where the Python keeps the copies of the pictures it draws; here the copy is the file alone.
  twins.expectSameTables("images")
})

/** The tools that write, on a board of tickets that wait: the same rows, the journal of the calls included. */
describe("the tools of the MCP server", () => {
  const board = home('[runner]\nlanguage = "fr"\n\n[web]\npassword = "long enough"\nemail = "salva@example.com"\n', { PONOS_WEB_TOKEN: TOKEN })
  const waits = seed(board, "waiting")
  const writer = waits["writing"] ?? ""
  let both: Twins
  beforeAll(async () => {
    both = await Twins.of(board, { Authorization: `Bearer ${TOKEN}` }, deafDaemon)
  }, 60_000)

  type Args = Record<string, unknown>
  const tool = async (name: string, args: Args | ((its: Of) => Args) = {}) => both.tool(writer, name, args)
  const refused = async (name: string, args: Args | ((its: Of) => Args) = {}) => both.tool(writer, name, args, true)
  const data = ({ python, built }: Awaited<ReturnType<typeof tool>>) => {
    const drawn = ({ structuredContent }: typeof python) => String(structuredContent?.["id"])
    return { python: drawn(python), built: drawn(built) }
  }
  const status = (id: string) => both.rows("tickets").built.find((row) => row["id"] === id)?.["status"]

  test("a task is created as a draft, whatever is said of it", async () => {
    const made = await tool("create_task", {
      title: "  Boutique — Ranger  ",
      description: "Le brief.",
      project: "BOUTIQUE",
      type: "code",
      priority: 80,
      goal: "vendre",
      model: "fable",
      effort: "max",
      on: "Quand c'est fait, préviens.",
      validation: "forced",
      scheduled: "2040-01-02 09:00",
      after: [waits["ready"]],
    })
    expect(made.built.structuredContent).toMatchObject({ status: "draft", project: "Boutique", goal: "Vendre", scheduled: expect.stringContaining("2040-01-02T09:00") })
    const nude = data(await tool("create_task", { title: "Nu" }))
    await tool("create_task", (its) => ({ title: "Ensuite", after: [its(nude)], project: null }))
    await tool("get_task", (its) => ({ task: its(data(made)) }))
    for (const args of [
      { title: "  " },
      { title: "x", project: "Nulle part" },
      { title: "x", goal: "Nulle part" },
      { title: "x", scheduled: "bientôt" },
      { title: "x", after: ["PON-9999"] },
      { title: "x", priority: 101 },
      { title: "x", type: "poem" },
      { description: "sans titre" },
    ]) {
      await refused("create_task", args)
    }
  })

  test("a task is corrected after the fact, by any form of its id", async () => {
    const { built } = await tool("update_task", {
      task: waits["ready"]?.toUpperCase(),
      title: "Prêt, corrigé",
      description: "Une mission **réécrite**.",
      on: "Quand elle passe à review, dis-le.",
      priority: 81,
      model: "fable",
      effort: "max",
      type: "code",
      subtype: "bug",
      validation: "forced",
      project: "boutique",
      scheduled: "",
      after: [],
    })
    expect(built.structuredContent?.["changed"]).toHaveLength(12)
    const task = waits["ready"]?.slice(-8)
    await tool("update_task", { task, on: "", model: "", effort: "", validation: "", subtype: "", project: "" })
    await refused("update_task", { task })
    await refused("update_task", { task, title: " " })
    await refused("update_task", { task, project: "Nulle part" })
    await refused("update_task", { task, after: [task] })
    await refused("update_task", { task: waits["review"], type: "writing", subtype: "bug" })
    await both.ask("GET", `/api/tickets/${waits["ready"]}/transitions`)
  })

  test("a task in progress keeps what its session was given", async () => {
    const going = both.rows("tickets").built.find((row) => row["status"] === "progress")?.["id"]
    await refused("update_task", { task: going, title: "Autre" })
    await tool("update_task", { task: going, priority: 12 })
    await refused("delete_task", { task: going })
    await refused("delete_task", { task: going, confirm: true })
  })

  test("a task moves, but never to what starts a session or merges", async () => {
    const task = waits["quiet"]
    await tool("move_task", { task, status: "paused", from: "blocked" })
    await expect.poll(() => status(task ?? "")).toBe("paused")
    await refused("move_task", { task, status: "draft", from: "blocked" })
    await tool("move_task", { task, status: "paused" })
    for (const column of ["ready", "running", "validated", "done"]) await refused("move_task", { task, status: column })
    await refused("move_task", { task })
  })

  test("a comment, and an answer that starts the session again", async () => {
    await tool("comment_task", { task: waits["review"], text: "À relire demain." })
    await refused("comment_task", { task: waits["review"], text: "  " })
    await refused("answer_question", { task: waits["review"], answer: "oui" })
    await refused("answer_question", { task: waits["asked"], answer: "  " })
    await tool("answer_question", { task: waits["asked"], answer: "2" })
    expect(status(waits["asked"] ?? "")).toBe("blocked")
    const { built } = await tool("answer_question", { task: waits["asked"], answer: "Dokploy", ready: true })
    expect(built.structuredContent).toMatchObject({ status: "ready" })
    await expect.poll(() => status(waits["asked"] ?? "")).toBe("ready")
    await both.ask("GET", `/api/tickets/${waits["asked"]}/talk`)
  })

  test("a solution applied, said on the ticket as coming from the MCP", async () => {
    await tool("apply_solution", { task: waits["options"], solution: "option", number: 2 })
    await tool("apply_solution", { task: waits["split"], solution: "split", titles: ["Un", "Deux"] })
    await tool("apply_solution", { task: waits["accepted"], solution: "validate" })
    await refused("apply_solution", { task: waits["review"], solution: "nothing" })
    await refused("apply_solution", { task: waits["crashed"], solution: "instruct", text: " " })
    await expect.poll(() => status(waits["accepted"] ?? "")).toBe("validated")
    await refused("apply_solution", { task: waits["accepted"], solution: "validate" })
    await both.ask("GET", `/api/tickets/${waits["options"]}/talk`)
  })

  test("a launch is a preview, until it is confirmed", async () => {
    const tasks = [waits["quiet"], waits["quiet"]?.slice(-8), waits["review"], "PON-9999", " "]
    const { built } = await tool("launch_task", { tasks })
    expect(built.structuredContent).toMatchObject({ launched: false, tasks: [{ title: "Mis de côté" }], refused: [{ status: "review" }, { title: "" }] })
    expect(status(waits["quiet"] ?? "")).toBe("paused")
    await tool("launch_task", { tasks, confirm: true })
    await expect.poll(() => status(waits["quiet"] ?? "")).toBe("ready")
    await both.ask("GET", `/api/tickets/${waits["quiet"]}/audit`)
    await tool("launch_task", { tasks: [waits["review"]] })
    await refused("launch_task", { tasks: [waits["review"]], confirm: true })
    await refused("launch_task", { tasks: [" "] })
    await refused("launch_task", { tasks: Array.from({ length: 51 }, (_, index) => `T-${index}`) })
    await both.post("/api/settings", { settings: { "web.assistant_launches": false } })
    await refused("launch_task", { tasks: [waits["quiet"]] })
    await both.post("/api/settings", { settings: { "web.assistant_launches": null } })
  })

  test("a task is deleted once confirmed, and is gone", async () => {
    const task = waits["given_up"]
    expect((await tool("delete_task", { task })).built.structuredContent).toMatchObject({ deleted: false, preview: true })
    expect(status(task ?? "")).toBe("blocked")
    expect((await tool("delete_task", { task, confirm: true })).built.structuredContent).toMatchObject({ deleted: true })
    expect(status(task ?? "")).toBeUndefined()
    await refused("delete_task", { task })
  })

  test("a goal is written, let go, and ties tasks", async () => {
    const seen = data(await tool("create_goal", { name: " Hermez se voit ", criterion: "On en parle", due: "2027-06-01", priority: 70, projects: ["boutique"] }))
    await tool("update_goal", (its) => ({ goal: its(seen), description: "Partout", due: "", projects: [] }))
    await tool("update_goal", { goal: "hermez se VOIT", name: "Hermez se voit partout" })
    const tasks = [waits["ready"], waits["review"]]
    await tool("set_task_goal", { tasks, goal: "Hermez se voit partout" })
    await refused("set_task_goal", { tasks: [waits["ready"], "PON-9999"], goal: "" })
    await tool("set_task_goal", { tasks: [waits["ready"]], goal: "" })
    await tool("list_goals")
    expect((await tool("update_goal", (its) => ({ goal: its(seen), active: false }))).built.structuredContent).toMatchObject({ active: false })
    await tool("update_goal", (its) => ({ goal: its(seen), active: true }))
    await tool("create_goal", { name: "Éteint", active: false })
    for (const args of [{ name: " " }, { name: "x", due: "demain" }, { name: "x", due: "2027-02-31" }, { name: "x", projects: ["Nulle part"] }]) {
      await refused("create_goal", args)
    }
    await refused("update_goal", { goal: "Vendre" })
    await refused("update_goal", { goal: "Vendre", name: "" })
    await refused("update_goal", { goal: "Nulle part", name: "x" })
    await refused("set_task_goal", { tasks: [] , goal: "Vendre" })
    await refused("set_task_goal", { tasks })
  })

  test("a schedule is born turned off and to be reviewed, and serves a goal by its name", async () => {
    const made = await tool("create_schedule", {
      name: "Blog",
      cadence: "Weekly",
      day: "Monday",
      at: "09:00",
      project: "Boutique",
      goal: "vendre",
      description: "Écris l'article.",
      type: "writing",
      model: "opus",
      effort: "max",
      priority: 30,
      on: "Préviens-moi.",
    })
    expect(made.built.structuredContent).toMatchObject({ active: false, problem: "" })
    const schedule = data(made)
    const { built } = await tool("list_schedules")
    expect(built.structuredContent?.["schedules"]).toMatchObject([{ active: false, to_review: true, goal: "Vendre", description: "Écris l'article." }])
    await tool("update_schedule", (its) => ({ schedule: its(schedule), cadence: "Daily", at: "10:30", goal: "", project: "", name: "Journal", description: "Autre" }))
    await refused("update_schedule", (its) => ({ schedule: its(schedule) }))
    await refused("update_schedule", (its) => ({ schedule: its(schedule), active: true }))
    await refused("update_schedule", (its) => ({ schedule: its(schedule), goal: "Nulle part" }))
    await refused("update_schedule", { schedule: NOBODY, name: "x" })
    await refused("create_schedule", { name: " ", cadence: "Daily" })
    await refused("create_schedule", { name: "x", cadence: "Yearly" })
    await tool("create_schedule", { name: "Sans heure", cadence: "Monthly", day: "31" })
    // A goal deleted since is said, and the schedule stays.
    await tool("update_schedule", (its) => ({ schedule: its(schedule), goal: "Éteint" }))
    expect((await tool("list_schedules")).built.structuredContent?.["schedules"]).toMatchObject([{ goal_lost: true }, {}])
  })

  test("an idea is written and sorted, and none is deleted", async () => {
    const written = data(await tool("create_idea", { title: "Un thème", description: "Sombre.", project: "Boutique", category: "ux" }))
    await tool("create_idea", { title: "Un outil", kind: "project" })
    for (const state of ["keep", "discard", "new", "ticket", "ticket"]) await tool("set_idea_state", (its) => ({ idea: Number(its(written)), state }))
    await refused("set_idea_state", (its) => ({ idea: Number(its(written)), state: "discard" }))
    await refused("set_idea_state", { idea: 9999, state: "keep" })
    await refused("set_idea_state", { idea: 1, state: "delete" })
    await refused("create_idea", { title: " " })
  })

  test("a memory waits to be accepted, and one known is not proposed twice", async () => {
    const text = "Les captures sont en sombre."
    expect((await tool("propose_memory", { text })).built.structuredContent).toMatchObject({ status: "proposed" })
    await refused("propose_memory", { text })
    await refused("propose_memory", { text: " " })
    await tool("propose_memory", { text: "Le dépôt se teste avec pnpm.", kind: "project", project: "boutique" })
  })

  test("a project of writing is created and changed, field by field", async () => {
    const made = await tool("create_project", { name: " Carnet ", icon: "📓", description: "Des notes", site: "https://carnet.example", brief: "Sois bref." })
    expect(made.built.structuredContent).toMatchObject({ name: "Carnet", kind: "document", archived: false })
    const notebook = data(made)
    await tool("update_project", (its) => ({ project: its(notebook), name: "Carnets", brief: "Sois clair." }))
    await tool("update_project", { project: "carnets", name: "Carnets", site: "", icon: "https://pictures.example/a.png" })
    await tool("update_project", { project: "carnets", archived: true })
    await tool("update_project", { project: "carnets", archived: false, description: "" })
    await tool("list_projects")
    for (const args of [
      { name: "" },
      { name: "boutique" },
      { name: "x", site: "pas un site" },
      { name: "x", icon: "abc" },
      { name: "x", icon: "http://" },
      { name: "x", path: "/a", repository: "a/b" },
      { name: "x", path: "relative" },
      { name: "x", path: "/nowhere" },
      { name: "x", repository: "pas un dépôt" },
    ]) {
      await refused("create_project", args)
    }
    for (const args of [{}, { name: "Boutique" }, { icon: "" }, { path: "" }, { repository: " " }, { path: "/a", repository: "a/b" }, { path: "/nowhere" }, { site: "x" }]) {
      await refused("update_project", { project: "Carnets", ...args })
    }
  })

  test("Ponos is paused in the client's name, and resumed", async () => {
    expect((await tool("pause_runner", { until: "2040-01-02 09:00" })).built.structuredContent).toMatchObject({ pause: { by: "Auteur", mode: "drain" } })
    await tool("runner_status")
    await refused("pause_runner", { until: "hier" })
    await tool("resume_runner")
    await tool("resume_runner")
  })

  test("a client that reads writes nothing, and that it tried is written down", async () => {
    const { built } = await both.tool(waits["reading"] ?? "", "create_task", { title: "x".repeat(600) }, true)
    expect(built.content[0]?.text).toContain("lecture")
    const last = both.rows("mcp_calls").built.at(-1)
    expect(last).toMatchObject({ name: "Lecteur", tool: "create_task", outcome: "refused: no write scope" })
    expect(JSON.parse(String(last?.["arguments"]))).toEqual({ title: `${"x".repeat(500)}…` })
  })

  test("the two boards hold the same rows, and the same journal of the calls", () => {
    expect(both.rows("mcp_calls").built.length).toBeGreaterThan(100)
    both.expectSameTables("images")
  })
})
