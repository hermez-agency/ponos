/** The contract of what is written: what the console answers, and every row its database holds at the end. */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { scheduling } from "@ponos/db"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { type Answer, ask, deafDaemon, type Home, home, seed } from "./support.ts"
import { answering, letGo, Served, told, type ToldSession } from "./desk.ts"

const TOKEN = "a-token-somebody-chose"
const at = home('[web]\nurl = "https://ponos.example"\n\n[runner]\nlanguage = "fr"\n', { PONOS_WEB_TOKEN: TOKEN })
const { project, beta, ticket, second, public: publicId, goal, hook, key, workflow, run, over, entry, files, dropped } = seed(at)
/** Two conversations of before. */
const [talk, older] = ["a".repeat(12), "b".repeat(12)] as const
const KEY = { Authorization: `Bearer ${TOKEN}` }
const NOBODY = "0".repeat(32)

// The assistant's own memory files: a workspace that is not said is the home's.
const memories = join(at.config, "memories")
mkdirSync(memories, { recursive: true })

let served: Served
beforeAll(async () => {
  served = await Served.on(at, KEY)
}, 60_000)

const said = ({ body }: Answer, name: string) => String((body as Record<string, unknown>)[name])
const idOf = (answer: Answer) => said(answer, "id")

/** Until the database says so: a move is written a moment after it is answered. */
async function until(table: string, enough: (rows: Record<string, unknown>[]) => boolean): Promise<void> {
  await expect.poll(() => enough(served.rows(table)), { timeout: 10_000, interval: 50 }).toBe(true)
}

const path = (name: string) => `/api/tickets/${ticket}/${name}`

