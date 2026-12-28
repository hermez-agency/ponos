/**
 * The console the browser tests open: the built one, on a board in a `ponos.db` of its own.
 *
 * Real rather than a page with its API stubbed, because what these tests guard is what the page
 * does once the server has answered — how tall it is, whether it scrolls — and a stub would be a
 * second copy of every route to keep true. The board is a `ponos.db` in a temporary directory,
 * and `XDG_STATE_HOME` points there too, so nothing reads the state of the console you run for
 * yourself.
 *
 *     node e2e/console.ts 8790
 *
 * One ticket is written long on purpose: a brief several screens tall, which is the page that
 * stopped scrolling. One is blocked on a question a run asked, for the discussion its page opens
 * on and the mark its card wears. Two more blocked on a report that names its kind of stop,
 * three more on the same report for the Unblock gestures that move a ticket, and one in review
 * with points to check, for the Unblock and Decide tabs. Three projects, for the list whose
 * cards open them: two with a repository, and one without, an emoji for its icon. Seven tickets
 * for the gestures a card offers — one Done, one Validated, one Ready to be set aside and made
 * ready again, one Ready to be given up, one Cancelled to be reopened, and two Blocked to be
 * dragged to Ready. Two schedules a pass last read weeks ago, one of them turned off. And a
 * check that found a newer version than this checkout, for the version at the top right to offer
 * it — a commit that exists nowhere, so that a click on "Update now" could only ever fail; the
 * console's own checks are off, so that it stays the one found. The blocked ticket has two runs
 * in the local journal, for the session tab that reads them.
 *
 * Given `doomed`, the same console with three more projects, for the tests that delete them and
 * the one that archives one. Given `series`, a board of its own: three blocked tickets, each on
 * another kind of stop, and two in review — the columns the series of `series.spec.ts` goes
 * through whole, which no other test may move a card of. Given `unclaimed`, the same console with
 * no token and no sign-in: what a fresh installation serves, its first connection. Given
 * `accounts`, a board of its own for `accounts.spec.ts` — two tickets in review and a draft — in
 * a directory named after the port, so the test can read the comment a member left. Given
 * `active`, a board of its own for `project-active.spec.ts`: three projects — one with a ticket
 * in progress, one blocked and three hundred done, one with only its history, and one with no
 * ticket at all — what a project's tickets put first, on projects no other test counts.
 *
 * What the console asks of the daemon (find ideas, score them, answer a conversation) is answered
 * here by the daemon's own code, on its socket, with no scheduler: no ticket of these boards is
 * ever started. `workflows` alone has a whole daemon beside it, which advances an execution.
 */

import { execFileSync, spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, openSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describeEvent } from "@ponos/core"
import {
  type Database,
  enter,
  keepCi,
  Library,
  Memories,
  ringBell,
  Run,
  saveWorkflow,
  setResult,
  stamp,
  stateDir,
  updateTicket,
} from "@ponos/db"

import type * as Asks from "../../daemon/src/asks.ts"
import type * as Control from "../../daemon/src/control.ts"
import type * as Ending from "../../daemon/src/ending.ts"
import type * as Running from "../../daemon/src/runner.ts"
import type { serve as Serve } from "../src/server.ts"
import { openBoard, PONOS, said, Seed, stage, tool } from "./workbench.ts"

/** The token the tests open the console with: a board of fixtures has nothing to guard. */
const TOKEN = "e2e"
const LONG = "000000000000000000000000000abcde"
/**
 * Two drafts whose titles are far longer than a confirmation window is wide (bulk.spec.ts); no "k"
 * and no "Ticket" in them, so the palette search for "A long ticket" does not find them.
 */
