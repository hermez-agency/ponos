/**
 * What a page is told before it draws anything, written on its `<html>` as `web/app.py`
 * writes it: a question asked over the API would be a first paint in the wrong language, or
 * a button drawn and then taken back.
 */

export interface Marks {
  /** What this browser may do — read by `lib/role.ts`. The API refuses all the same. */
  role?: string
  /** The language the configuration opens the console in, a default only — read by `lib/i18n.ts`. */
  language?: string | null
  /** The first connection, or its steps, in the console's place — read by `page.tsx`. */
  setup?: "claim" | "steps"
  /** An address the console does not have. */
  missing?: boolean
}

export function marked(page: string, { role, language, setup, missing }: Marks): string {
  const marks = [
    missing && "data-missing",
    setup && `data-setup="${setup}"`,
    role && `data-role="${role}"`,
    language && `data-language="${language}"`,
  ]
  return page.replace(/<html\b/, ["<html", ...marks.filter(Boolean)].join(" "))
}
