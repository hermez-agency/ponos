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
interface NumberField {
  type: "number"
  description?: string
}
interface ObjectField {
  type: "object"
  properties: Fields
  required: readonly string[]
  additionalProperties: false
  description?: string
}
interface ListField {
  type: "array"
  items: TextField | ObjectField
  minItems?: number
  description?: string
}
type Field = TextField | WholeField | NumberField | FlagField | ObjectField | ListField
export type Fields = Readonly<Record<string, Field>>

type Value<One extends Field> = One extends { enum: readonly (infer Word)[] }
  ? Word
  : One extends TextField
    ? string
    : One extends WholeField | NumberField
      ? number
      : One extends FlagField
        ? boolean
        : One extends { properties: infer Declared extends Fields; required: readonly (infer Required extends string)[] }
          ? Given<Declared, Required>
          : One extends { items: infer Item extends Field }
            ? Value<Item>[]
            : never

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
  /** It takes a person's yes, which a ticket's session has nobody to ask for: refused to its key. */
  asksYes?: true
  description: string
  properties: Declared
  required?: readonly Required[]
  run: (asked: Asked, given: Given<Declared, Required>) => object | Promise<object>
}

export interface Tool {
  name: string
  title: string
  scope: Scope
  asksYes?: true
  description: string
  inputSchema: { type: "object"; properties: Fields; additionalProperties: false; required?: readonly string[] }
  /** Told what the client sent, unchecked. */
  run: (asked: Asked, sent: Readonly<Record<string, unknown>>) => object | Promise<object>
}

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Why this value is not what the schema says, "" when it is. What an object holds is `read`'s to say. */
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
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? "" : `« ${name} » est un nombre.`
    case "object":
      return isObject(value) ? "" : `« ${name} » est un objet.`
    case "array": {
      if (field.items.type === "object") return Array.isArray(value) ? "" : `« ${name} » est une liste d'objets.`
      const texts = Array.isArray(value) && value.every((one) => typeof one === "string")
      return texts ? "" : `« ${name} » est une liste de textes.`
    }
  }
}

/** A value once checked; what is wrong inside an object is said with the way to it, « nodes[2].type ». */
function read(name: string, field: Field, value: unknown): unknown {
  const why = refusal(name, field, value)
  if (why) throw new ToolError(why)
  if (field.type === "object" && isObject(value)) return checked(field.properties, field.required, value, `${name}.`)
  if (field.type === "array" && field.items.type === "object" && Array.isArray(value)) {
    const { items } = field
    return value.map((one, at) => read(`${name}[${at}]`, items, one))
  }
  return value
}

/** The arguments sent, checked against the schema; one that is null was not sent. */
function checked(declared: Fields, required: readonly string[], sent: Readonly<Record<string, unknown>>, within = "") {
  const unknown = Object.keys(sent).filter((name) => !Object.hasOwn(declared, name))
  if (unknown.length > 0) {
    throw new ToolError(`Arguments inconnus : ${unknown.toSorted().map((name) => within + name).join(", ")}.`)
  }
  const missing = required.find((name) => (sent[name] ?? "") === "")
  if (missing) throw new ToolError(`L'argument « ${within}${missing} » est obligatoire.`)
  return Object.fromEntries(
    Object.entries(sent).flatMap(([name, value]) => {
      const field = declared[name]
      return field && value !== null ? [[name, read(within + name, field, value)]] : []
    }),
  )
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