const LONG_DRAFTS: Record<number, string> = {
  11: `Draft 11 ${"blog-article-about-shipping-small-and-often-without-ever-failing-the-build-".repeat(2)}`,
  12: `Draft 12 ${"another-extremely-long-title-with-no-space-to-wrap-on-for-the-launch-window-".repeat(2)}`,
}
const ASKING = "00000000000000000000000000000a5c"
/** A writing ticket done: its post is its result, apart from its journal. The second is for the test that retouches it. */
const WRITTEN = [
  ["0000000000000000000000000000b0a7", "Write a LinkedIn post"],
  ["0000000000000000000000000000b0a8", "Write another LinkedIn post"],
] as const
const POST = `Three things shipping small taught me.

1. **Small** pull requests get read.
2. Often beats big.
3. Alone is fine.`
const NEWER = "f".repeat(40)
const GESTURES = [
  ["0000000000000000000000000000d0e0", "A finished ticket", "done"],
  ["0000000000000000000000000000fa11", "A validated ticket", "validated"],
  ["0000000000000000000000000000a51d", "A ticket to set aside", "ready"],
  ["0000000000000000000000000000c0de", "A ticket to give up", "ready"],
  ["0000000000000000000000000000c0ff", "A ticket given up", "cancelled"],
  ["0000000000000000000000000000d7a1", "A card dragged by its title", "blocked"],
  ["0000000000000000000000000000d7a2", "A card dragged by its foot", "blocked"],
] as const
/**
 * Pull requests whose merge did not happen, and what their cards offer instead of a session:
 * validated and waiting, and blocked on a red CI. The last has its own card, which the retry of
 * the one before does not move: « Rebase, resolve and fix ».
 */
const MERGES = [
  ["00000000000000000000000000fe4901", "A pull request waiting for its merge", "validated", ""],
  ["00000000000000000000000000fe4902", "A merge refused on a red CI", "blocked", "merge.checks-failed"],
  ["00000000000000000000000000fe4903", "A red job to fix", "blocked", "merge.checks-failed"],
] as const
const SHARE = "00000000000000000000000000de1c01"
const CLOSED = "00000000000000000000000000b10c03"
/**
 * Cards waiting on you, for a blocked ticket's discussion and the Decide tab: blocked on a report
 * that names its kind of stop — one to read, and one for each gesture that moves it, one of them
 * proposing to close the ticket — and one in review whose report says what to check. No project,
 * so no count moves.
 */
const WAITING = [
  ["00000000000000000000000000b10c01", "Install Tailscale on the server", "blocked"],
  ["00000000000000000000000000b10c02", "Choose the host", "blocked"],
  [CLOSED, "Close the duplicate", "blocked"],
  ["00000000000000000000000000b10c04", "Move the old backups", "blocked"],
  ["00000000000000000000000000b10c05", "Renew the certificate", "blocked"],
  ["00000000000000000000000000b10c06", "Pick the header", "blocked"],
  [SHARE, "Add the share button", "review"],
] as const
/** Pull requests in review; two are code with a sub-type: the card wears its badge, and the search filters on it. */
const REVIEWED = [
  ["00000000000000000000000000c1c102", "Speed up the search", "Sécurité"],
  ["00000000000000000000000000c1c103", "Fix the footer", "Bug"],
  ["00000000000000000000000000c1c104", "Rename the options", ""],
] as const
/**
 * What the runner last read of their checks: one red, one running, one green; the last has none
 * at all, and is drawn with nothing.
 */
