/**
 * The day the snapshots were written, for whoever loads this: the tests and the processes they
 * start. The clock goes on from there, so that a wait is still a wait, and "2 days ago" or what
 * is due this week says the same whenever the suite runs.
 */

const THEN = Date.UTC(2026, 11, 28, 9, 30)
const { Date: Real } = globalThis
const late = Real.now() - THEN

globalThis.Date = class Date extends Real {
  constructor(...given) {
    if (given.length === 0) super(Real.now() - late)
    else super(...given)
  }

  static now() {
    return Real.now() - late
  }

  /** Those made by Node itself, a file's for one, are dates too. */
  static [Symbol.hasInstance](one) {
    return one instanceof Real
  }
}
