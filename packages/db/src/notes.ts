/**
 * What a project has learned, kept as notes the next tickets read — `notes.py`.
 *
 * **Proposed is not kept.** A prompt that grew on its own would be the quiet way for a wrong
 * guess to steer every later ticket: a person says yes first. **A discarded proposal never
 * comes back**: it is remembered by its fingerprint. **And a ceiling**: a note that does not
 * fit is refused by name, never silently cut.
 */

import { cleanFact, Invalid, length, NOTE_LIMIT } from "@ponos/core"

import { quietly } from "./errors.ts"
import { fingerprint } from "./fingerprint.ts"
import { projectKey, type ProjectSettings } from "./project-settings.ts"

/** The kept notes of a project together, in characters. */
export const KEPT_LIMIT = 2000
/** Past it, the oldest proposal makes room. */
const PROPOSED_LIMIT = 10
const DROPPED_LIMIT = 200

/** A note that cannot be kept, said for whoever wrote it. */
export class NoteRefused extends Invalid {}

type Held = ReturnType<ProjectSettings["notes"]>

const clean = (text: string): string => cleanFact(text, NOTE_LIMIT)

function known(notes: readonly string[], text: string): boolean {
  const mark = fingerprint(text)
  return notes.some((note) => fingerprint(note) === mark)
}

export class Notes {
  readonly #settings: ProjectSettings

  constructor(settings: ProjectSettings) {
    this.#settings = settings
  }

  /** `kept` is read by the sessions, `proposed` waits for a person. */
  read(project: string): { kept: string[]; proposed: string[] } {
    return quietly({ kept: [], proposed: [] }, () => {
      const { kept, proposed } = this.#settings.notes(project)
      return { kept, proposed }
    })
  }

  /** Put a lesson to the person; false when it is empty, known, kept or thrown away before. */
  propose(project: string, name: string, text: string): boolean {
    const lesson = clean(text)
    if (!lesson || !projectKey(project)) return false
    return quietly(false, () => {
      const held = this.#settings.notes(project)
      if (held.dropped.includes(fingerprint(lesson)) || known([...held.kept, ...held.proposed], lesson)) return false
      held.proposed = [...held.proposed, lesson].slice(-PROPOSED_LIMIT)
      this.#settings.setNotes(project, name, held)
      return true
    })
  }

  #change(project: string, name: string, work: (held: Held) => void): void {
    const held = this.#settings.notes(project)
    work(held)
    this.#settings.setNotes(project, name, held)
  }

  /** Keep a proposal, as it is or as the person rewrote it. */
  keep(project: string, name: string, text: string, edited = ""): void {
    this.#change(project, name, (held) => {
      take(held, text)
      add(held, edited || text)
    })
  }

  /** A note written by hand, kept at once. */
  add(project: string, name: string, text: string): void {
    this.#change(project, name, (held) => add(held, text))
  }

  /** Throw a proposal away for good. */
  drop(project: string, name: string, text: string): void {
    this.#change(project, name, (held) => {
      take(held, text)
      const mark = fingerprint(text)
      if (!held.dropped.includes(mark)) held.dropped = [...held.dropped, mark].slice(-DROPPED_LIMIT)
    })
  }

  edit(project: string, name: string, index: number, text: string): void {
    this.#change(project, name, (held) => {
      if (held.kept[index] === undefined) throw new NoteRefused("this note does not exist any more")
      const note = clean(text)
      if (!note) throw new NoteRefused("a note cannot be empty")
      const kept = held.kept.with(index, note)
      if (!fits(kept)) throw new NoteRefused(`the notes of a project hold ${KEPT_LIMIT} characters at most`)
      held.kept = kept
    })
  }

  /** Delete a kept note. Learned again, it is proposed again: it was not refused. */
  delete(project: string, name: string, index: number): void {
    this.#change(project, name, (held) => {
      if (held.kept[index] === undefined) throw new NoteRefused("this note does not exist any more")
      held.kept.splice(index, 1)
    })
  }
}

function fits(notes: readonly string[]): boolean {
  return notes.reduce((total, note) => total + length(note), 0) <= KEPT_LIMIT
}

function take(held: Held, text: string): void {
  const index = held.proposed.indexOf(text)
  if (index < 0) throw new NoteRefused("this proposal is not waiting any more")
  held.proposed.splice(index, 1)
}

function add(held: Held, text: string): void {
  const note = clean(text)
  if (!note) throw new NoteRefused("a note cannot be empty")
  if (known(held.kept, note)) return
  if (!fits([...held.kept, note])) {
    throw new NoteRefused(
      `the notes of a project hold ${KEPT_LIMIT} characters at most: ` +
        "shorten or delete one before keeping another",
    )
  }
  held.kept.push(note)
}
