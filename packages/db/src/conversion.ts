/**
 * An older `config.toml` brought to today's format, whole — `conversion.convert`.
 *
 * `converted`, of `@ponos/core/agent`, says what the text becomes; here is what leaves it:
 * the secrets into the vault, `[projects]` and `[vault.projects]` into each project's own
 * settings. Once, and only when `ponos config` asks: a migration every start would run is a
 * migration nobody sees.
 */

import { existsSync, readFileSync } from "node:fs"

import { casefold, trim } from "@ponos/core"
import { ConfigError, converted } from "@ponos/core/agent"

import { type ConfigFile, isVaultFailure } from "./config-file.ts"
import type { Database } from "./database.ts"
import { writePrivate } from "./disk.ts"
import { quietly } from "./errors.ts"
import type { Page } from "./page.ts"
import { Pages } from "./pages.ts"
import { ProjectSettings } from "./project-settings.ts"
import { vaultProblem } from "./secrets.ts"

/** What was done, each line worded for `ponos config` to print. */
export interface Converted {
  moved: string[]
  removed: string[]
  notes: string[]
  /** Where the previous text is kept, null when the file was left as it is. */
  backup: string | null
}

/**
 * Rewrite an older file; nothing when it already is in today's format. The secrets go
 * first: a vault that cannot take them stops everything, as dropping `[openrouter]` must
 * never drop its key.
 */
export function convertConfig(file: ConfigFile, board: Database): Converted {
  const { path } = file
  if (!existsSync(path)) throw new ConfigError(`configuration not found: ${path}`)
  const read = () => readFileSync(path, "utf8").replace(/\r\n?/g, "\n")
  converted(read(), path) // refused before anything moves when it is not TOML
  let secrets: string[]
  try {
    secrets = file.moveSecrets()
  } catch (error) {
    if (!isVaultFailure(error)) throw error
    throw new ConfigError(
      `the secrets of ${path} could not be moved into Ponos's vault — ${error.message}. Nothing was converted`,
    )
  }
  return file.locked(() => {
    const original = read()
    const { text, moved, removed, projects, vaultProjects } = converted(original, path)
    const into = new Moving(board)
    into.paths(projects)
    into.keys(vaultProjects)
    if (text !== original) {
      writePrivate(`${path}.old.bak`, original)
      file.replace(text)
    }
    return {
      moved: [...secrets.map((name) => `${name} → Ponos's vault`), ...into.moved, ...moved],
      removed,
      notes: into.notes,
      backup: text === original ? null : `${path}.old.bak`,
    }
  })
}

/** The tables of the file that are each project's own now. */
class Moving {
  readonly moved: string[] = []
  readonly notes: string[] = []
  readonly #board: Database
  readonly #settings: ProjectSettings
  #known: Page[] | null = null

  constructor(board: Database) {
    this.#board = board
    this.#settings = new ProjectSettings(board)
  }

  #project(name: string): Page | undefined {
    this.#known ??= quietly([], () => new Pages(this.#board, (text) => text).query("projects"))
    return this.#known.findLast((page) => casefold(trim(page.title)) === casefold(trim(name)))
  }

  /** Each path into its project's settings; its own, if it has one, wins. */
  paths(table: Readonly<Record<string, unknown>>): void {
    for (const [name, value] of Object.entries(table)) {
      const line = `projects."${name}"`
      const page = this.#project(name)
      if (!page) {
        this.notes.push(`${line}: no project of that name on the board — dropped (the line is in old.bak)`)
        continue
      }
      if (this.#settings.path(page.id)) {
        this.notes.push(`${line}: ${page.title} already has a path of its own, which is kept`)
      } else {
        this.#settings.setPath(page.id, page.title, String(value))
      }
      this.moved.push(`${line} → the Settings tab of ${page.title}`)
    }
  }

  /** Each table of keys into its project's own, which win variable by variable. */
  keys(table: Readonly<Record<string, unknown>>): void {
    for (const [name, entries] of Object.entries(table)) {
      const line = `vault.projects."${name}"`
      const page = this.#project(name)
      if (!page) {
        this.notes.push(`${line}: no project of that name on the board — dropped`)
        continue
      }
      if (typeof entries !== "object" || entries === null) {
        this.notes.push(`${line} is neither a table nor a list — dropped`)
        continue
      }
      const pairs: [string, unknown][] = Array.isArray(entries)
        ? entries.map((key: unknown) => [String(key), key])
        : Object.entries(entries)
      const kept: Record<string, string> = {}
      for (const [variable, item] of pairs.map(([key, one]) => [trim(key), trim(String(one))] as const)) {
        const why = vaultProblem(variable, item)
        if (why) this.notes.push(`${line}: ${why} — dropped`)
        else kept[variable] = item
      }
      this.#settings.setVault(page.id, page.title, { ...kept, ...this.#settings.vault(page.id) })
      this.moved.push(`${line} → the Settings tab of ${page.title}`)
    }
  }
}