describe("tickets", () => {
  test("a ticket is opened with all that a form says of it", async () => {
    const made = await served.post("/api/tickets", {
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
    await served.ask("GET", `/api/tickets/${id}/audit`)
    await served.post("/api/tickets", { title: "Nu" })
    await served.post("/api/tickets", { title: 12, scheduled: "2040-01-02T09:00+01:00", ready: "yes", type: "writing", plan: true, subtype: "bug" })
    await served.post("/api/tickets", { title: "Après", after: `${publicId}, ${second}`, project: "beta", validation: "inherit" })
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
    await served.post("/api/tickets", body, status)
  })

  test("each thing a ticket says is changed on its own", async () => {
    await served.post(path("priority"), { priority: 12 })
    await served.post(path("priority"), {})
    await served.post(path("priority"), { priority: "beaucoup" }, 400)
    await served.post(path("model"), { model: " opus " })
    await served.post(path("effort"), { effort: "HIGH" })
    await served.post(path("effort"), { effort: "huge" }, 400)
    await served.post(path("validation"), { validation: "off" })
    await served.post(path("validation"), { validation: "?" }, 400)
    await served.post(path("goal"), { goal })
    await served.post(path("goal"), { goal: "" })
    await served.post(path("goal"), { goal: NOBODY }, 404)
    await served.post(path("on"), { on: " Crée la suite. " })
    await served.ask("GET", path("transitions"))
    await served.post(path("result"), { text: "Livré, avec npm-façade-123456." })
    await served.post(path("result"), { text: "Livré, relu." })
    await served.post(path("result"), { text: "  " }, 400)
    await served.post(path("project"), { project: "beta" })
    await served.post(path("project"), { project: "Bta" }, 422)
    await served.post(path("project"), {})
    await served.post(path("project"), { project })
    await served.ask("GET", path("audit"))
  })

  test("a date and another ticket hold it back, and let it go", async () => {
    await served.post(path("scheduled"), { scheduled: "2040-01-02 09:00" })
    expect(served.rows("tickets").find((row) => row["id"] === ticket)?.["status"]).toBe("waiting")
    await served.post(path("scheduled"), { scheduled: "2020-01-02 09:00" }, 400)
    await served.post(path("scheduled"), {})
    await served.post(path("after"), { after: [second] })
    await served.post(`/api/tickets/${second}/after`, { after: publicId }, 400)
    await served.post(path("after"), { after: [publicId] }, 400)
    await served.post(path("after"), { after: ["nothing"] }, 400)
    await served.post(path("after"), { after: [] })
  })

  test("a ticket nobody has is not there, whatever is asked of it", async () => {
    for (const name of ["scheduled", "after", "validation", "project"]) await served.post(`/api/tickets/PON-999/${name}`, {}, 404)
    await served.post("/api/tickets/PON-999/result", { text: "x" }, 404)
    await served.post("/api/tickets/PON-999/priority", { priority: 1 }, 502)
  })

  test("a move is answered at once, and on the board a moment later", async () => {
    await served.post(`/api/tickets/${ticket}/status`, { column: "somewhere" }, 400)
    await served.post(`/api/tickets/${ticket}/status`, { column: "review", from: "ready" })
    await until("sync_journal", (rows) => rows.length === 1)
    // The page showed it ready, and it is not any more: left as it is, and said.
    await served.post(`/api/tickets/${ticket}/status`, { column: "done", from: "ready" })
    await until("sync_journal", (rows) => rows.length === 2)
    await served.post("/api/refresh")
    await served.post(`/api/tickets/${ticket}/status`, { column: "done", from: "review" })
    await until("sync_journal", (rows) => rows.length === 3)
    await served.post(`/api/tickets/${ticket}/scheduled`, { scheduled: "+2h" }, 400)
    await served.post(`/api/tickets/${ticket}/after`, { after: [] }, 400)
    await served.post(`/api/tickets/${ticket}/validation`, { validation: "on" }, 400)
  })
})

describe("Ponos as a whole", () => {
  test("a pause is changed, ended, and refused an end nobody can read", async () => {
    await served.post("/api/runner/pause", { mode: "now", until: "2040-01-02T09:00:00+01:00" })
    await served.ask("GET", "/api/runner")
    await served.post("/api/runner/pause", { mode: "later" }, 400)
    await served.post("/api/runner/pause", { until: "hier" }, 400)
    await served.post("/api/runner/resume")
    await served.post("/api/runner/resume")
    await served.post("/api/runner/pause")
    await served.post("/api/runner/resume")
  })

  test("the bell is read, one line or all of them", async () => {
    await served.post("/api/notifications/read", { id: "x" }, 400)
    await served.post("/api/notifications/read", { id: 2 })
    await served.post("/api/notifications/read")
  })

  test("the context is replaced", async () => {
    await served.post("/api/context", { text: "  Réponds en français.\n\nJamais npm-façade-123456.  " })
    await served.ask("GET", "/api/context")
    await served.post("/api/context", { text: ["x"] }, 400)
  })
})

const memoryFile = (type: string, text: string) => `---\nname: x\ndescription: "${text}"\nmetadata:\n  type: ${type}\n---\n\ncorps\n`

describe("the memory", () => {
  test("a fact is added once, changed, and decided on", async () => {
    await served.post("/api/memories", { text: "  Un   fait\nneuf ", kind: "project", scope: project })
    await served.post("/api/memories", { text: "un FAIT, neuf !", scope: project }, 400)
    await served.post("/api/memories", { text: "Partout.", scope: "global" })
    await served.post("/api/memories", { text: " " }, 400)
    await served.post("/api/memories", { text: "x", kind: "poem" }, 400)
    await served.post("/api/memories", { text: "x", scope: 3 }, 400)
    // The last one written comes first, to the second: the change is given one of its own.
    await new Promise((later) => setTimeout(later, 1000))
    await served.ask("PUT", "/api/memories/1", { body: { text: "Le dépôt se teste avec pnpm 10.", kind: "reference", scope: "" } })
    await served.ask("PUT", "/api/memories/1", { body: { text: "Partout" } }, 400)
    await served.ask("PUT", "/api/memories/99", { body: { text: "x" } }, 400)
    await served.ask("PUT", "/api/memories/x", {}, 400)
    await served.post("/api/memories/3/accept")
    await served.post("/api/memories/3/refuse")
    await served.post("/api/memories/3/forget", {}, 400)
    await served.ask("DELETE", "/api/memories/2")
    await served.ask("DELETE", "/api/memories/2", {}, 400)
    await served.post("/api/memories/options", { auto_accept: true })
    await served.post("/api/memories/options", { auto_accept: "yes" })
  })

  test("the assistant's files are imported once", async () => {
    const { state, environment } = served.home
    const root = environment["HOME"] ?? dirname(dirname(state))
    const folder = join(root, ".claude", "projects", root.replace(/[^A-Za-z0-9]/g, "-"), "memory")
    for (const place of [folder, join(`${dirname(dirname(folder))}/${`${root}/workspace`.replace(/[^A-Za-z0-9]/g, "-")}`, "memory")]) {
      mkdirSync(place, { recursive: true })
      writeFileSync(join(place, "MEMORY.md"), "- index\n")
      writeFileSync(join(place, "bare.md"), "sans en-tête")
      writeFileSync(join(place, "rog.md"), memoryFile("user", "Une ROG Ally X"))
      writeFileSync(join(place, "style.md"), memoryFile("feedback", "Des rapports courts"))
    }
    const built = await served.post("/api/memories/import")
    expect(built.body).toMatchObject({ imported: 2, importable: 1 })
    await served.post("/api/memories/import")
  })
})

const upload = (name: string, body: string, headers = {}) =>
  [`/api/library/upload?name=${encodeURIComponent(name)}&tags=Zoo,%20%C3%A9t%C3%A9&projects=${project},&description=Un%20%20plan`, { body, headers }] as const

describe("the library", () => {
  test("a file is sent, described and taken away", async () => {
    await served.ask("POST", ...upload("plan été.txt", "le plan"))
    await served.ask("POST", ...upload("plan.exe", "le plan"), 400)
    await served.ask("POST", ...upload("vide.txt", ""), 400)
    const file = `/api/library/${files[1]}`
    await served.ask("PUT", file, { body: { name: "relevé.txt", description: " Un  relevé ", tags: ["A", "a", "b"], projects: [project] } })
    await served.ask("PUT", file, { body: { tags: "x, y" } })
    await served.ask("PUT", file, { body: { name: "relevé.pdf" } }, 400)
    await served.ask("PUT", "/api/library/999", { body: { name: "x.txt" } }, 404)
    await served.ask("DELETE", file)
    await served.ask("DELETE", file, {}, 404)
  })
})

describe("the vault", () => {
  test("is locked until the password is typed, and closed again", async () => {
    await served.post("/api/vault", { name: "a", value: "secret-value" }, 403)
    await served.post("/api/vault/unlock", {}, 400)
    // From an address of its own, which has to wait after it.
    const elsewhere = { "X-Forwarded-For": "203.0.113.200" }
    await served.ask("POST", "/api/vault/unlock", { body: { password: "wrong" }, headers: elsewhere }, 403)
    await served.ask("POST", "/api/vault/unlock", { body: { password: TOKEN }, headers: { Origin: "https://evil.example" } }, 403)
    await served.post("/api/vault/unlock", { password: TOKEN })
  })

  test("an entry is written, changed and revoked, and its value never said", async () => {
    const made = await served.post("/api/vault", { name: "clé api", value: "valeur-très-secrète", projects: ["beta"], description: "Une clé" })
    const id = idOf(made)
    await served.post("/api/vault", { name: "clé api", value: "valeur-très-secrète" }, 400)
    await served.post("/api/vault", { name: "", value: "valeur-très-secrète" }, 400)
    await served.post("/api/vault", { name: "x", kind: "poem", value: "valeur-très-secrète" }, 400)
    await served.post("/api/vault", { name: "x", projects: "beta" }, 400)
    await served.post("/api/vault", { name: "Compte", kind: "login", user: "bob", password: "un autre mot", url: "https://x.example" })
    await served.ask("PUT", `/api/vault/${id}`, { body: { value: "autre-valeur-secrète", projects: [], expires: "2040-01-02" } })
    await served.ask("PUT", `/api/vault/${id}`, { body: { value: "abc" } }, 400)
    await served.ask("PUT", "/api/vault/nothing", { body: { description: "x" } }, 404)
    await served.ask("GET", `/api/vault/${id}/history`)
    await served.ask("DELETE", `/api/vault/${entry}`)
    await served.ask("DELETE", `/api/vault/${entry}`, {}, 404)
    await served.ask("GET", "/api/vault")
    await served.post("/api/vault/lock")
    await served.ask("DELETE", `/api/vault/${id}`, {}, 403)
  })
})

const sentry = (id: string) => ({ action: "created", data: { issue: { id, title: "Boom — npm-façade-123456", level: "error", project: { slug: "web" } } } })

describe("the triggers", () => {
  test("an event makes one ticket, and what is no event none", async () => {
    await served.post(`/api/hooks/${key}`, sentry("i1"), 201)
    await served.post(`/api/hooks/${key}`, sentry("i1"))
    await served.post(`/api/hooks/${key}`, { action: "resolved" })
    await served.post(`/api/hooks/${key}`, "{", 400)
    // A guess, from an address that has to wait after it.
    const guessing = { body: sentry("i2"), headers: { "X-Forwarded-For": "203.0.113.201" } }
    await served.ask("POST", `/api/hooks/${"x".repeat(32)}`, guessing, 404)
    await served.ask("POST", `/api/hooks/${key}`, guessing, 429)
    await served.ask("GET", "/api/triggers")
  })

  test("a trigger is made with its key, kept to its ceiling, and revoked", async () => {
    const made = await served.post("/api/triggers", {
      name: " Le  mien ",
      project,
      status: "ready",
      priority: 80,
      per_hour: 1,
      title: "{{ event.nom | sujet }} {{ liste }}",
      brief: "- Qui : {{ qui }}\n- Quoi : {{ quoi.0.nom }}\n- Rien : {{ rien }}\n\n\n\nFin {{ vrai }}",
    })
    const drawn = said(made, "key")
    const event = { sujet: "Bonjour", liste: [1, { a: "é" }], quoi: [{ nom: "ça" }], vrai: true }
    await served.post(`/api/hooks/${drawn}`, event, 201)
    await served.post(`/api/hooks/${drawn}`, event)
    await served.post(`/api/hooks/${drawn}`, { sujet: "Encore" }, 429)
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
      await served.post("/api/triggers", wrong, 400)
    }
    await served.post(`/api/triggers/${hook}/revoke`)
    await served.post(`/api/triggers/${hook}/revoke`, {}, 404)
    await served.ask("POST", `/api/hooks/${key}`, { body: sentry("i3"), headers: { "X-Forwarded-For": "203.0.113.202" } }, 404)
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
    const made = idOf(await served.post("/api/workflows", { name: " Un  flux ", project, nodes, edges }))
    await served.post(`/api/workflows/${made}`, { name: "Renommé" })
    const launched = idOf(await served.post(`/api/workflows/${made}/launch`))
    await served.post(`/api/workflows/${made}/delete`, {}, 400)
    await served.post(`/api/workflow-runs/${launched}/stop`)
    await served.post(`/api/workflow-runs/${launched}/stop`, {}, 400)
    const from = idOf(await served.post(`/api/tickets/${ticket}/workflows`, { workflow }))
    await served.ask("GET", `/api/workflow-runs/${from}`)
    await served.post(`/api/workflows/${made}/delete`)
    await served.post(`/api/workflow-runs/${run}/stop`)
    await served.post(`/api/workflow-runs/${over}/stop`, {}, 400)
    await served.post(`/api/workflow-runs/${NOBODY}/stop`, {}, 404)
    for (const what of ["", "/delete", "/launch"]) await served.post(`/api/workflows/${NOBODY}${what}`, {}, 404)
  })

  test("one that was stopped is taken up again at a step it had reached, and each names the other", async () => {
    const made = idOf(await served.post("/api/workflows", { name: "Repris", project, nodes, edges }))
    const first = idOf(await served.post(`/api/workflows/${made}/launch`))
    const its = `/api/workflow-runs/${first}`
    const read = async (id: string) => (await served.ask("GET", `/api/workflow-runs/${id}`)).body as Record<string, unknown> & { steps: object[] }
    expect((await read(first)).steps[0], "not while it goes").not.toHaveProperty("replays")
    await served.post(`${its}/resume`, { node: "a" }, 400)
    await served.post(`${its}/stop`)
    expect((await read(first)).steps[0]).toMatchObject({ node: "a", status: "pending", kept: false, replays: ["a", "s", "b"] })
    await served.post(`${its}/resume`, { node: "b" }, 400)
    await served.post(`${its}/resume`, {}, 400)
    await served.post(`/api/workflow-runs/${NOBODY}/resume`, { node: "a" }, 404)
    const again = idOf(await served.post(`${its}/resume`, { node: "a" }))
    expect(await read(again)).toMatchObject({ status: "running", resumed_from: { id: first, status: "stopped", node: "a", title: "Écrire" } })
    expect(await read(first)).toMatchObject({ status: "stopped", resumed_by: [{ id: again, status: "running", node: "a" }] })
    const { body } = await served.ask("GET", `/api/workflow-runs/${again}/steps/a`)
    expect(body).toEqual({ brief: "Écris.", context: [], result: "" })
    await served.ask("GET", `/api/workflow-runs/${again}/steps/z`, {}, 404)
    await served.post(`/api/workflow-runs/${again}/stop`)
    await served.post(`/api/workflows/${made}/delete`)
  })

  test("a prompt's settings are kept, read back, and shown on its execution", async () => {
    const settings = { kind: "external", model: "sonnet", effort: "high", validation: "forced" }
    const drawn = [{ ...nodes[0], ...settings }, { ...nodes[1], ...settings }, { ...nodes[2], kind: "", effort: "max", validation: "inherit" }]
    const made = idOf(await served.post("/api/workflows", { name: "Réglé", project, nodes: drawn, edges }))
    const read = await served.ask("GET", `/api/workflows/${made}`)
    const [first, which, last] = (read.body as { nodes: object[] }).nodes
    expect(first).toMatchObject(settings)
    expect(which).not.toHaveProperty("kind")
    expect(last).toMatchObject({ effort: "xhigh" })
    expect(last).not.toHaveProperty("validation")
    const launched = idOf(await served.post(`/api/workflows/${made}/launch`))
    const going = await served.ask("GET", `/api/workflow-runs/${launched}`)
    expect((going.body as { nodes: object[] }).nodes[0]).toMatchObject(settings)
    await served.post(`/api/workflow-runs/${launched}/stop`)
    await served.post(`/api/workflows/${made}/delete`)
  })

  test("one is recognised by its icon and its description, and its copy starts without its executions", async () => {
    const look = { icon: "rocket", color: "green", description: "Du brouillon à la publication." }
    const made = idOf(await served.post("/api/workflows", { name: "Annonce", project, nodes, edges, ...look }))
    const launched = idOf(await served.post(`/api/workflows/${made}/launch`))
    await served.post(`/api/workflow-runs/${launched}/stop`)
    const schedule = idOf(await served.post("/api/schedules", { name: "Chaque lundi", cadence: "Weekly", day: "Monday", at: "09:00", workflow: made }))
    const listed = async (id: string) => {
      const { body } = await served.ask("GET", "/api/workflows")
      return (body as { workflows: Record<string, unknown>[] }).workflows.find((one) => one["id"] === id)
    }
    expect(await listed(made)).toMatchObject({
      ...look,
      runs: [{ id: launched, status: "stopped" }],
      schedules: [{ id: schedule, name: "Chaque lundi", active: false }],
    })
    expect(await listed(workflow ?? ""), "one from before").not.toHaveProperty("icon")

    const copy = idOf(await served.post(`/api/workflows/${made}/duplicate`, { name: "Annonce (copie)" }))
    const [original, its] = [await listed(made), await listed(copy)]
    expect(its).toMatchObject({ name: "Annonce (copie)", project, ...look, runs: [], schedules: [] })
    expect(its).not.toHaveProperty("last_run")
    expect([its?.["nodes"], its?.["edges"]]).toEqual([original?.["nodes"], original?.["edges"]])
    await served.post(`/api/workflows/${NOBODY}/duplicate`, {}, 404)
    await served.post(`/api/schedules/${schedule}/delete`)
    for (const id of [made, copy]) await served.post(`/api/workflows/${id}/delete`)
  })

  test.each<[string, unknown]>([
    ["an unknown icon", { name: "x", nodes: [], edges: [], icon: "unicorn" }],
    ["an unknown colour", { name: "x", nodes: [], edges: [], color: "#ff0000" }],
    ["an unknown type", { name: "x", nodes: [{ ...nodes[0], kind: "poem" }] }],
    ["an unknown effort", { name: "x", nodes: [{ ...nodes[0], effort: "huge" }] }],
    ["an unknown validation", { name: "x", nodes: [{ ...nodes[0], validation: "maybe" }] }],
    ["no name", { nodes, edges }],
    ["no list", { name: "x", nodes: 3 }],
    ["a fourth type", { name: "x", nodes: [{ id: "a", type: "http" }] }],
    ["one id twice", { name: "x", nodes: [nodes[0], nodes[0]] }],
    ["too many nodes", { name: "x", nodes: Array.from({ length: 21 }, (_, id) => ({ id: String(id), type: "prompt" })) }],
  ])("a graph with %s is not kept", async (_, body) => {
    await served.post("/api/workflows", body, 400)
  })

  test.each<[string, object]>([
    ["nothing in it", {}],
    ["no text", { nodes: [{ id: "a", type: "prompt", title: "Vide" }] }],
    ["two starts", { nodes: [nodes[0], nodes[2]] }],
    ["a loop", { nodes: [nodes[0], nodes[2]], edges: [{ source: "a", target: "b", output: "next" }, { source: "b", target: "a", output: "next" }] }],
    ["a link from nowhere", { nodes: [nodes[0], nodes[2]], edges: [{ source: "a", target: "b", output: "yes" }] }],
    ["an unnamed output", { nodes: [{ id: "s", type: "switch", text: "Où ?", outputs: [{ id: "o", label: " " }] }] }],
  ])("a workflow with %s is kept, and not launched", async (_, graph) => {
    const made = idOf(await served.post("/api/workflows", { name: "Brouillon", ...graph }))
    await served.post(`/api/workflows/${made}/launch`, {}, 400)
  })
})

describe("the goals", () => {
  test("one is written, given its tickets, and deleted", async () => {
    await served.ask("GET", "/api/board")
    const form = { description: "Pourquoi", criterion: "Dix clients", due: "2040-01-02", status: "En cours", priority: "70" }
    const made = idOf(await served.post("/api/goals", { name: "  Dix clients  ", ...form, projects: [project], tickets: [ticket] }))
    await served.post(`/api/goals/${made}`, { tickets: [second] })
    await served.post(`/api/goals/${made}`, { tickets: [second, NOBODY] })
    await served.post(`/api/goals/${made}`, { name: "Vingt", priority: "", projects: [], due: "" })
    await served.ask("GET", "/api/goals")
    await served.post(`/api/goals/${goal}`, { tickets: [second], status: "Atteint" })
    await served.post(`/api/goals/${goal}`, { tickets: [] })
    await served.post(`/api/goals/${made}/delete`)
    await served.post(`/api/goals/${made}/delete`, {}, 404)
    await served.ask("GET", "/api/goals")
  })

  test("one that does not hold is refused, and leaves nothing behind", async () => {
    await served.post("/api/goals", { name: " " }, 400)
    await served.post("/api/goals", { name: "Refusé", priority: 300 }, 400)
    await served.post(`/api/goals/${goal}`, {}, 400)
    await served.post(`/api/goals/${goal}`, { name: "" }, 400)
    await served.post(`/api/goals/${NOBODY}`, { tickets: [ticket] }, 404)
    await served.post(`/api/goals/${NOBODY}`, { description: "x" }, 502)
    await served.post(`/api/goals/${NOBODY}/delete`, {}, 404)
    await served.ask("GET", "/api/goals")
  })
})

test("a schedule deleted is off the board, and nothing is born of it", async () => {
  const made = idOf(await served.post("/api/schedules", { name: "Le lundi", cadence: "Weekly", day: "Monday", at: "09:00" }))
  await served.ask("GET", `/api/schedules/${made}/activity`)
  await served.post(`/api/schedules/${made}/delete`)
  await served.post(`/api/schedules/${made}/delete`, {}, 404)
  await served.ask("GET", `/api/schedules/${made}/activity`, {}, 404)
  await served.post(`/api/schedules/${NOBODY}/delete`, {}, 404)
})

/** Something of the first project's. */
const of = (name: string) => `/api/projects/${project}/${name}`

/** A folder of this home, a git repository when it is asked. */
function folderOf(name: string, git = true): string {
  const root = join(dirname(dirname(served.home.state)), name)
  mkdirSync(join(root, git ? ".git" : "."), { recursive: true })
  return root
}

const save = (settings: object, more: object = {}, status = 200) => served.post("/api/settings", { settings, ...more }, status)
const file = ({ config }: Home) => readFileSync(join(config, "config.toml"), "utf8")

describe("the projects", () => {
  const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(32)])
  const png = { headers: { "Content-Type": "image/png" }, body: PNG }

  test("one is created, changed, and its brief rewritten", async () => {
    const made = idOf(
      await served.post("/api/projects", {
        name: "  Un   projet ",
        description: "Pour voir",
        repository: "git@github.com:acme/shop.git",
        site: "https://shop.example",
        content: "# Le brief\n\n- un\n- deux",
      }),
    )
    await served.post("/api/projects", { name: "Des mots", kind: "document", repository: "acme/shop", path: "/x" })
    await served.ask("GET", `/api/projects/${made}/brief`)
    const base = said(await served.ask("GET", `/api/projects/${made}`), "version")
    await served.post(`/api/projects/${made}`, { name: "Renommé", description: "", site: "" })
    await served.post(`/api/projects/${made}`, { content: "Autre brief", base })
    await served.post(`/api/projects/${made}`, { content: "Trop tard", base: "0".repeat(64) }, 409)
    await served.post(`/api/projects/${made}`, { shelved: true })
    await served.post(`/api/projects/${made}`, { shelved: false, repository: "https://github.com/acme/other" })
    await served.post(`/api/projects/${made}`, {}, 400)
    await served.post(`/api/projects/${made}`, { name: " " }, 400)
    await served.ask("GET", "/api/projects")
  })

  test("what is changed goes to the column its page already has", async () => {
    await served.post(`/api/projects/${beta}`, { repository: "acme/other", description: "  Le  runner. " })
    const page = served.rows("board_pages").find(({ id }) => String(id).replaceAll("-", "") === beta)
    expect(JSON.stringify(page)).toContain("acme/other")
    expect(JSON.stringify(page)).not.toContain("Repository")
    await served.post(`/api/projects/${beta}`, { site: "ponos.dev" }, 400)
    await served.post(`/api/projects/${beta}`, { kind: "code", repository: "", path: "" }, 400)
    await served.post(`/api/projects/${beta}`, { kind: "document", repository: "acme/other" })
    await served.post(`/api/projects/${beta}`, { kind: "code", repository: "acme/beta" })
    await served.post(`/api/projects/${NOBODY.replaceAll("0", "a")}`, { name: "x" }, 502)
  })

  test("a folder of this machine is one only when it is a git repository", async () => {
    const [kept, bare] = [folderOf("depot"), folderOf("vide", false)]
    await served.post("/api/projects", { name: "Vide", path: bare }, 400)
    await served.ask("GET", `/api/projects/check?path=${encodeURIComponent(bare)}`)
    // Without `origin`, both say the folder; and only the daemon could have said one.
    await served.ask("GET", `/api/projects/check?path=${encodeURIComponent(kept)}`)
    await served.post("/api/projects", { name: "Dossier", path: `${kept}/`, repository: "acme/depot" })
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
    await served.post("/api/projects", body, 400)
  })

  test("its pictures: sent, pointed at, an emoji, or none", async () => {
    for (const slot of ["cover", "icon"]) {
      await served.ask("POST", of(`image/${slot}`), png)
      const { headers } = await served.ask("GET", of(`image/${slot}`))
      expect(headers["content-security-policy"]).toMatchSnapshot()
    }
    await served.post(of("image/icon"), { emoji: "🛒" })
    await served.post(of("image/cover"), { url: "https://pictures.invalid/a.png" })
    await served.post(of("image/cover"), { remove: true })
    await served.post(of("image/cover"), { emoji: "🛒" }, 400)
    await served.post(of("image/cover"), { url: "ftp://x/a.png" }, 400)
    await served.post(of("image/cover"), {}, 400)
    await served.ask("POST", of("image/cover"), { headers: { "Content-Type": "image/png" }, body: "" }, 413)
    await served.ask("POST", of("image/cover"), { headers: { "Content-Type": "image/tiff" }, body: "du texte" }, 400)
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
      { prefix: { value: "abc" }, setup: { command: "" } },
    ]
    for (const settings of saved) await served.post(of("settings"), settings)
  })

  test("a prefix alone is kept", async () => {
    const asked = { headers: { Authorization: `Bearer ${TOKEN}` }, body: { prefix: { value: "ABC" } } }
    const { body, status } = await ask(served.address, "POST", of("settings"), asked)
    expect(status).toBe(200)
    expect(body).toMatchObject({ prefix: { value: "ABC" } })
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
    const refused = await served.ask("POST", of("settings"), { body }, 400)
    expect(refused.body).toHaveProperty("error")
  })

  test("its notes are kept, edited and deleted", async () => {
    await served.post(of("notes"), { action: "add", text: "Les tests se lancent avec pnpm." })
    await served.post(of("notes"), { action: "add", text: "Une seconde." })
    await served.post(of("notes"), { action: "edit", index: 1, text: "Une autre." })
    await served.post(of("notes"), { action: "delete", index: 0 })
    await served.post(of("notes"), { action: "delete", index: 9 }, 400)
    await served.post(of("notes"), { action: "keep", text: "jamais proposée" }, 400)
    await served.post(of("notes"), { action: "drop", text: "jamais proposée" }, 400)
    await served.post(of("notes"), { action: "add", text: " " }, 400)
    await served.post(of("notes"), { action: "sing" }, 400)
    await served.post(of("notes"), { action: "edit", index: "1" }, 400)
    await served.ask("GET", of("notes"))
  })

  test("one is deleted once its name is typed, and its tickets are blocked or go with it", async () => {
    for (const trash_tickets of [false, true]) {
      const made = idOf(await served.post("/api/projects", { name: "À jeter", repository: "acme/x" }))
      await served.post("/api/tickets", { title: "Un ticket", project: made, ready: true })
      await served.post(`/api/projects/${made}/delete`, {}, 400)
      await served.post(`/api/projects/${made}/delete`, { confirm: "À jeter", trash_tickets })
      await served.post(`/api/projects/${made}/delete`, { confirm: "À jeter" }, 404)
    }
  })
})

