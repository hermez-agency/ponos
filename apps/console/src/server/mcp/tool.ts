/**
 * What a tool of the MCP server is: what Claude reads to choose it, the arguments it takes,
 * and what it does — the shape of `TOOLS` in `web/mcp.py`.
 *
 * The arguments are written once, as the JSON schema the client is shown; what a tool is
 * handed is checked against it, and typed from it. A refusal is a sentence the model can act
 * on, in the language of the descriptions.
 */

import type { Grant, Scope } from "@ponos/db"

import type { PonosConsole } from "../console.ts"

/** A call the tool refuses, said to the model in a sentence it can act on. */
export class ToolError extends Error {}

interface TextField {
  type: "string"
  enum?: readonly string[]
  description?: string
}
interface WholeField {
  type: "integer"
  minimum?: number
  maximum?: number
  description?: string
}
interface FlagField {
  type: "boolean"
  description?: string
}
interface TextsField {
  type: "array"
  items: TextField
  minItems?: number
  description?: string
}
type Field = TextField | WholeField | FlagField | TextsField
export type Fields = Readonly<Record<string, Field>>

type Value<One extends Field> = One extends { enum: readonly (infer Word)[] }
  ? Word
  : One extends TextField
    ? string
    : One extends WholeField
      ? number
      : One extends FlagField
        ? boolean
        : string[]

/** The arguments a tool is handed: those it requires, and the others when they were sent. */
export type Given<Declared extends Fields, Required extends string = never> = {
  [Name in keyof Declared as Name extends Required ? Name : never]: Value<Declared[Name]>
} & {
  [Name in keyof Declared as Name extends Required ? never : Name]?: Value<Declared[Name]>
}

/** Who calls, and on what. */
export interface Asked {
  console: PonosConsole
  grant: Grant
  /** The console's own, as the client reached it. */
  address: string
}

interface Declaration<Declared extends Fields, Required extends string> {
  name: string
  title: string
  scope: Scope
  description: string
  properties: Declared
  required?: readonly Required[]
  run: (asked: Asked, given: Given<Declared, Required>) => object | Promise<object>
}

export interface Tool {
  name: string
  title: string
  scope: Scope
  description: string
  inputSchema: { type: "object"; properties: Fields; additionalProperties: false; required?: readonly string[] }
  /** Told what the client sent, unchecked. */
  run: (asked: Asked, sent: Readonly<Record<string, unknown>>) => object | Promise<object>
}

/** Why this value is not what the schema says, "" when it is. */
function refusal(name: string, field: Field, value: unknown): string {
  switch (field.type) {
    case "string": {
      if (typeof value !== "string") return `« ${name} » est un texte.`
      const { enum: words } = field
      return words && !words.includes(value) ? `« ${name} » vaut l'une de ces valeurs : ${words.join(", ")}.` : ""
    }
    case "boolean":
      return typeof value === "boolean" ? "" : `« ${name} » vaut true ou false.`
    case "integer": {
      if (typeof value !== "number" || !Number.isInteger(value)) return `« ${name} » est un nombre entier.`
      const { minimum = -Infinity, maximum = Infinity } = field
      return value < minimum || value > maximum ? `« ${name} » est compris entre ${minimum} et ${maximum}.` : ""
    }
    case "array": {
      const texts = Array.isArray(value) && value.every((one) => typeof one === "string")
      return texts ? "" : `« ${name} » est une liste de textes.`
    }
  }
}

/** The arguments sent, checked against the schema; one that is null was not sent. */
function checked(declared: Fields, required: readonly string[], sent: Readonly<Record<string, unknown>>) {
  const unknown = Object.keys(sent).filter((name) => !Object.hasOwn(declared, name))
  if (unknown.length > 0) throw new ToolError(`Arguments inconnus : ${unknown.toSorted().join(", ")}.`)
  const missing = required.find((name) => (sent[name] ?? "") === "")
  if (missing) throw new ToolError(`L'argument « ${missing} » est obligatoire.`)
  const kept = Object.entries(sent).filter(([, value]) => value !== null)
  for (const [name, value] of kept) {
    const field = declared[name]
    const why = field && refusal(name, field, value)
    if (why) throw new ToolError(why)
  }
  return Object.fromEntries(kept)
}

export function tool<const Declared extends Fields, const Required extends keyof Declared & string = never>(
  declaration: Declaration<Declared, Required>,
): Tool {
  const { properties, required = [], run, ...said } = declaration
  return {
    ...said,
    inputSchema: { type: "object", properties, additionalProperties: false, ...(required.length > 0 && { required }) },
    run: (asked, sent) => run(asked, checked(properties, required, sent) as Given<Declared, Required>),
  }
}
