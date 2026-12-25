/**
 * This Ponos written to an archive and read back: `export` and `import`, which carry what a
 * person would hand to somebody, and `migrate`, which moves the whole of it, secrets included.
 */

import { readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { trim } from "@ponos/core"
import { ConfigError } from "@ponos/core/agent"
import {
  type Archive,
  currentPause,
  EXPORTED_BY_DEFAULT,
  exportPonos,
  type ImportSaid,
  importPonos,
  openPrivate,
  readExport,
  type ToTypeAgain,
  type TransferDesk,
  TransferError,
} from "@ponos/db"
import {
  blockers,
  consoleAnswers,
  KEY,
  keptWorktrees,
  type MigrationDesk,
  MigrationError,
  migrationName,
  pack,
  timezoneName,
  type ToLookAt,
  toLookAt,
  unpack,
} from "@ponos/daemon/migration.js"
import { version } from "@ponos/daemon/version.js"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, BOLD, complain, dim, GREEN, ok, pausedLine, publicName, RED, refused, RESET, say, title, warn, YELLOW } from "../terminal.ts"
import { asked, running } from "./halting.ts"

/** What the archive or the machine refuses is a line, not a trace. */
async function refusing(act: () => number | Promise<number>): Promise<number> {
  try {
    return await act()
  } catch (error) {
    if (error instanceof TransferError || error instanceof MigrationError) return refused(error)
    throw error
  }
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const isFolder = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
const inside = (path: string, name: string): string => (isFolder(path) ? join(path, name) : path)
const counted = (counts: object): string =>
  Object.entries(counts)
    .map(([key, number]) => `${key} ${number}`)
    .join(", ")

const transferDesk = (here: Here): TransferDesk => ({
  board: here.board(),
  file: here.file(),
  vault: here.vault(),
  environment: here.machine.environment,
  version: version(),
})

const field = (entry: unknown, key: string) => String((entry as Record<string, unknown> | null)?.[key] ?? "")

/** The secrets an archive does not carry, by name: what to type again after an import. */
function sayWhatToType({ config, own, vault }: ToTypeAgain): void {
  const configured = new Set(config.map((entry) => field(entry, "name")))
  const names = [
    ...vault.map((entry) => field(entry, "name")),
    ...config.map((entry) => `${field(entry, "name")} (${field(entry, "setting")})`),
    ...own.map(String).filter((name) => !configured.has(name)),
  ]
  if (names.length > 0) say(`${dim("not in the archive, to type again after an import:")} ${names.join(", ")}`)
}

/** `ponos export`: one archive, never its vault, never a secret. */
export function exported(here: Here, given: Values): Promise<number> {
  const skipped = new Set(given.texts("skip"))
  // With them unless `--no-tickets` was said.
  const tickets = !given.has("tickets") || given.flag("tickets")
  const categories = EXPORTED_BY_DEFAULT.filter((key) => !skipped.has(key) && (key !== "tickets" || tickets))
  return refusing(() => {
    const chosen = given.flag("conversations") ? [...categories, "conversations"] : categories
    const { archive, manifest, name } = exportPonos(transferDesk(here), chosen)
    const target = inside(given.text("output") || name, name)
    try {
      writeFileSync(openPrivate(target, "w"), archive)
    } catch (error) {
      complain(`${RED}cannot write${RESET} ${target}: ${reason(error)}`)
      return 1
    }
    say(`exported to ${target} — ${counted(manifest.counts)}`)
    sayWhatToType(manifest.secrets)
    return 0
  })
}

/** The word typed whole, or `--yes`; without a terminal, what to add to the line. */
async function agreed(question: string, unasked: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    refused(unasked)
    return false
  }
  if (trim(await asked(question)).toLowerCase() === "yes") return true
  say("nothing imported")
  return false
}

function sayImported({ applied, backup, categories, chosen, created, mode, ponos, secrets }: ImportSaid): void {
  say(`${applied ? "imported" : "would import"} (${mode}) from an export of Ponos ${ponos}, ${created}`)
  for (const { conflicts, count, ignored, imported: arrived, key } of categories) {
    if (!chosen.includes(key)) continue
    const conflicting = conflicts.length > 0 ? `, ${conflicts.length} in conflict: ${conflicts.slice(0, 10).join(", ")}` : ""
    say(`  ${key}: ${arrived} of ${count}, ${ignored} already here${conflicting}`)
  }
  if (backup) say(`the database as it was: ${backup}`)
  sayWhatToType(secrets)
}

/** `ponos import`: an archive of `ponos export` read into this Ponos, merged unless `--replace`. */
export function imported(here: Here, given: Values): Promise<number> {
  return refusing(async () => {
    const path = given.text("archive") ?? ""
    let blob: Buffer
    try {
      blob = readFileSync(path)
    } catch (error) {
      complain(`${RED}cannot read${RESET} ${path}: ${reason(error)}`)
      return 1
    }
    const archive: Archive = readExport(blob, version())
    const [apply, replace] = [!given.flag("dry_run"), given.flag("replace")]
    let confirmed = given.flag("yes")
    if (apply && replace && !confirmed) {
      confirmed = await agreed(
        "Replace what this Ponos holds in those categories? Type yes: ",
        "--replace empties the chosen categories first — add --yes to confirm it",
      )
      if (!confirmed) return 1
    }
    const only = given.texts("only")
    const mode = replace ? "replace" : "merge"
    sayImported(importPonos(transferDesk(here), archive, { categories: only?.length ? only : null, mode, apply, confirmed }))
    return 0
  })
}

