/**
 * What a session may not do, as `config.toml` and a repository's `.ponos.toml` say it: the
 * tables of `guards.py`, which the daemon applies and the console shows.
 *
 * On its own at `@ponos/core/guard-rules`, and importing nothing: the hook that reads the
 * rules is started before each tool of a session.
 */

/** The git actions that are refused unless `allow_git` names them. */
export const GIT_KEYS = ["push_default", "force_push", "delete_branch"] as const
export type GitKey = (typeof GIT_KEYS)[number]

/** What a session may not do, spelled as the rules file spells it. */
export interface Rules extends Readonly<Record<GitKey, boolean>> {
  readonly read_only: readonly string[]
  readonly forbidden: readonly string[]
  /** Patterns no shell command may match. */
  readonly commands: readonly string[]
  /** The branch a push may not reach, besides `main` and `master`. */
  readonly default_branch: string
  /** False for a session that is no code ticket's: no push, no pull request at all. */
  readonly deliver: boolean
  /** Whether the session was given `cua-driver`, and the applications it may drive with it. */
  readonly computer: boolean
  readonly background: readonly string[]
  readonly foreground: readonly string[]
}

export const RULES: Rules = {
  read_only: [],
  forbidden: [],
  commands: [],
  push_default: true,
  force_push: true,
  delete_branch: true,
  default_branch: "",
  deliver: true,
  computer: false,
  background: [],
  foreground: [],
}

/** One `[guards]` as it was written; `allow_git` null in one that does not say. */
export interface GuardsTable {
  read_only: readonly string[]
  forbidden: readonly string[]
  commands: readonly string[]
  allow_git: readonly string[] | null
}

export type Table = Readonly<Record<string, unknown>>

export function isTable(value: unknown): value is Table {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** A list of texts that say something; anything else is no rule at all. */
export function listed(value: unknown): string[] {
  const items = typeof value === "string" ? [value] : value
  return Array.isArray(items) ? items.map((one) => String(one).trim()).filter(Boolean) : []
}

/** The `[guards]` of a `.ponos.toml`: a key of the wrong type is a key not said. */
export function guardsTable({ guards }: Table): GuardsTable {
  const raw = isTable(guards) ? guards : {}
  const allowed = raw["allow_git"]
  const says = Array.isArray(allowed) || typeof allowed === "string"
  return {
    read_only: listed(raw["read_only"]),
    forbidden: listed(raw["forbidden"]),
    commands: listed(raw["commands"]),
    allow_git: says ? listed(allowed).filter((one) => GIT_KEYS.some((key) => key === one)) : null,
  }
}

/** The rules of a project: both lists, and its own word on which git actions pass. */
export function combined(everywhere: GuardsTable, own: GuardsTable, defaultBranch = ""): Rules {
  const allowed = own.allow_git ?? everywhere.allow_git ?? []
  const both = (key: "read_only" | "forbidden" | "commands") => [...new Set([...everywhere[key], ...own[key]])]
  return {
    ...RULES,
    read_only: both("read_only"),
    forbidden: both("forbidden"),
    commands: both("commands"),
    push_default: !allowed.includes("push_default"),
    force_push: !allowed.includes("force_push"),
    delete_branch: !allowed.includes("delete_branch"),
    default_branch: defaultBranch,
  }
}
