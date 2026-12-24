/**
 * A template, filled the way Python's `str.format` fills one.
 *
 * Its names are the ones a prompt file of your own is written with, and that file was written
 * for the Python: `{title}` is the ticket's title, `{{` a brace. A name nobody has is said,
 * rather than left in what a session reads.
 */

import { existsSync, readFileSync } from "node:fs"

import { expanded, installation } from "@ponos/core/agent"

export class TemplateError extends Error {}

export type Blanks = Readonly<Record<string, string | number>>

export function fill(text: string, blanks: Blanks): string {
  return text.replaceAll(/\{\{|\}\}|\{([^{}]*)\}|[{}]/g, (found: string, name: string | undefined) => {
    if (found === "{{" || found === "}}") return found.charAt(0)
    if (name === undefined) throw new TemplateError(`a single “${found}” in the prompt: write “${found}${found}”`)
    if (!Object.hasOwn(blanks, name)) throw new TemplateError(`nothing for {${name}} in the prompt`)
    return String(blanks[name])
  })
}

/** The prompt file the configuration names, or the runner's own template. */
export function template(file: string, fallback: string): string {
  if (!file) return fallback
  const path = expanded(file, installation().home)
  if (!existsSync(path)) throw new TemplateError(`prompt file not found: ${path}`)
  return readFileSync(path, "utf8")
}

/**
 * The language a session is asked to write in, as a paragraph of its own. Nothing when the
 * file says nothing: each template then keeps the rule it already carries.
 */
export function language(instruction = ""): string {
  const said = instruction.trim()
  return said ? `\n${said}\n` : ""
}