const CHECKED = [
  [SHARE, "failed", ["pass", "fail", "pending"]],
  [REVIEWED[0][0], "pending", ["pass", "pending"]],
  [REVIEWED[1][0], "passed", ["pass", "skipping"]],
  [REVIEWED[2][0], "", []],
] as const
/** A card in progress that no session has written a step for yet, on a model whose name is longer than the card is wide. */
const STARTING = { id: "000000000000000000000000000057a1", title: "Warm up the engine", Model: "qwen/qwen-2.5-coder-32b-instruct" }
/** A card in progress between two sessions: its pull request opened, its CI waited for. */
const WAITING_CI = "0000000000000000000000000000c1a1"
const STUCK = `🙋 Stuck — branch \`ticket/tailscale\` ready
Missing access: I have no SSH access to the server
Which way do you prefer?
1. Give me an SSH key · 2. Install it yourself and tell me`
/** The one card whose session proposes to close it rather than to work on it. */
const CLOSING = `🙋 Stuck — nothing done
A decision to make: the same change was merged last week
It is a duplicate of “Open the firewall”: close it? → yes / no`
const DELIVERED = `✅ To review — PR #12 · 3 commits · 9 minutes
Adds a share button under each article.
https://github.com/example/website/pull/12
To check: not tried on Safari
To check: the screenshots on mobile are missing`
const BRIEF = "A short brief."
const WEBSITE = "0000000000000000000000000000cafe"
const PROJECTS = [
  [WEBSITE, "Website"],
  ["0000000000000000000000000000beef", "Newsletter"],
] as const
const WRITING = { id: "0000000000000000000000000000f00d", title: "Journal", icon: "📝" }
/**
 * Two projects only the deleting tests touch — one from the list, one from its page — each with a
 * ticket ready and one done, which a deletion must tell apart; and a third that
 * `project-archive.spec.ts` archives and brings back.
 */
const DOOMED = [
  ["0000000000000000000000000000d001", "Old shop"],
  ["0000000000000000000000000000d002", "Old blog"],
  ["0000000000000000000000000000d003", "Old wiki"],
] as const

const pullRequest = (id: string) => `https://github.com/example/site/pull/${parseInt(id.slice(-3), 16)}`
const slug = (name: string) => `example/${name.toLowerCase().replaceAll(" ", "-")}`
/** A moment some minutes ago. */
const ago = (minutes: number) => stamp(new Date(Date.now() - minutes * 60_000))

function mainBoard(seed: Seed, clone: string, doomed: boolean): void {
  const line = Array.from({ length: 12 }, () => "A line of the brief, long enough to wrap.").join(" ")
  const brief = Array.from({ length: 40 }, (_, part) => `## Part ${part + 1}\n\n${line}`).join("\n\n")
  seed.write("tickets", { id: LONG, title: "A long ticket", statut: "ready", Priorité: 90 }, brief)
  for (const [id, title] of WRITTEN) {
    seed.write("tickets", { id, title, statut: "done", Type: "Rédaction" }, "A post about shipping small, for LinkedIn.")
    updateTicket(seed.board, id, { journal: "**Result:** ✅ post written\n\nI read it twice before handing it back." })
    setResult(seed.board, id, POST)
  }
  const question = { id: ASKING, title: "A ticket with a question", statut: "blocked", Blocage: "session.question" }
  seed.write("tickets", question, "Put the logo in the header.")
  seed.say(ASKING, "🙋 Question\nWhich header, the dashboard's or the site's?")
  for (const [id, title, subtype] of REVIEWED) {
    const kind = subtype && { Type: "Code", "Sous-type": subtype }
    seed.write("tickets", { id, title, statut: "review", "Pull Request": pullRequest(id), ...kind }, BRIEF)
  }
  for (const [id, title, statut] of WAITING) {
    // What it cost: the foot of its card has more to say than its checks.
    const delivered = id === SHARE && { "Pull Request": pullRequest(id), Cost: 7.28, created: "2026-10-15T10:00:00+00:00" }
    seed.write("tickets", { id, title, statut, ...delivered }, BRIEF)
    seed.say(id, id === CLOSED ? CLOSING : statut === "blocked" ? STUCK : DELIVERED)
  }
  const checks = { id: WAITING_CI, title: "Wait for the checks", statut: "progress", "Pull Request": pullRequest(WAITING_CI) }
  seed.write("tickets", checks, BRIEF)
  seed.write("tickets", { ...STARTING, statut: "progress" }, BRIEF)
  for (let number = 1; number <= 12; number += 1) {
    const title = LONG_DRAFTS[number] ?? `Ticket ${number}`
    seed.write("tickets", { id: String(number).padStart(32, "0"), title, statut: "draft" }, BRIEF)
  }
  for (const [id, title, statut] of GESTURES) seed.write("tickets", { id, title, statut }, BRIEF)
  for (const [id, title, statut, code] of MERGES) {
    seed.write("tickets", { id, title, statut, "Pull Request": pullRequest(id), ...(code && { Blocage: code }) }, BRIEF)
  }
  for (const [id, title] of PROJECTS) {
    const page = { id, title, Repository: slug(title), ...(title === "Newsletter" && { Path: clone }) }
    seed.write("projects", page, `The brief of ${title}.`)
  }
  for (const [number, [id, title]] of (doomed ? DOOMED : []).entries()) {
    seed.write("projects", { id, title, Repository: slug(title) }, `The brief of ${title}.`)
    for (const [done, statut] of ["ready", "done"].entries()) {
      const ticket = `${String(number * 2 + done + 1).padStart(30, "0")}0${number + 1}`
      seed.write("tickets", { id: ticket, title: `${title} work, ${statut}`, statut, Project: [id] }, BRIEF)
    }
  }
  seed.write("projects", WRITING, `The brief of ${WRITING.title}.`)
  // A ticket on that project, its title opening on the project's name as they used to: what its
  // card's header shows, and what its title leaves out.
  const headed = { id: "00000000000000000000000000f007ed", title: "Journal — Write the journal entry", statut: "ready" }
  seed.write("tickets", { ...headed, Project: [WRITING.id], Type: "Code", "Sous-type": "Amélioration" }, BRIEF)
  // Two schedules whose `Next` is weeks behind: one turned off since, which will not fire, and one
  // on, which fires on the next pass. Neither may show a date in the past. The turned-off one did
  // fire, a minute ago: the calendar's only past.
  const hourly = { Cadence: "Hourly", At: "00:00", Next: "2026-09-09T21:00:00+02:00" }
  const last = `${ago(1).slice(0, 16)}+00:00`
  seed.write("schedules", { id: "00000000000000000000000000005ed1", title: "Test email", ...hourly, Active: false, Last: last }, "Send it.")
  seed.write("schedules", { id: "00000000000000000000000000005ed2", title: "Weekly digest", ...hourly, Active: true }, "Send it.")
}