test("a project whose ticket has a session in flight is not deleted", async () => {
  const made = idOf(await served.post("/api/projects", { name: "Au travail", kind: "document" }))
  const going = idOf(await served.post("/api/tickets", { title: "En vol", project: made }))
  const log = join(served.home.state, "logs", `20261224-100000-${going.replaceAll("-", "").slice(-8)}.jsonl`)
  writeFileSync(log, `${JSON.stringify({ type: "system", subtype: "init" })}\n`)
  // Nobody writes a log while no daemon runs: one is played by its lock.
  const daemon = scheduling(served.home.state)
  try {
    await served.post(`/api/projects/${made}/delete`, { confirm: "Au travail" }, 409)
  } finally {
    daemon.release()
  }
  rmSync(log)
  await served.post(`/api/projects/${made}/delete`, { confirm: "Au travail" })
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
    await served.ask("GET", "/api/settings")
    await save({ "notify.telegram.token": null })
    served.expectKept(file(served.home), "config.toml")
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
    const before = file(served.home)
    await served.post("/api/settings", body, 400)
    expect(file(served.home)).toBe(before)
  })
})

describe("a command, and an update", () => {
  test.each(["", ">", "nothing", "config", "service stop", "update", 'add "sans fin'])("%j is not run", async (line) => {
    await served.post("/api/command", { line, command: line }, 400)
  })

  test("nothing newer is known: there is nothing to install, nor to call off", async () => {
    await served.post("/api/update", {}, 409)
    await served.post("/api/update/cancel", {}, 409)
    const outside = { headers: { "X-Forwarded-For": "203.0.113.9" } }
    await served.ask("POST", "/api/update", outside, 403)
    await served.ask("POST", "/api/update/cancel", outside, 403)
  })
})

