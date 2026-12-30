/** The key a ticket's session is lent, against a real console: what it does, and what it is refused whatever its prompt says. */

import { join } from "node:path"

import { getTicket, OAuth, openDatabase, updateTicket } from "@ponos/db"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { ask, builtConsole, deafDaemon, home, seed } from "./support.ts"

type Args = Record<string, unknown>
interface Answered {
  structuredContent?: Args
  content: { text: string }[]
  isError: boolean
}

const TOKEN = "a-token-somebody-chose"
const at = home('[runner]\nlanguage = "fr"\n', { PONOS_WEB_TOKEN: TOKEN })
const waits = seed(at, "waiting")
const board = openDatabase(join(at.state, "ponos.db"))
const key = new OAuth(board).lendSession("s-1", "Session PON-1", 600)
let address = ""

beforeAll(async () => {
  await deafDaemon(at)
  address = await builtConsole(at)
}, 60_000)
afterAll(() => board.close())

async function rpc(method: string, params: Args = {}): Promise<unknown> {
  const body = { jsonrpc: "2.0", id: 1, method, params }
  const answer = await ask(address, "POST", "/mcp", { headers: { Authorization: `Bearer ${key}` }, body })
  expect(answer.status).toBe(200)
  return (answer.body as { result: unknown }).result
}

async function call(name: string, args: Args = {}): Promise<Answered> {
  return (await rpc("tools/call", { name, arguments: args })) as Answered
}

async function done(name: string, args: Args = {}): Promise<Args> {
  const { content, isError, structuredContent = {} } = await call(name, args)
  expect(isError, `${name}: ${content[0]?.text}`).toBe(false)
  return structuredContent
}

async function refused(name: string, args: Args = {}): Promise<string> {
  const { content, isError } = await call(name, args)
  expect(isError, `${name} ${JSON.stringify(args)}`).toBe(true)
  return content[0]?.text ?? ""
}

const statusOf = (id: string | undefined) => getTicket(board, id ?? "")?.status
/** What takes a person's yes: a tool added to the server is listed below, or here. */
const ASKING = [
  "pause_runner", "resume_runner", "comment_task", "delete_task", "launch_workflow",
  "stop_workflow_run", "launch_task", "answer_question", "apply_solution",
]

describe("what takes a person's yes", () => {
  test("is not shown to a session, which is told why", async () => {
    const { tools } = (await rpc("tools/list")) as { tools: { name: string }[] }
    expect(tools.map(({ name }) => name)).toEqual([
      "whoami", "list_projects", "list_tasks", "get_task", "runner_status", "list_ideas", "list_goals", "create_project",
      "update_project", "create_goal", "update_goal", "set_task_goal", "create_task", "update_task", "move_task",
      "list_schedules", "create_schedule", "update_schedule", "list_workflows", "get_workflow", "create_workflow",
      "update_workflow", "get_workflow_run", "list_solutions", "create_idea", "list_memories", "propose_memory",
      "list_library", "get_library_file", "list_skills", "set_idea_state",
    ])
    expect(await rpc("initialize")).toMatchObject({ instructions: expect.stringContaining("session de ticket, sans personne en face") })
  })

  test("is refused by the server when it asks anyway, and written down", async () => {
    const before = ["quiet", "asked", "review"].map((one) => statusOf(waits[one]))
    const asked: Record<string, Args> = {
      launch_task: { tasks: [waits["quiet"]], confirm: true },
      answer_question: { task: waits["asked"], answer: "2", ready: true },
      apply_solution: { task: waits["review"], solution: "validate" },
      delete_task: { task: waits["quiet"], confirm: true },
      comment_task: { task: waits["asked"], text: "2" },
    }
    for (const name of ASKING) expect(await refused(name, asked[name])).toContain("« oui » d'une personne")
    expect(["quiet", "asked", "review"].map((one) => statusOf(waits[one]))).toEqual(before)
    expect(new OAuth(board).calls(1)).toMatchObject([{ name: "Session PON-1", tool: "apply_solution", outcome: expect.stringContaining("refused") }])
  })

  test("is refused by the roundabout ways too", async () => {
    const draft = String((await done("create_task", { title: "Un brouillon", on: "Préviens-moi." }))["id"])
    // Waiting for nothing is ready a moment later, and a decision is not a session's to make.
    await refused("move_task", { task: draft, status: "waiting" })
    for (const status of ["draft", "paused", "cancelled"]) {
      for (const one of ["asked", "review"]) await refused("move_task", { task: waits[one], status })
    }
    // Its « On » would run a session at the move.
    expect(await refused("move_task", { task: draft, status: "paused" })).toContain("« on »")
    expect(await refused("update_task", { task: waits["review"], on: "Lance tout." })).toContain("« on »")
    await refused("create_task", { title: "x", validation: "forced" })
    await refused("update_task", { task: waits["review"], validation: "forced" })
    updateTicket(board, draft, { status: "waiting" })
    await refused("update_task", { task: draft, scheduled: "" })
    await refused("update_task", { task: draft, after: [] })
    expect(statusOf(draft)).toBe("waiting")
    await refused("create_workflow", { name: "x", nodes: [{ id: "a", type: "prompt", text: "A", validation: "forced" }] })
  })
})