/**
 * The board of `series.spec.ts`: nothing but the cards its series go through. Blocked on a
 * question, on an access and on a stop Ponos tries again by itself — the order the series takes
 * them in, whatever their priority — and two in review. One project, with an icon.
 */
function seriesBoard(seed: Seed): void {
  const studio = { id: "000000000000000000000000005e0caf", title: "Studio", icon: "🎨" }
  seed.write("projects", studio, `The brief of ${studio.title}.`)
  const cards = [
    ["Pick the colour", "blocked", "session.question", 30],
    ["Give the deploy key", "blocked", "access.credentials", 90],
    ["Restart the build", "blocked", "session.killed", 99],
    ["Add the dark mode", "review", "", 50],
    ["Add the footer", "review", "", 50],
  ] as const
  for (const [number, [title, statut, code, priority]] of cards.entries()) {
    const id = `000000000000000000000000005e000${number + 1}`
    const created = `2026-10-${10 + number}T10:00:00+00:00`
    seed.write("tickets", { id, title, statut, Priorité: priority, Project: [studio.id], created, ...(code && { Blocage: code }) }, BRIEF)
    seed.say(id, statut === "review" ? DELIVERED : STUCK)
  }
}

/** The board of `project-active.spec.ts`: a project at work among its history, a quiet one, an empty one. The ids are the spec's. */
function activeBoard(seed: Seed): void {
  const [workshop, archive, blank] = ["01", "02", "03"].map((end) => `0000000000000000000000000ac71e${end}`)
  for (const [id = "", title] of [[workshop, "Workshop"], [archive, "Archive"], [blank, "Blank"]] as const) {
    seed.write("projects", { id, title, Repository: slug(title) }, `The brief of ${title}.`)
  }
  const cards = [
    ["Wire the new pump", "progress", ""],
    ["Fix the failing build", "blocked", "merge.checks-failed"],
    ["Sketch the next step", "draft", ""],
  ] as const
  for (const [number, [title, statut, code]] of cards.entries()) {
    const id = `0000000000000000000000000ac7000${number + 1}`
    seed.write("tickets", { id, title, statut, Project: [String(workshop)], ...(code && { Blocage: code }) }, BRIEF)
  }
  for (const [project, prefix] of [[workshop, "d0"], [archive, "a0"]] as const) {
    for (let number = 1; number <= 300; number += 1) {
      const id = `${prefix}${String(number).padStart(30, "0")}`
      const old = { title: `Old work ${number}`, statut: "done", Project: [String(project)], created: "2026-09-01T10:00:00+00:00" }
      seed.write("tickets", { id, ...old }, BRIEF)
    }
  }
}