const chat = (id: string, name = "") => `/api/chat/${id}${name && `/${name}`}`
const isTitle = ({ prompt }: ToldSession) => prompt.startsWith("Give a title")
/** The sessions that answer, without those a title is asked of: one of these starts beside the turns, when it can. */
const answers = () => told(served.home).filter((one) => !isTitle(one))
/** The name of the message that waits there. */
const waiting = ({ body }: Answer, place: number) => (body as { queue: { id: string }[] }).queue[place]?.id ?? ""

/** The turn is ended, and the title asked for after the second is given. */
const settled = async (id: string) => {
  await expect
    .poll(async () => {
      const { body } = await ask(served.address, "GET", chat(id), { headers: KEY })
      const { busy, title, turns } = body as { busy: boolean; title: string; turns: number }
      return !busy && (turns < 2 || title === "Compter les tickets")
    }, { timeout: 20_000, interval: 50 })
    .toBe(true)
}
const shown = async (id: string) => {
  await served.ask("GET", chat(id))
  await served.ask("GET", chat(id, "agui"))
}
const say = async (id: string, text: string, more: object = {}) => {
  await served.post(chat(id), { text, ...more })
  await settled(id)
}
const begun = async (sessions: number) => {
  await expect.poll(() => answers().length >= sessions, { timeout: 20_000, interval: 20 }).toBe(true)
}
/** What the sessions were told, and how they were started. */
const keptSessions = () => {
  const sessions = answers().map(({ args, prompt }) => ({ prompt: prompt.replaceAll(served.address, "HERE"), args }))
  served.expectKept(sessions, "the sessions")
  return sessions
}

