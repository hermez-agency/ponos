/* Which project the two-column list opens on, without a DOM.
 *
 * Kept apart like `project-search.ts`, so `node --test` reads it as it stands.
 * A list that opens on an empty panel makes everybody click to get back where
 * they were: the project last looked at comes back if it is still in the list,
 * and failing that — a first visit, a project archived or deleted since — the
 * one worked on most recently. What somebody picked, or an address that names
 * a project, is never overruled: that is the caller's to check first.
 */

/** What the choice reads of a project in the list. */
export interface Startable {
  id: string
  /** The latest `edited` of its tickets, empty when none says. */
  edited?: string
  /** The latest `created` of its tickets, empty when none says. */
  created?: string
}

const instant = (project: Startable): number =>
  Math.max(Date.parse(project.edited ?? "") || 0, Date.parse(project.created ?? "") || 0)

/** The project to open on among those shown, "" when none is shown.
 *
 * Ties — and projects without a ticket — keep the list's own order, so the
 * first of them is the one the list puts first. */
export function startWith(shown: Startable[], remembered: string): string {
  if (remembered && shown.some((project) => project.id === remembered)) return remembered
  let best: Startable | undefined
  for (const project of shown) if (!best || instant(project) > instant(best)) best = project
  return best?.id ?? ""
}

const KEY = "ponos.lastProject"

/** The project looked at last, by its id; empty when none, or when storage is shut. */
export function remembered(): string {
  try {
    return window.localStorage.getItem(KEY) ?? ""
  } catch {
    return ""
  }
}

export function remember(id: string): void {
  try {
    if (id) window.localStorage.setItem(KEY, id)
  } catch {
    // Private mode: the list opens on the most recent one, as on a first visit.
  }
}