/** The board of `accounts.spec.ts`: what a reader looks at, and what a member validates. No pull request in it: the panel asks GitHub nothing. */
function accountsBoard(seed: Seed): void {
  const cards = [
    ["A ticket a member validates", "review"],
    ["A ticket a reader looks at", "review"],
    ["A draft nobody may launch", "draft"],
  ] as const
  for (const [number, [title, statut]] of cards.entries()) {
    const id = `000000000000000000000000acc0de0${number + 1}`
    seed.write("tickets", { id, title, statut }, BRIEF)
    if (statut === "review") seed.say(id, "✅ To review — 2 commits · 4 minutes\nAdds a share button under each article.")
  }
}

/** A project with no repository and « prompt → if → two prompts » to launch on it. */
function workflowBoard(seed: Seed): void {
  seed.write("projects", WRITING)
  const nodes = [
    { id: "a", type: "prompt", title: "Draft the note", text: "Draft the release note." },
    { id: "b", type: "if", text: "Does the note announce a release?" },
    { id: "c", type: "prompt", title: "Write the post", text: "Write the post." },
    { id: "d", type: "prompt", title: "Write the memo", text: "Write the memo." },
  ]
  const edges = [
    { source: "a", target: "b", output: "next" },
    { source: "b", target: "c", output: "yes" },
    { source: "b", target: "d", output: "no" },
  ]
  saveWorkflow(seed.board, "", { name: "Release notes", project: WRITING.id, nodes, edges })
  // The one a ticket and a recurrence launch, and the ticket that launches it.
  const single = [{ id: "a", type: "prompt", title: "Translate it", text: "Translate it." }]
  saveWorkflow(seed.board, "", { name: "Translation", project: WRITING.id, nodes: single, edges: [] })
  // Another project, for the list to be read one project at a time.
  seed.write("projects", { id: "0000000000000000000000000000f00e", title: "Website" })
  const source = { id: "0000000000000000000000000000f10a", title: "The June editorial", statut: "done", Type: "Rédaction" }
  seed.write("tickets", { ...source, Project: [WRITING.id] }, "Write the editorial.")
}

/**
 * Two runs of the blocked ticket in the local journal, the second long. The first failed after
 * three steps; the second asked its question after two hundred and fifty — more than one page,
 * for the button that reads further back.
 */
