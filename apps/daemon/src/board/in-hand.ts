/**
 * The tickets a pass is working on, held out of its readings of the board — `board.InHand`.
 *
 * It used to be every ticket the pass had *ever* started, and a pass now lasts for hours: two
 * tickets blocked at 23:20 and moved back to ready by hand were still being skipped at 23:50,
 * with nothing anywhere to say why. Being moved back to ready is asking for the ticket to be
 * run again, so it is held out only while a session of this pass is really on it.
 *
 * What the Python adds, fifteen seconds after that, was for a board service whose queries lag
 * behind its writes. Here the board is a file read after it was written, and a ticket you put
 * back in ready the second it ends starts at once.
 */

export class InHand {
  /** The repository each works in, "" for none. */
  readonly #projects = new Map<string, string>()
  readonly #leaving: (ticket: string) => void

  /** `leaving` is told of every ticket let go: whichever way its work ended, this is where it goes through. */
  constructor(leaving: (ticket: string) => void = () => {}) {
    this.#leaving = leaving
  }

  take(ticket: string, project = ""): void {
    this.#projects.set(ticket, project)
  }

  /** How many sessions of this pass are working in that project's repository. */
  holding(project: string): number {
    return [...this.#projects.values()].filter((name) => name === project).length
  }

  get tickets(): ReadonlySet<string> {
    return new Set(this.#projects.keys())
  }

  leave(ticket: string): void {
    if (this.#projects.delete(ticket)) this.#leaving(ticket)
  }

  has(ticket: string): boolean {
    return this.#projects.has(ticket)
  }
}
