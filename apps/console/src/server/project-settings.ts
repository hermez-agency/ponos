/**
 * What a project decides for itself, above the file, and the notes its sessions read — the
 * half of `web/configuration.py` that is a project's.
 *
 * What the file would say anyway is not a decision of the project's: a switch put back where
 * the file has it hands the question back to the file.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import {
  bare,
  checkedAccess,
  Invalid,
  isCovered,
  isProjectless,
  type Kind,
  KINDS,
  planRule,
  previewSetting,
  SUBTYPES,
  trim,
  NOTE_LIMIT,
  Voice,
} from "@ponos/core"
import {
  BROWSERS,
  chrome,
  combined,
  docker,
  expanded,
  forcesValidation,
  guardsTable,
  parsed,
  RESERVED_VARIABLES,
} from "@ponos/core/agent"
import {
  BrowserProfiles,
  choosePrefix,
  guardBlocks,
  isVaultFailure,
  KEPT_LIMIT,
  Notes,
  prefixOf,
  projectKey,
  ProjectSettings,
  sitesOf,
  type Validation,
} from "@ponos/db"

import { text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { nameKept, orWithout, type ProjectRow, projectRows } from "./projects.ts"
import { validationFields, withoutDocker } from "./settings.ts"

type Fields = Readonly<Record<string, unknown>>

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === "string"

// -- reading ---------------------------------------------------------------------

/** The project's own word on a yes or no, and what the file says of it. */
const decided = (own: boolean | null, everywhere: boolean) => ({ enabled: own ?? everywhere, own: own !== null, global: everywhere })

/** The `.ponos.toml` of the project's folder; empty when there is none to read. */
function ownFile({ machine }: PonosConsole, row: ProjectRow | undefined): Fields {
  const folder = row?.path || row?.configured
  if (!folder) return {}
  try {
    return parsed(readFileSync(join(expanded(folder, machine.home), ".ponos.toml"), "utf8"))
  } catch {
    return {}
  }
}

/** The rules its sessions are held to, and what they blocked lately. */
function guardsOf(console: PonosConsole, row: ProjectRow | undefined) {
  const own = guardsTable(ownFile(console, row))
  const { default_branch: _, ...rules } = combined(console.config.guards, own)
  return {
    rules,
    own: own.read_only.length + own.forbidden.length + own.commands.length > 0 || own.allow_git !== null,
    blocks: row ? guardBlocks(console.board, row.name) : [],
  }
}

function vaultNames({ vault }: PonosConsole): string[] {
  try {
    return vault.entries().map(({ name }) => name).toSorted()
  } catch (error) {
    if (!isVaultFailure(error)) throw error
    return []
  }
}

/** What a project decides for itself, and what the file decides when it does not. */
export async function projectSettingsView(console: PonosConsole, given: string) {
  const { board, config, daemon, state } = console
  const { runner } = config
  const id = projectKey(given)
  const settings = new ProjectSettings(board)
  const row = projectRows(console).find((one) => one.id === id)
  const name = row?.name ?? ""
  const everywhere = Object.fromEntries(KINDS.map((kind) => [kind, forcesValidation(runner, kind)]))
  const [validation, ideas, localCi, browser] = [settings.validation(id), settings.ideas(id), settings.localCi(id), settings.browser(id)]
  const [found, missing] = await Promise.all([docker(), orWithout("", async () => (await daemon.browser()).missing)])
  return {
    id,
    validation: { own: validation !== null, values: validation ?? everywhere, global: everywhere, fields: validationFields() },
    ideas: {
      enabled: isCovered(runner, { id, name, own: ideas, shelved: false }),
      own: ideas !== null,
      schedule: runner.ideas_schedule,
    },
    local_ci: {
      ...decided(localCi.enabled, runner.local_ci),
      command: localCi.command,
      docker: found.running,
      unavailable: withoutDocker(found),
    },
    self_review: decided(settings.selfReview(id), runner.self_review),
    setup: settings.setup(id),
    preview: { ...settings.preview(id), chrome: chrome() !== "" },
    plan: { ...settings.plan(id), column: true },
    browser: {
      value: browser ?? config.browser.default,
      own: browser !== null,
      global: config.browser.default,
      missing,
      project: name,
      sites: name ? sitesOf(new BrowserProfiles(state).load(name)) : [],
    },
    diagnostic: { ...settings.diagnostic(id), entries: vaultNames(console) },
    path: { value: settings.path(id) },
    vault: { entries: settings.vault(id), provider: config.vault.provider },
    guards: guardsOf(console, row),
    prefix: { value: board.write((orm) => prefixOf(orm, id)), fixed: isProjectless(id) },
  }
}