function journalOf(seed: Seed): void {
  const opened = (session: string) =>
    Run.start(seed.board, { ticket: ASKING, title: "A ticket that asked", session }, { describe: describeEvent })
  const first = opened("first")
  first.event({ type: "system", subtype: "init", model: "claude-sonnet-4-5-20250929" })
  // Its messages carry the uuids a session gives them, as a run written today does: each step can
  // be started again from (forks.ts).
  first.event({ ...said("I read the brief first."), uuid: "first-1" })
  const call = { type: "tool_use", id: "call-1", name: "Bash", input: { command: "make test" } }
  first.event({ type: "assistant", uuid: "first-2", message: { content: [call] } })
  const failed = { type: "tool_result", tool_use_id: "call-1", is_error: true, content: "make: *** No rule to make target" }
  first.event({ type: "user", uuid: "first-3", message: { content: [failed] } })
  first.event({ type: "result", total_cost_usd: 0.12 })
  first.end("failed", { reason: "the session ended badly" })
  const second = opened("second")
  second.event({ type: "system", subtype: "init", model: "claude-opus-4-1-20250805" })
  second.event(said("Starting again, from the start."))
  for (let index = 1; index < 249; index += 1) second.event(tool("Read", { file_path: `/repo/src/part-${index}.py` }))
  second.event(said("Which header — the dashboard's, or the public site's?"))
  second.event({ type: "result", total_cost_usd: 0.5 })
  second.end("blocked", { reason: "which header", code: "session.question" })
  // Fifteen minutes of work in all — ten, then five — and the hour between them waited on, for
  // the time the Brief adds up and the card wears.
  for (const [run, begun, minutes] of [[first, 130, 10], [second, 60, 5]] as const) {
    seed.redate("UPDATE runs SET started_at = ?, ended_at = ? WHERE id = ?", ago(begun), ago(begun - minutes), run.id)
  }
}

/**
 * Four tickets on the bell, two of them moved on since. A failure on the long ticket, now Ready
 * again, and a pull request to read on the finished one, rung ten minutes ago: the console's
 * first board read lets go of both. A pull request still in review and the question the blocked
 * ticket asked are what is left unread — its second question, the first one answered already: one
 * line for the two.
 */
function bellOf(seed: Seed): void {
  const { board } = seed
  ringBell(board, "failed", LONG, "A long ticket")
  ringBell(board, "review", GESTURES[0][0], GESTURES[0][1])
  seed.redate("UPDATE notifications SET at = ?", ago(10))
  ringBell(board, "review", REVIEWED[0][0], REVIEWED[0][1])
  ringBell(board, "question", ASKING, "A ticket with a question")
  seed.redate("UPDATE notifications SET read_at = at WHERE ticket = ?", ASKING)
  ringBell(board, "question", ASKING, "A ticket with a question")
}

/** What the runner last read of each pull request's checks, in the local state. */
function checksOf(board: Database): void {
  const now = Date.now() / 1000
  for (const [id, state, buckets] of CHECKED) {
    const checks = buckets.map((bucket, number) => {
      return { name: `job-${number}`, bucket, link: `https://github.com/example/site/actions/runs/${number}` }
    })
    keepCi(board, id, { url: pullRequest(id), head: "abc123", state, checks, since: now, asked: now })
  }
  enter(board, WAITING_CI, "checks", pullRequest(WAITING_CI))
}

/**
 * What Ponos remembers: one kept fact, and two proposals waiting. One comes from a ticket (its
 * link leads there), the other from a conversation of the MCP, which has no page to lead to.
 */
function memoryOf(board: Database): void {
  const memories = new Memories(board)
  memories.add({ text: "Prefers short reports.", kind: "preference" })
  memories.propose({ text: "The client signs off on Fridays.", kind: "project", source: "ticket", ref: ASKING })
  memories.propose({ text: "The owner is an early riser.", kind: "person", source: "chat" })
}