describe("the conversations", () => {
  test("without a session to answer, a message is refused and nothing is kept", async () => {
    const id = idOf(await served.post("/api/chat/new"))
    expect((await ask(served.address, "POST", chat(id), { headers: KEY, body: { text: "Bonjour" } })).status).toBe(503)
    await served.post(chat(id), { text: " " }, 400)
    await shown(id)
  })

  describe("with a session that answers", () => {
    let playing: Awaited<ReturnType<typeof answering>> | undefined
    beforeAll(async () => {
      playing = await answering(served)
    }, 30_000)
    afterAll(() => playing?.over())

    test("is said something, answered, and titled after two exchanges", async () => {
      const id = idOf(await served.post("/api/chat/new"))
      await say(id, "  Combien de tickets ?\nEt lesquels ?")
      await shown(id)
      await served.post(chat(id, "project"), { project: "  Été &   Co " })
      await served.post(chat(id, "read"))
      await say(id, "Et les brouillons ?")
      await settled(id)
      await shown(id)
      const sessions = keptSessions()
      expect(sessions[0]?.prompt).toMatch(/^You are the assistant of a ponos workspace/)
      expect(sessions[1]?.prompt).toBe("[This conversation is about the project “Été & Co”.]\n\nEt les brouillons ?")
    })

    test("in AG-UI, its last message is said again, and the session cut before it", async () => {
      const id = idOf(await served.post("/api/chat/new", { like: talk }))
      const saying = (text: string, name: string, more: object = {}, status = 200) => {
        const messages = [{ id: name, role: "user", parts: [{ type: "text", content: text }] }]
        return served.post(chat(id, "agui"), { threadId: id, runId: `run-${name}`, messages, ...more }, status)
      }
      await saying("Un", "one")
      await settled(id)
      await saying("Deux", "two")
      await settled(id)
      await saying("Trois", "three", { forwardedProps: { replaces: "one" } }, 400)
      await saying("Trois", "three", { forwardedProps: { replaces: "two" } })
      await settled(id)
      await shown(id)
      expect(keptSessions().at(-1)?.args).toContain("--resume-session-at")
      await saying("Un", "one", { threadId: "0123456789ab" }, 409)
      await saying("Un", "one", { messages: [{ role: "assistant", content: "Un" }] }, 400)
      await saying("Un", "one", { messages: 3 }, 400)
    })

    test("carries its files, which the library may keep", async () => {
      const id = idOf(await served.post("/api/chat/new"))
      const drop = (name: string, status = 200) =>
        served.ask("POST", `${chat(id, "attachments")}?name=${encodeURIComponent(name)}`, { headers: { "Content-Type": "image/png" }, body: Buffer.from("%PDF") }, status)
      const sheet = idOf(await drop("../devis été (2).pdf"))
      const gone = idOf(await drop("notes.txt"))
      await drop("page.html", 400)
      await served.post(chat(id, `attachments/${gone}/remove`))
      await served.post(chat(id, `attachments/${gone}/remove`), {}, 404)
      await served.post(chat(id, `attachments/${sheet}/keep`))
      await served.ask("GET", `/api/chat/attachments/${sheet}`)
      await served.post(chat(id), { text: "Lis-le", attachments: [gone] }, 404)
      await served.post(chat(id), { text: "", attachments: [sheet] })
      await settled(id)
      await shown(id)
      expect(keptSessions().at(-1)?.prompt).toContain("Attached to this message")
      await served.post(chat(id, "delete"))
      await served.ask("GET", `/api/chat/attachments/${sheet}`, {}, 404)
    })

    test("holds what waits behind a turn, and a Stop leaves it there", async () => {
      const id = idOf(await served.post("/api/chat/new"))
      const before = answers().length
      await served.post(chat(id), { text: "Un moment, attends" })
      await begun(before + 1)
      const first = waiting(await served.post(chat(id), { text: "Puis ceci" }), 0)
      const next = waiting(await served.post(chat(id), { text: "Et cela" }), 1)
      await served.post(chat(id, `queue/${first}/edit`), { text: "Puis ceci, relu" })
      await served.post(chat(id, `queue/${first}/edit`), { text: "" }, 400)
      await served.post(chat(id, `queue/${next}/remove`))
      await served.post(chat(id, `queue/${next}/remove`), {}, 404)
      await served.post(chat(id, "stop"))
      await settled(id)
      await shown(id)
      await served.post(chat(id, "queue/send"))
      await settled(id)
      await served.post(chat(id), { text: "Encore, attends" })
      await begun(before + 3)
      await served.post(chat(id), { text: "Au panier" })
      await served.post(chat(id, "stop"))
      await settled(id)
      await served.post(chat(id, "queue/discard"))
      await served.post(chat(id, "stop"))
      await served.post(chat(id), { text: "Une fois encore, attends" })
      letGo(served)
      await settled(id)
      letGo(served, false)
      await shown(id)
      keptSessions()
    })

    test("a session that fails says why, and may be asked again", async () => {
      const id = idOf(await served.post("/api/chat/new"))
      await say(id, "Ceci échoue")
      await shown(id)
      await say(id, "Et maintenant ?")
      await shown(id)
      keptSessions()
    })

    test("a write that names it is a card under its answer", async () => {
      const id = idOf(await served.post("/api/chat/new"))
      const before = answers().length
      await served.post(chat(id), { text: "Crée-le, attends" })
      await begun(before + 1)
      const naming = (body: object) => ({ headers: { "X-Ponos-Chat": id }, body })
      const made = idOf(await served.ask("POST", "/api/tickets", naming({ title: "Né d’une conversation" })))
      await served.ask("POST", `/api/tickets/${made}/priority`, naming({ priority: 12 }))
      await served.ask("POST", "/api/projects", naming({ name: "Né ici", kind: "document" }))
      letGo(served)
      await settled(id)
      letGo(served, false)
      const built = await served.ask("GET", chat(id))
      const { messages } = built.body as { messages: { touches?: { action: string }[] }[] }
      expect(messages.at(-1)?.touches?.map(({ action }) => action)).toEqual(["created", "created"])
    })
  })

  test("its model, its name and its project are chosen, whatever was said in it", async () => {
    await served.post(chat(talk, "model"), { model: " sonnet " })
    for (const model of ["a/b", "--dangerous", "a b"]) await served.post(chat(talk, "model"), { model }, 400)
    await served.post(chat(talk, "model"))
    await served.post(chat(talk, "rename"), { title: "  Un   autre\nnom " })
    await served.post(chat(talk, "rename"), { title: " " }, 400)
    await served.post(chat(talk, "project"), { project: "" })
    await served.post(chat("0123456789ab", "rename"), { title: "x" }, 404)
    await served.post(chat("0123456789ab", "project"), { project: "x" }, 404)
    await served.post(chat("0123456789ab", "delete"), {}, 404)
    await served.post(chat(talk, `attachments/${dropped}/keep`))
    await served.post(chat(older, "delete"))
    await served.post(chat(older, "delete"), {}, 404)
    await served.post("/api/chat/new", { like: talk })
    await served.post("/api/chat/new", { like: "nobody" })
  })

  test("a recording needs the key that transcribes it, and words", async () => {
    const audio = { headers: { "Content-Type": "audio/webm" }, body: Buffer.from("audio") }
    await served.ask("POST", "/api/chat/transcribe?lang=fr", audio, 503)
  })
})

