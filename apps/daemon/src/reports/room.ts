/**
 * Whether this machine has room for one more session: memory, cores, disk — `reports.py`.
 *
 * What a session costs is not known until it runs, but what the machine has left is. Short of
 * any, nothing new is started and the ticket stays in ready; what runs is left alone, since
 * killing it would spend what it has already cost. Each shortage is said once while it lasts.
 */

import { firstLine } from "@ponos/core"
import { stateDir } from "@ponos/db"

import { log } from "../log.ts"
import type { ReportsDesk } from "./desk.ts"
import { nowSeconds } from "./time.ts"

/** What the machine has left; null for enough, or for a machine that cannot say. */
export interface Resources {
  /** Free memory, in MB, when it is under that. */
  shortOfMemory: (minimum: number) => number | null
  /** The load of the last minute and the cores, when it is over that many per core. */
  overloaded: (perCore: number) => { load: number; cores: number } | null
  /** Free disk where that folder is, in MB, when it is under that. */
  shortOfDisk: (minimum: number, folder: string) => number | null
}

export interface RoomDesk extends ReportsDesk {
  readonly resources: Resources
  tidy: () => Promise<unknown>
}

/** Seconds between two tidies a low disk may cost: each reads the whole board. */
const TIDY_EVERY = 600

/** One for as long as the runner lives: what it has already said. */
export class Room {
  readonly #desk: RoomDesk
  readonly #said = new Set<string>()
  #tidied = 0

  constructor(desk: RoomDesk) {
    this.#desk = desk
  }

  async forASession(): Promise<boolean> {
    if (this.#desk.dryRun) return true
    return this.#inMemory() && this.#onCpu() && (await this.onDisk())
  }

  #inMemory(): boolean {
    const { config, resources, voice } = this.#desk
    const minimum = config.runner.min_free_memory_mb
    const free = resources.shortOfMemory(minimum)
    return free === null ? this.#eased("memory") : this.#short("memory", voice.say("memory-short", { free, minimum }))
  }

  #onCpu(): boolean {
    const { config, resources, voice } = this.#desk
    const perCore = config.runner.max_load_per_core
    const found = resources.overloaded(perCore)
    if (!found) return this.#eased("load")
    const { load, cores } = found
    const values = { load: load.toFixed(1), ceiling: general(perCore * cores), per_core: general(perCore), cores }
    return this.#short("load", voice.say("load-high", values))
  }

  /** A tidy first, then a refusal: a full disk once failed fifteen tickets at once. */
  async onDisk(): Promise<boolean> {
    const desk = this.#desk
    const minimum = desk.config.runner.min_free_disk_mb
    const short = () => desk.resources.shortOfDisk(minimum, stateDir())
    if (desk.dryRun || short() === null) return this.#eased("disk")
    if (nowSeconds() - this.#tidied > TIDY_EVERY) {
      this.#tidied = nowSeconds()
      desk.say("Disk space is low — tidying before starting anything.")
      try {
        await desk.tidy()
      } catch (error) {
        log.error(`tidy failed: ${String(error)}`)
        desk.say(`  ! tidy failed: ${firstLine(error)}`)
      }
    }
    const free = short()
    if (free === null) return this.#eased("disk")
    const text = desk.voice.say("disk-short", { free, minimum })
    if (!this.#said.has("disk")) desk.outward.screen({ title: "Ponos — disk full", text, urgent: true })
    return this.#short("disk", text)
  }

  #eased(what: string): true {
    this.#said.delete(what)
    return true
  }

  #short(what: string, sentence: string): false {
    if (!this.#said.has(what)) this.#desk.say(sentence)
    this.#said.add(what)
    return false
  }
}

/** A number without the zeros nobody reads: `30`, `1.5`. */
const general = (value: number): string => String(Number(value.toPrecision(6)))