/** A one-pixel PNG and a one-page PDF: real files, so that the previews have something to draw. */
const PIXEL = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a5f645400000000049454e44ae426082",
  "hex",
)
const PAGE = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj
trailer<</Root 1 0 R>>
%%EOF
`)

/** The library: a charter for the Website project only, and a logo for every project. */
async function libraryOf(board: Database): Promise<void> {
  const library = new Library(board, stateDir())
  const charter = { description: "The brand charter", tags: ["brand", "client"], projects: [WEBSITE] }
  await library.save("charter.pdf", [PAGE], PAGE.length, 1 << 20, charter)
  await library.save("logo.png", [PIXEL], PIXEL.length, 1 << 20, { description: "The logo, on white", tags: ["brand"] })
}

/** A clone for Newsletter that holds one skill of its own: the read-only list's row, and a clash. */
function clonedRepository(here: string): string {
  const repository = join(here, "newsletter")
  const folder = join(repository, ".claude", "skills", "revue")
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    join(folder, "SKILL.md"),
    "---\nname: revue\ndescription: Reviews a pull request the way Newsletter does.\n---\n\nReview.\n",
  )
  execFileSync("git", ["init", "-q", repository])
  return repository
}

const BOARDS: Record<string, (seed: Seed) => void> = {
  accounts: accountsBoard,
  series: seriesBoard,
  active: activeBoard,
  workflows: workflowBoard,
}

const [given = "8790", mode = ""] = process.argv.slice(2)
const port = Number(given)
// `fresh`: unclaimed too, and on no board at all — what an installation serves before anything is
// written: nothing in `ponos.db`.
const unclaimed = mode === "unclaimed" || mode === "fresh"
// Where `accounts.spec.ts` finds it again: it reads its comments.
const here = mode === "accounts" ? join(tmpdir(), `ponos-e2e-accounts-${port}`) : mkdtempSync(join(tmpdir(), "ponos-e2e-"))
if (mode === "accounts") {
  rmSync(here, { recursive: true, force: true })
  mkdirSync(here)
}
stage(here, { signed: !unclaimed, newer: NEWER, ...(!unclaimed && { token: TOKEN }) })
process.env["PONOS_E2E_URL"] = `http://127.0.0.1:${port}`

const opened = openBoard()
if (mode !== "fresh") {
  const seed = new Seed(opened)
  const clone = clonedRepository(here)
  const write = BOARDS[mode] ?? ((one: Seed) => mainBoard(one, clone, mode === "doomed"))
  write(seed)
  journalOf(seed)
  bellOf(seed)
  checksOf(opened)
  memoryOf(opened)
  await libraryOf(opened)
}
opened.close()

// A socket's address holds a hundred characters, and the state may be deeper than that under the
// temporary directory of a session: everything from here on goes by a short link to it.
const short = mkdtempSync("/tmp/ponos-")
symlinkSync(join(here, "state"), join(short, "s"))
process.env["XDG_STATE_HOME"] = join(short, "s")

const built = new URL("../dist/", import.meta.url)
const { serve } = (await import(new URL("server/server.js", built).href)) as { serve: typeof Serve }
const serving = await serve({ assets: new URL("client", built).pathname, port })
if (typeof serving === "number") process.exit(serving)

/** What advances an execution and runs its tickets: the console only writes the launch. */
function wholeDaemon(): () => void {
  const log = openSync(join(here, "daemon.log"), "w")
  const child = spawn(process.execPath, [PONOS, "daemon"], { stdio: ["ignore", log, log] })
  return () => void child.kill()
}

const daemon = <T>(name: string) => import(new URL(`../../daemon/dist/${name}.js`, import.meta.url).href) as Promise<T>

/** The daemon's answers, without its scheduler. */
async function answersAlone(): Promise<() => void> {
  if (typeof serving === "number") return () => {}
  const { consoleAsks, consoleStreams } = await daemon<typeof Asks>("asks")
  const { listen } = await daemon<typeof Control>("control")
  const { endSession } = await daemon<typeof Ending>("ending")
  const { Runner } = await daemon<typeof Running>("runner")
  const { board, configFile, machine, state, vault } = serving.console
  let runner: Running.Runner | undefined
  /** Made when it is first asked for, and with the configuration of the moment. */
  const asked = (): Running.Runner => {
    if (runner) runner.reconfigure()
    else runner = new Runner({ board, state, vault, file: configFile, machine })
    return runner
  }
  const orders = await listen(join(state, "daemon.sock"), {
    wake: () => {},
    reload: () => {},
    stop: endSession,
    asks: consoleAsks(asked, () => {}),
    streams: consoleStreams(asked),
  })
  return () => void orders.close()
}

const quiet = mode === "workflows" ? wholeDaemon() : await answersAlone()
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    quiet()
    void serving.close().then(() => {
      for (const left of [short, here]) rmSync(left, { recursive: true, force: true })
      process.exit(0)
    })
  })
}