test("the board holds the rows it held", () => {
  served.expectKeptTables("images")
})

/** The tools that write, on a board of tickets that wait: the same rows, the journal of the calls included. */
describe("the tools of the MCP server", () => {
  const board = home('[runner]\nlanguage = "fr"\n\n[web]\npassword = "long enough"\nemail = "salva@example.com"\n', { PONOS_WEB_TOKEN: TOKEN })
  const waits = seed(board, "waiting")
  const writer = waits["writing"] ?? ""
  let mcp: Served
  beforeAll(async () => {
    mcp = await Served.on(board, { Authorization: `Bearer ${TOKEN}` }, deafDaemon)
  }, 60_000)

  type Args = Record<string, unknown>
  const tool = async (name: string, args: Args = {}) => mcp.tool(writer, name, args)
  const refused = async (name: string, args: Args = {}) => mcp.tool(writer, name, args, true)
  const data = ({ structuredContent }: Awaited<ReturnType<typeof tool>>) => String(structuredContent?.["id"])
  const status = (id: string) => mcp.rows("tickets").find((row) => row["id"] === id)?.["status"]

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
    expect(made.structuredContent).toMatchObject({ status: "draft", project: "Boutique", goal: "Vendre", scheduled: expect.stringContaining("2040-01-02T09:00") })
    const nude = data(await tool("create_task", { title: "Nu" }))
    await tool("create_task", { title: "Ensuite", after: [nude], project: null })
    await tool("get_task", { task: data(made) })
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
    const built = await tool("update_task", {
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
    await mcp.ask("GET", `/api/tickets/${waits["ready"]}/transitions`)
  })

  test("a task in progress keeps what its session was given", async () => {
    const going = mcp.rows("tickets").find((row) => row["status"] === "progress")?.["id"]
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
    const built = await tool("answer_question", { task: waits["asked"], answer: "Dokploy", ready: true })
    expect(built.structuredContent).toMatchObject({ status: "ready" })
    await expect.poll(() => status(waits["asked"] ?? "")).toBe("ready")
    await mcp.ask("GET", `/api/tickets/${waits["asked"]}/talk`)
  })

  test("a solution applied, said on the ticket as coming from the MCP", async () => {
    await tool("apply_solution", { task: waits["options"], solution: "option", number: 2 })
    await tool("apply_solution", { task: waits["split"], solution: "split", titles: ["Un", "Deux"] })
    await tool("apply_solution", { task: waits["accepted"], solution: "validate" })
    await refused("apply_solution", { task: waits["review"], solution: "nothing" })
    await refused("apply_solution", { task: waits["crashed"], solution: "instruct", text: " " })
    await expect.poll(() => status(waits["accepted"] ?? "")).toBe("validated")
    await refused("apply_solution", { task: waits["accepted"], solution: "validate" })
    await mcp.ask("GET", `/api/tickets/${waits["options"]}/talk`)
  })

  test("a launch is a preview, until it is confirmed", async () => {
    const tasks = [waits["quiet"], waits["quiet"]?.slice(-8), waits["review"], "PON-9999", " "]
    const built = await tool("launch_task", { tasks })
    expect(built.structuredContent).toMatchObject({ launched: false, tasks: [{ title: "Mis de côté" }], refused: [{ status: "review" }, { title: "" }] })
    expect(status(waits["quiet"] ?? "")).toBe("paused")
    await tool("launch_task", { tasks, confirm: true })
    await expect.poll(() => status(waits["quiet"] ?? "")).toBe("ready")
    await mcp.ask("GET", `/api/tickets/${waits["quiet"]}/audit`)
    await tool("launch_task", { tasks: [waits["review"]] })
    await refused("launch_task", { tasks: [waits["review"]], confirm: true })
    await refused("launch_task", { tasks: [" "] })
    await refused("launch_task", { tasks: Array.from({ length: 51 }, (_, index) => `T-${index}`) })
    await mcp.post("/api/settings", { settings: { "web.assistant_launches": false } })
    await refused("launch_task", { tasks: [waits["quiet"]] })
    await mcp.post("/api/settings", { settings: { "web.assistant_launches": null } })
  })

  const runs = () => mcp.rows("workflow_runs").length
  /** What a graph kept unfinished is answered with. */
  const problemsOf = async (graph: Args) => {
    const { structuredContent = {} } = await tool("create_workflow", { name: "Brouillon", ...graph })
    expect(structuredContent).toMatchObject({ launchable: false })
    return (structuredContent["problems"] as string[]).join("\n")
  }

  describe("a workflow", () => {
    const nodes = [
      { id: "a", type: "prompt", title: "Écrire", text: "Écris.", kind: "writing", model: "fable", effort: "max", validation: "forced", icon: "🚀" },
      { id: "tri", type: "if", text: "Est-ce long ?" },
      { id: "b", type: "prompt", text: "Raccourcis." },
      { id: "c", type: "prompt", text: "Publie." },
    ]
    const edges = [
      { id: "e1", source: "a", target: "tri", output: "next" },
      { id: "e2", source: "tri", target: "b", output: "yes" },
      { id: "e3", source: "tri", target: "c", output: "no" },
    ]
    const making = async () => data(await tool("create_workflow", { name: "Billet", project: "BOUTIQUE", nodes, edges }))

    test("is written ready to be launched, then changed field by field", async () => {
      const made = await tool("create_workflow", { name: " Billet ", description: "Court ou long.", color: "green", project: "BOUTIQUE", nodes, edges })
      expect(made.structuredContent).toMatchObject({ name: "Billet", project: "Boutique", nodes: 4, edges: 3, launchable: true, problems: [] })
      expect(made.structuredContent?.["url"]).toMatch(/\/\?view=console\/workflows\/read\/[0-9a-f]{32}$/)
      const flow = data(made)
      const read = async () => (await tool("get_workflow", { workflow: flow })).structuredContent as { nodes: Record<string, unknown>[]; edges: object[] }
      const first = await read()
      expect(first).toMatchObject({ launchable: true, runs: [], color: "green", description: "Court ou long." })
      expect(first.nodes[0]).toMatchObject({ kind: "writing", effort: "xhigh", validation: "forced", icon: "🚀" })
      // Nobody placed them: the page does.
      expect(first.nodes.filter((node) => "position" in node)).toEqual([])

      await tool("update_workflow", { workflow: flow, name: "Billet du lundi" })
      expect(await read()).toMatchObject({ name: "Billet du lundi", project: "Boutique", nodes: first.nodes, edges: first.edges })
      // What it reads is what it may send back, and what a person placed stays there.
      const placed = first.nodes.map((node, row) => ({ ...node, position: { x: 0, y: row * 240 } }))
      await tool("update_workflow", { workflow: flow, nodes: placed, edges: first.edges })
      await tool("update_workflow", { workflow: flow, nodes: nodes.map(({ id, type, text }) => ({ id, type, text: `${text} Vite.` })) })
      const rewritten = await read()
      expect(rewritten.nodes[0]).toMatchObject({ text: "Écris. Vite.", icon: "🚀", position: { x: 0, y: 0 } })
      expect(rewritten.nodes[0]).not.toHaveProperty("kind")
      expect(rewritten.edges).toEqual(first.edges)
      // A node left out goes, and its links with it, which is said.
      const cut = await tool("update_workflow", { workflow: flow, nodes: nodes.slice(0, 3) })
      expect(cut.structuredContent).toMatchObject({ nodes: 3, edges: 2, launchable: true, dropped_links: ["tri → c"] })
      await tool("update_workflow", { workflow: flow, project: "" })
      await refused("update_workflow", { workflow: flow })
      await refused("update_workflow", { workflow: NOBODY, name: "x" })
      await refused("update_workflow", { workflow: flow, name: " " })
    })

    test("is kept unfinished, with all that keeps it from being launched", async () => {
      expect(await problemsOf({})).toContain("no node")
      const wrong = await problemsOf({
        nodes: [{ id: "a", type: "prompt" }, { id: "b", type: "prompt", text: "B" }, { id: "s", type: "switch", text: "Où ?", outputs: [{ id: "o" }] }],
        edges: [{ source: "a", target: "s", output: "yes" }],
      })
      for (const why of ["has no text", "need names", "no output of its own", "single first node"]) expect(wrong).toContain(why)
      const loop = [{ source: "b", target: "c", output: "next" }, { source: "c", target: "b", output: "next" }]
      expect(await problemsOf({ nodes: nodes.slice(2), edges: loop })).toContain("loops")
    })

    test.each<[string, Args]>([
      ["no name", { name: " " }],
      ["a project nobody has", { name: "x", project: "Nulle part" }],
      ["a fourth type", { name: "x", nodes: [{ id: "a", type: "http" }] }],
      ["a node that is no object", { name: "x", nodes: ["a"] }],
      ["nodes that are no list", { name: "x", nodes: {} }],
      ["a node without an id", { name: "x", nodes: [{ type: "prompt" }] }],
      ["one id twice", { name: "x", nodes: [nodes[0], nodes[0]] }],
      ["a word no node has", { name: "x", nodes: [{ ...nodes[0], status: "done" }] }],
      ["an unknown effort", { name: "x", nodes: [{ ...nodes[0], effort: "huge" }] }],
      ["an unknown icon", { name: "x", nodes: [{ ...nodes[0], icon: "unicorn" }] }],
      ["half a position", { name: "x", nodes: [{ ...nodes[0], position: { x: 1 } }] }],
      ["a position in words", { name: "x", nodes: [{ ...nodes[0], position: { x: 1, y: "deux" } }] }],
      ["an output that is no object", { name: "x", nodes: [{ id: "s", type: "switch", outputs: ["oui"] }] }],
      ["a link without its output", { name: "x", nodes, edges: [{ source: "a", target: "tri" }] }],
      ["21 nodes", { name: "x", nodes: Array.from({ length: 21 }, (_, id) => ({ id: String(id), type: "prompt" })) }],
    ])("with %s is refused, and nothing is written", async (_, args) => {
      const before = mcp.rows("workflows").length
      await refused("create_workflow", args)
      expect(mcp.rows("workflows")).toHaveLength(before)
    })

    test("is launched after a preview that writes nothing, then followed and stopped", async () => {
      const [flow, before] = [await making(), runs()]
      const seen = await tool("launch_workflow", { workflow: flow })
      expect(seen.structuredContent).toMatchObject({
        launched: false,
        preview: true,
        launchable: true,
        // Neither Fable nor the highest effort is a workflow's to give.
        tickets: [{ node: "a", kind: "writing", model: "opus", effort: "xhigh", validation: "forced" }, { node: "b" }, { node: "c" }],
        conditions: [{ node: "tri", type: "if" }],
      })
      expect(runs()).toBe(before)
      const going = String((await tool("launch_workflow", { workflow: flow, confirm: true })).structuredContent?.["run"])
      expect(runs()).toBe(before + 1)
      expect((await tool("launch_workflow", { workflow: flow })).structuredContent).toMatchObject({ already_running: [going] })
      const stands = await tool("get_workflow_run", { run: going })
      expect(stands.structuredContent).toMatchObject({ status: "running", steps: [{ node: "a", status: "pending" }, {}, {}, {}] })
      const { structuredContent } = await tool("list_workflows", { project: "boutique" })
      expect(structuredContent?.["workflows"]).toContainEqual(expect.objectContaining({ id: flow, nodes: 4, last_run: expect.objectContaining({ id: going }) }))
      expect((await tool("stop_workflow_run", { run: going })).structuredContent).toMatchObject({ status: "stopped" })
      await refused("stop_workflow_run", { run: going })
      for (const name of ["stop_workflow_run", "get_workflow_run"]) await refused(name, { run: NOBODY })
    })

    test("is launched from a task, which says by whom", async () => {
      const [flow, task, before] = [await making(), waits["review"], runs()]
      expect((await tool("launch_workflow", { workflow: flow, task })).structuredContent).toMatchObject({ launched: false, from_task: {} })
      await refused("launch_workflow", { workflow: flow, task: "PON-9999" })
      expect(runs()).toBe(before)
      const going = String((await tool("launch_workflow", { workflow: flow, task, confirm: true })).structuredContent?.["run"])
      expect((await tool("get_workflow_run", { run: going })).structuredContent).toMatchObject({ from_task: {} })
      const { body } = await mcp.ask("GET", `/api/tickets/${task}/audit`)
      expect((body as { entries: object[] }).entries[0]).toMatchObject({ action: "workflow", detail: "Billet", who: "Auteur" })
      await tool("stop_workflow_run", { run: going })
    })

    test("is not launched unfinished, unknown, or once the person took it back", async () => {
      const before = runs()
      const unfinished = data(await tool("create_workflow", { name: "Vide" }))
      expect((await tool("launch_workflow", { workflow: unfinished })).structuredContent).toMatchObject({ launchable: false, tickets: [] })
      await refused("launch_workflow", { workflow: unfinished, confirm: true })
      await refused("launch_workflow", { workflow: NOBODY })
      const flow = await making()
      await mcp.post("/api/settings", { settings: { "web.assistant_launches": false } })
      for (const confirm of [false, true]) await refused("launch_workflow", { workflow: flow, confirm })
      await mcp.post("/api/settings", { settings: { "web.assistant_launches": null } })
      expect(runs()).toBe(before)
    })

    test("is read, and no more, by a client that reads", async () => {
      const [flow, reader] = [await making(), waits["reading"] ?? ""]
      await mcp.tool(reader, "list_workflows")
      await mcp.tool(reader, "get_workflow", { workflow: flow })
      const [before, held] = [runs(), mcp.rows("workflows")]
      for (const [name, args] of [
        ["create_workflow", { name: "x" }],
        ["update_workflow", { workflow: flow, name: "x" }],
        ["launch_workflow", { workflow: flow, confirm: true }],
        ["stop_workflow_run", { run: NOBODY }],
      ] as const) {
        expect((await mcp.tool(reader, name, args, true)).content[0]?.text).toContain("lecture")
      }
      expect([runs(), mcp.rows("workflows")]).toEqual([before, held])
    })
  })

  test("a task is deleted once confirmed, and is gone", async () => {
    const task = waits["given_up"]
    expect((await tool("delete_task", { task })).structuredContent).toMatchObject({ deleted: false, preview: true })
    expect(status(task ?? "")).toBe("blocked")
    expect((await tool("delete_task", { task, confirm: true })).structuredContent).toMatchObject({ deleted: true })
    expect(status(task ?? "")).toBeUndefined()
    await refused("delete_task", { task })
  })

  test("a goal is written, let go, and ties tasks", async () => {
    const seen = data(await tool("create_goal", { name: " Hermez se voit ", criterion: "On en parle", due: "2027-06-01", priority: 70, projects: ["boutique"] }))
    await tool("update_goal", { goal: seen, description: "Partout", due: "", projects: [] })
    await tool("update_goal", { goal: "hermez se VOIT", name: "Hermez se voit partout" })
    const tasks = [waits["ready"], waits["review"]]
    await tool("set_task_goal", { tasks, goal: "Hermez se voit partout" })
    await refused("set_task_goal", { tasks: [waits["ready"], "PON-9999"], goal: "" })
    await tool("set_task_goal", { tasks: [waits["ready"]], goal: "" })
    await tool("list_goals")
    expect((await tool("update_goal", { goal: seen, active: false })).structuredContent).toMatchObject({ active: false })
    await tool("update_goal", { goal: seen, active: true })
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
    expect(made.structuredContent).toMatchObject({ active: false, problem: "" })
    const schedule = data(made)
    const built = await tool("list_schedules")
    expect(built.structuredContent?.["schedules"]).toMatchObject([{ active: false, to_review: true, goal: "Vendre", description: "Écris l'article." }])
    await tool("update_schedule", { schedule, cadence: "Daily", at: "10:30", goal: "", project: "", name: "Journal", description: "Autre" })
    await refused("update_schedule", { schedule })
    await refused("update_schedule", { schedule, active: true })
    await refused("update_schedule", { schedule, goal: "Nulle part" })
    await refused("update_schedule", { schedule: NOBODY, name: "x" })
    await refused("create_schedule", { name: " ", cadence: "Daily" })
    await refused("create_schedule", { name: "x", cadence: "Yearly" })
    await tool("create_schedule", { name: "Sans heure", cadence: "Monthly", day: "31" })
    // A goal deleted since is said, and the schedule stays.
    await tool("update_schedule", { schedule, goal: "Éteint" })
    expect((await tool("list_schedules")).structuredContent?.["schedules"]).toMatchObject([{ goal_lost: true }, {}])
  })

  test("an idea is written and sorted, and none is deleted", async () => {
    const written = data(await tool("create_idea", { title: "Un thème", description: "Sombre.", project: "Boutique", category: "ux" }))
    await tool("create_idea", { title: "Un outil", kind: "project" })
    for (const state of ["keep", "discard", "new", "ticket", "ticket"]) await tool("set_idea_state", { idea: Number(written), state })
    await refused("set_idea_state", { idea: Number(written), state: "discard" })
    await refused("set_idea_state", { idea: 9999, state: "keep" })
    await refused("set_idea_state", { idea: 1, state: "delete" })
    await refused("create_idea", { title: " " })
  })

  test("a memory waits to be accepted, and one known is not proposed twice", async () => {
    const text = "Les captures sont en sombre."
    expect((await tool("propose_memory", { text })).structuredContent).toMatchObject({ status: "proposed" })
    await refused("propose_memory", { text })
    await refused("propose_memory", { text: " " })
    await tool("propose_memory", { text: "Le dépôt se teste avec pnpm.", kind: "project", project: "boutique" })
  })

  test("a project of writing is created and changed, field by field", async () => {
    const made = await tool("create_project", { name: " Carnet ", icon: "📓", description: "Des notes", site: "https://carnet.example", brief: "Sois bref." })
    expect(made.structuredContent).toMatchObject({ name: "Carnet", kind: "document", archived: false })
    const notebook = data(made)
    await tool("update_project", { project: notebook, name: "Carnets", brief: "Sois clair." })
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
    expect((await tool("pause_runner", { until: "2040-01-02 09:00" })).structuredContent).toMatchObject({ pause: { by: "Auteur", mode: "drain" } })
    await tool("runner_status")
    await refused("pause_runner", { until: "hier" })
    await tool("resume_runner")
    await tool("resume_runner")
  })

  test("a client that reads writes nothing, and that it tried is written down", async () => {
    const built = await mcp.tool(waits["reading"] ?? "", "create_task", { title: "x".repeat(600) }, true)
    expect(built.content[0]?.text).toContain("lecture")
    const last = mcp.rows("mcp_calls").at(-1)
    expect(last).toMatchObject({ name: "Lecteur", tool: "create_task", outcome: "refused: no write scope" })
    expect(JSON.parse(String(last?.["arguments"]))).toEqual({ title: `${"x".repeat(500)}…` })
  })

  test("the board holds the rows it held, and the journal of the calls", () => {
    expect(mcp.rows("mcp_calls").length).toBeGreaterThan(100)
    mcp.expectKeptTables("images")
  })
})