// -- saving ----------------------------------------------------------------------

/** Why the vault cannot hand that variable over, "" when it can. */
function variableProblem(variable: string, item: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)) return `'${variable}' is not an environment variable name`
  if (RESERVED_VARIABLES.has(variable) || variable.startsWith("PONOS_")) {
    return `${variable} is the runner's own, and is not handed to a project`
  }
  return item ? "" : `${variable} names no item to read`
}

interface Saving {
  console: PonosConsole
  settings: ProjectSettings
  id: string
  name: string
}

/** Checks one setting as it was sent, and gives back what writes it. */
type Reader = (given: Fields, saving: Saving) => (() => void) | Promise<() => void>

/** Each setting by the key the page sends it under; one a page sends with others is checked with them. */
const READERS: Readonly<Record<string, Reader>> = {
  validation: ({ own, values }, { settings, id, name }) => {
    if (typeof own !== "boolean") throw new Invalid("say whether the project has its own automatic validation")
    const chosen = values || {}
    if (!isFields(chosen) || !Object.entries(chosen).every(([kind, on]) => KINDS.includes(kind as Kind) && typeof on === "boolean")) {
      throw new Invalid("automatic validation is a switch for each type of ticket")
    }
    // A type left out is off, never the file's: the choice would change the day somebody edits it.
    return () => settings.setValidation(id, name, own ? (chosen as Partial<Validation>) : null)
  },
  diagnostic: (given, { settings, id, name }) => {
    if ("ready" in given && typeof given["ready"] !== "boolean") throw new Invalid("say whether fix tickets go straight to Ready")
    const access = checkedAccess(given)
    return () => settings.setDiagnostic(id, name, access)
  },
  path: ({ value }, { console, settings, id, name }) => {
    if (!isText(value)) throw new Invalid("say where the project's repository is, or leave it empty")
    if (isProjectless(id) && trim(value)) throw new Invalid(new Voice(console.config.runner.language).say("projectless-no-repository"))
    return () => settings.setPath(id, name, value)
  },
  vault: ({ entries }, { settings, id, name }) => {
    if (!isFields(entries) || !Object.values(entries).every(isText)) throw new Invalid("say each variable and the item it is read from")
    const granted = entries as Readonly<Record<string, string>>
    for (const [variable, item] of Object.entries(granted).map(([one, other]) => [trim(one), trim(other)] as const)) {
      const problem = variable || item ? variableProblem(variable, item) : ""
      if (problem) throw new Invalid(problem)
    }
    return () => settings.setVault(id, name, granted)
  },
  browser: ({ value }, { console, settings, id, name }) => {
    const chosen = BROWSERS.find((one) => one === value)
    if (!chosen) throw new Invalid("say which browser the project's external tickets use")
    return () => settings.setBrowser(id, name, chosen === console.config.browser.default ? null : chosen)
  },
  plan: (given, { settings, id, name }) => {
    const { priority = null, subtypes = [] } = given
    if (priority !== null && !(Number.isInteger(priority) && Number(priority) >= 0 && Number(priority) <= 100)) {
      throw new Invalid("a priority is a number from 0 to 100, or none")
    }
    if (!Array.isArray(subtypes) || !subtypes.every((key) => SUBTYPES.includes(key))) throw new Invalid("say which sub-types are planned first")
    return () => settings.setPlan(id, name, planRule(given))
  },
  preview: (given, { settings, id, name }) => {
    if (!isText(given["command"]) || !isText(given["url"]) || !Array.isArray(given["pages"])) {
      throw new Invalid("say what starts the project, its address and the pages to photograph")
    }
    return () => settings.setPreview(id, name, previewSetting(given))
  },
  self_review: ({ enabled }, { console, settings, id, name }) => {
    if (typeof enabled !== "boolean") throw new Invalid("say whether the project's branches are reviewed before their pull request")
    return () => settings.setSelfReview(id, name, enabled === console.config.runner.self_review ? null : enabled)
  },
  setup: ({ command }, { settings, id, name }) => {
    if (!isText(command)) throw new Invalid("say what runs in the project's worktrees before a session")
    return () => settings.setSetup(id, name, command)
  },
  local_ci: async ({ enabled, command = "" }, { console, settings, id, name }) => {
    if (typeof enabled !== "boolean" || !isText(command)) throw new Invalid("say whether the project runs its CI locally, and with what")
    const unavailable = enabled ? withoutDocker(await docker()) : ""
    if (unavailable) throw new Invalid(unavailable)
    const own = enabled === console.config.runner.local_ci ? null : enabled
    return () => settings.setLocalCi(id, name, { enabled: own, command })
  },
  ideas: ({ enabled }, { console, settings, id, name }) => {
    if (typeof enabled !== "boolean") throw new Invalid("say whether ideas are found for the project")
    const everywhere = isCovered(console.config.runner, { id, name, own: null, shelved: false })
    return () => {
      settings.setIdeas(id, name, enabled === everywhere ? null : enabled)
      console.hub.publish("ideas", { settings: true })
    }
  },
  // The tickets already numbered keep their ids.
  prefix: ({ value }, { console, id }) => () => void console.board.write((orm) => choosePrefix(orm, id, text(value))),
}