const migrationDesk = (here: Here): MigrationDesk => ({
  state: here.state,
  file: here.file(),
  vault: here.vault(),
  machine: here.machine,
  version: version(),
})

const inProgress = (here: Here): string[] =>
  running(here).map((ticket) => `${publicName(here.board(), ticket.id)}  ${ticket.title}`)

/** What to look at again on the other machine: clones, recurrences, the browsers of before. */
function sayToLookAt({ byHand, mentions, recurrences }: ToLookAt): void {
  if (byHand.length > 0) {
    title(`${byHand.length} project(s) with no GitHub repository — copy their clone by hand`)
    for (const { name, path } of byHand) warn(`${name}  ${dim(path)}`)
  }
  title(`${recurrences.length} recurrence(s) — check each one's hour after the import`)
  for (const { active, at, cadence, day, outdated, title: name } of recurrences) {
    const mark = active ? `${GREEN}✓${RESET}` : dim("·")
    const named = outdated.length > 0 ? `  ${YELLOW}names ${outdated.join(", ")}${RESET}` : ""
    say(`  ${mark} ${name}  ${dim([cadence, day, at].filter(Boolean).join(" "))}${named}`)
  }
  if (mentions.length === 0) return
  title(`${mentions.length} other place(s) naming Claude in Chrome or a deviceId`)
  for (const { kind, title: name, words } of mentions) warn(`${kind}: ${name}  ${dim(words.join(", "))}`)
}

const unsavedOf = (worktrees: Awaited<ReturnType<typeof keptWorktrees>>) => worktrees.filter(({ state }) => state !== "clean")

/** `ponos migrate check`: what stands in the way, and what no archive carries. */
export async function migrateCheck(here: Here): Promise<number> {
  const { port } = here.config.web
  const sessions = inProgress(here)
  title("Before moving")
  const held = currentPause(here.state)
  if (held) ok(pausedLine(held))
  else warn("not paused — ponos pause")
  for (const line of blockers(here.state, sessions)) bad(line)
  if (sessions.length === 0) ok("no session running")
  if (await consoleAnswers(port)) warn(`the console answers on port ${port} — \`ponos service off\` before the export`)
  const worktrees = await keptWorktrees(here.state)
  const unsaved = unsavedOf(worktrees)
  title(`${worktrees.length} worktree(s), ${unsaved.length} with work only this machine has`)
  for (const { branch, name, state } of unsaved) warn(`${name}  ${branch || "?"}  ${dim(state)}`)
  sayToLookAt(toLookAt(here.board().client))
  say(dim(`this machine's timezone: ${timezoneName(here.machine) || "unknown"}`))
  return 0
}

/** `ponos migrate export`: the whole of it, secrets included, between two quiet machines. */
export function migrateExport(here: Here, given: Values): Promise<number> {
  void here.config
  return refusing(async () => {
    const target = inside(given.text("output") || migrationName(), migrationName())
    const { carried } = await pack(migrationDesk(here), here.board(), target, inProgress(here))
    say(`written ${target} — ${carried.join(", ")}`)
    const unsaved = unsavedOf(await keptWorktrees(here.state))
    if (unsaved.length > 0) warn(`${unsaved.length} worktree(s) hold work that is not in the archive — ponos migrate check`)
    if (carried.includes(KEY)) {
      say(
        `${YELLOW}it holds the vault and its key: every secret of this Ponos.${RESET} ` +
          "Carry it over the tailnet, and delete it once imported.",
      )
    }
    return 0
  })
}

/** The console's port, even where the configuration to be replaced cannot be read. */
function portOf(here: Here): number {
  try {
    return here.read().web.port
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return 8787
  }
}

const agreedTo = () =>
  agreed(
    "Replace this Ponos with the archive's? What is here is moved aside. Type yes: ",
    "the import replaces this Ponos — add --yes to confirm it",
  )

/** `ponos migrate import`. The board is not opened here: the file under it is about to be replaced. */
export async function migrateImport(here: Here, given: Values): Promise<number> {
  const apply = !given.flag("dry_run")
  if (apply && !given.flag("yes") && !(await agreedTo())) return 1
  return refusing(async () => {
    const said = await unpack(migrationDesk(here), given.text("archive") ?? "", { apply, port: portOf(here) })
    say(`${apply ? "imported" : "would import"} a Ponos ${said.ponos} of ${said.created} — ${counted(said.counts)}`)
    if (said.kept) say(`what was here: ${said.kept}`)
    if (said.key) say(`the vault's key: ${said.key}`)
    const { archive, here: local } = said.timezone
    if (archive && archive !== local) {
      warn(
        `the recurrences were written for ${archive}, and this machine is in ` +
          `${local || "an unknown zone"}: set TZ=${archive}`,
      )
    }
    if (said.dropped.length > 0) say(`cloned again from GitHub at their first ticket: ${said.dropped.join(", ")}`)
    sayToLookAt(said)
    if (apply) say(`${BOLD}Ponos is paused.${RESET} Check, then: ponos resume`)
    return 0
  })
}
