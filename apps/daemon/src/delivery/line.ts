/**
 * The merges of one repository, one at a time — the state `delivery.py` keeps on a run.
 *
 * Each merge leaves the other pull requests of its repository behind. Racing to the same
 * base, the merges of a pass and the forced ones of its sessions made each other “behind”
 * while they were being replayed. So they stand in a line, held across a replay and the merge
 * it ends in, and never across a wait for CI.
 */

import type { TicketRecord } from "@ponos/db"

/** The repository a pull request belongs to: its address up to `/pull/`. */
export function repositoryOf(url: string): string {
  return url.split("/pull/", 1)[0] ?? url
}

export class MergeLine {
  /** The tickets whose pull request is handed to a session for its red checks. */
  readonly red = new Set<string>()
  readonly #last = new Map<string, Promise<unknown>>()
  readonly #landed = new Map<string, number>()
  readonly #replayedAfter = new Map<string, number>()

  /** Do that work once every earlier one of the same repository is over, however it ended. */
  inTurn<T>(url: string, work: () => Promise<T>): Promise<T> {
    const repository = repositoryOf(url)
    const mine = (this.#last.get(repository) ?? Promise.resolve()).then(work, work)
    this.#last.set(repository, mine)
    return mine
  }

  /** One more pull request this runner has merged there. */
  landed(url: string): void {
    this.#landed.set(repositoryOf(url), this.#landedIn(url) + 1)
  }

  replayed({ id }: TicketRecord, url: string): void {
    this.#replayedAfter.set(id, this.#landedIn(url))
  }

  /**
   * Did this runner merge into the repository since it last replayed the ticket? The replay is
   * then owed to its own queue, which is finite, and not to a base somebody else keeps moving.
   */
  movedByUs({ id }: TicketRecord, url: string): boolean {
    const last = this.#replayedAfter.get(id)
    return last !== undefined && this.#landedIn(url) > last
  }

  #landedIn(url: string): number {
    return this.#landed.get(repositoryOf(url)) ?? 0
  }
}