/** Give a project settings of its own, or hand them back to the file: all that were sent, or none. */
export async function saveProjectSettings(console: PonosConsole, given: string, sent: Fields) {
  const { board, hub } = console
  const id = projectKey(given)
  const saving: Saving = { console, settings: new ProjectSettings(board), id, name: nameKept(console, id) }
  const said = Object.entries(READERS).flatMap(([key, read]) => {
    const value = sent[key]
    if (value === undefined || value === null) return []
    if (!isFields(value) && key === "validation") throw new Invalid("say whether the project has its own automatic validation")
    return isFields(value) ? [[read, value] as const] : []
  })
  if (said.length === 0) throw new Invalid("say whether the project has its own automatic validation")
  const writes = await Promise.all(said.map(([read, value]) => read(value, saving)))
  board.write(() => {
    for (const write of writes) write()
  })
  hub.publish("settings", { project: id })
  return projectSettingsView(console, id)
}

// -- its notes -------------------------------------------------------------------

/** The kept notes, which sessions read, and the proposals that wait for a person. */
export function projectNotes({ board }: PonosConsole, given: string) {
  const id = projectKey(given)
  return { id, ...new Notes(new ProjectSettings(board)).read(id), limit: NOTE_LIMIT, capacity: KEPT_LIMIT }
}

/** Keep, drop, add, edit or delete a note: one `action` of the five, with its text or its place. */
export function saveProjectNotes(console: PonosConsole, given: string, sent: Fields) {
  const { action, text: said = "", index = -1 } = sent
  if (!isText(said) || !Number.isInteger(index)) throw new Invalid("a note is text, and a kept one is told by its place")
  const id = projectKey(given)
  const [name, place] = [nameKept(console, id), Number(index)]
  const notes = new Notes(new ProjectSettings(console.board))
  if (action === "keep") notes.keep(id, name, said, text(sent["edited"]))
  else if (action === "drop") notes.drop(id, name, said)
  else if (action === "add") notes.add(id, name, said)
  else if (action === "edit") notes.edit(id, name, place, said)
  else if (action === "delete") notes.delete(id, name, place)
  else throw new Invalid("say what to do with the notes: keep, drop, add, edit or delete")
  console.hub.publish("settings", { project: bare(id) })
  return projectNotes(console, id)
}