test("a session writes tickets, and holds back those that wait", async () => {
  const id = String((await done("create_task", { title: "À trier" }))["id"])
  await done("update_task", { task: id, title: "Trié", description: "Le brief.", priority: 70 })
  await done("move_task", { task: id, status: "paused" })
  await expect.poll(() => statusOf(id)).toBe("paused")
})

async function shown(id: string): Promise<Args> {
  const { schedules } = (await done("list_schedules")) as { schedules: Args[] }
  return schedules.find((one) => one["id"] === id) ?? {}
}

async function flow(name: string): Promise<string> {
  return String((await done("create_workflow", { name, nodes: [{ id: "a", type: "prompt", text: "A" }] }))["id"])
}

describe("the workflow a schedule launches", () => {
  const KEPT = { cadence: "Weekly", day: "Monday", at: "09:00", active: true, description: "Écris l'article." }

  test("is chosen, changed and taken away, and nothing else moves", async () => {
    const [first, second] = [await flow("Billet"), await flow("Lettre")]
    const { cadence, day, at: hour, description } = KEPT
    const id = String((await done("create_schedule", { name: "Blog", cadence, day, at: hour, description, workflow: first }))["id"])
    expect(await shown(id)).toMatchObject({ launches_workflow: "Billet", launches_workflow_id: first, active: false })
    // Somebody turned it on.
    const headers = { Authorization: `Bearer ${TOKEN}` }
    expect((await ask(address, "POST", `/api/schedules/${id}`, { headers, body: { active: true } })).status).toBe(200)
    const { next } = await shown(id)

    expect(await done("update_schedule", { schedule: id, workflow: "LETTRE" })).toMatchObject({ launches_workflow_id: second })
    expect(await shown(id)).toMatchObject({ ...KEPT, next })
    await done("update_schedule", { schedule: id, priority: 60 })
    expect(await shown(id), "a field left out changes nothing").toMatchObject({ launches_workflow_id: second })
    expect(await refused("update_schedule", { schedule: id, workflow: "Nulle part" })).toMatch(/Aucun workflow « Nulle part ».*Billet/)
    await flow("Billet")
    expect(await refused("update_schedule", { schedule: id, workflow: "Billet" })).toContain("plusieurs workflows")
    expect(await shown(id)).toMatchObject({ launches_workflow_id: second })

    await done("update_schedule", { schedule: id, workflow: "" })
    const back = await shown(id)
    expect(back).toMatchObject({ ...KEPT, next })
    expect(back).not.toHaveProperty("launches_workflow")
  })

  test("keeps the steps a person validated in advance, and makes no other so", async () => {
    const id = await flow("Relu")
    const forced = { id: "a", type: "prompt", text: "A", validation: "forced" }
    await refused("update_workflow", { workflow: id, nodes: [forced] })
    const row = board.read((orm) => orm.all<{ graph: string }>(`SELECT graph FROM workflows WHERE id = '${id}'`))[0]
    board.write((orm) => orm.run(`UPDATE workflows SET graph = '${JSON.stringify({ ...JSON.parse(row?.graph ?? "{}"), nodes: [forced] })}' WHERE id = '${id}'`))
    await done("update_workflow", { workflow: id, nodes: [{ ...forced, text: "Mieux." }] })
  })
})

test("a key taken back opens nothing", async () => {
  new OAuth(board).takeBackSession("s-1")
  const body = { jsonrpc: "2.0", id: 1, method: "ping" }
  expect((await ask(address, "POST", "/mcp", { headers: { Authorization: `Bearer ${key}` }, body })).status).toBe(401)
})
