/**
 * Whether a tool call may run — what the hook decides of the event Claude Code hands it.
 *
 * **A net, not a prison.** A shell can write a file in a hundred ways: the ordinary gestures
 * are recognised (a redirection, `sed -i`, `rm`, `cp`…), not those made up to get around it.
 */

import { readFileSync, statSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"

import { GIT_KEYS, isTable, listed, type Rules, type Table } from "@ponos/core/guard-rules"

import * as computer from "../computer.ts"
import { matches } from "../globs.ts"
import { hits } from "./pattern.ts"
import { segments } from "./shell-words.ts"

export { isTable }

/** Whether they forbid anything: a session under rules that do not needs no hook. */
export function isActive(rules: Rules): boolean {
  const named = rules.read_only.length + rules.forbidden.length + rules.commands.length > 0
  return named || GIT_KEYS.some((key) => rules[key]) || !rules.deliver || rules.computer
}

/** The rules a rules file holds: what it does not say is refused, as it is by default. */
export function rulesFrom(raw: Table): Rules {
  return {
    read_only: listed(raw["read_only"]),
    forbidden: listed(raw["forbidden"]),
    commands: listed(raw["commands"]),
    push_default: raw["push_default"] !== false,
    force_push: raw["force_push"] !== false,
    delete_branch: raw["delete_branch"] !== false,
    default_branch: typeof raw["default_branch"] === "string" ? raw["default_branch"].trim() : "",
    deliver: raw["deliver"] !== false,
    computer: raw["computer"] === true,
    background: listed(raw["background"]),
    foreground: listed(raw["foreground"]),
  }
}

// -- paths ---------------------------------------------------------------------

/** A path as the rules write it: from the root of the worktree, `..` settled. */
function fromRoot(path: string, cwd: string): string {
  const full = resolve(cwd, path)
  const inside = relative(cwd, full) || "."
  if (inside !== ".." && !inside.startsWith("../")) return inside
  // Python keeps two slashes at the start of a path, and only two: a rule on `/etc` does not see `//etc`.
  return /^\/\/(?!\/)/.test(path) ? `/${full}` : full
}

/** Whether a rule names that path, or a folder it is in. */
function isNamedBy(patterns: readonly string[], name: string): boolean {
  const globs = patterns.map((one) => (one.endsWith("/") ? `${one}**` : one))
  const parts = name.split("/")
  const within = parts.map((_, index) => parts.slice(0, index + 1).join("/")).filter(Boolean)
  return globs.some((glob) => within.some((one) => matches(glob, one)))
}

const forbiddenPath = (name: string): string => `\`${name}\` est un chemin interdit (garde-fou \`forbidden\`)`
const readOnlyPath = (name: string): string => `\`${name}\` est en lecture seule (garde-fou \`read_only\`)`

// -- git and gh ----------------------------------------------------------------

const basename = (word: string): string => word.split("/").at(-1) ?? ""

/** The words from the command on: past `NAME=value`, `env`, `sudo` and `command`. */
function invocation(words: readonly string[]): { program: string; rest: readonly string[] } {
  const start = words.findIndex(
    (word) => !basename(word).slice(0, 40).includes("=") && !["env", "sudo", "command"].includes(word),
  )
  return start < 0 ? { program: "", rest: [] } : { program: basename(words[start] ?? ""), rest: words.slice(start + 1) }
}

/** The options of `git` itself whose value is the next word. */
const VALUED = ["-C", "-c", "--git-dir", "--work-tree"]

/** A `git` subcommand and its arguments, past the options of `git` itself. */
function gitCommand(words: readonly string[]): { sub: string; args: readonly string[] } | null {
  const { program, rest } = invocation(words)
  if (program !== "git") return null
  let at = 0
  while (rest[at]?.startsWith("-")) at += VALUED.includes(rest[at] ?? "") ? 2 : 1
  const sub = rest[at]
  return sub === undefined ? null : { sub, args: rest.slice(at + 1) }
}

/** Whether a command is `gh pr create`, wherever `gh`'s own options are. */
function opensPullRequest(words: readonly string[]): boolean {
  const { program, rest } = invocation(words)
  if (program !== "gh") return false
  // `gh -R owner/name pr create`: an option's value is a word too.
  const said = rest.filter((word) => !word.startsWith("-"))
  return said.some((word, index) => word === "pr" && said[index + 1] === "create")
}

function kindOf(path: string): "file" | "folder" | "" {
  const found = statSync(path, { throwIfNoEntry: false })
  if (found?.isDirectory()) return "folder"
  return found?.isFile() ? "file" : ""
}

/** The branch checked out where `cwd` is, read from `HEAD` rather than asked of git; "" for none. */
function branchOf(cwd: string): string {
  try {
    for (let folder = resolve(cwd); ; folder = dirname(folder)) {
      let git = join(folder, ".git")
      // A worktree's `.git` is a file that says where its own is.
      if (kindOf(git) === "file") git = resolve(folder, readFileSync(git, "utf8").trim().replace(/^gitdir:\s*/, ""))
      if (kindOf(git) === "folder") {
        return /^ref: refs\/heads\/(.+)$/.exec(readFileSync(join(git, "HEAD"), "utf8").trim())?.[1] ?? ""
      }
      if (dirname(folder) === folder) return ""
    }
  } catch {
    return ""
  }
}

function isDefaultBranch(ref: string, rules: Rules): boolean {
  const name = ref.replace(/^refs\/heads\//, "").replace(/^origin\//, "")
  return name !== "" && ["main", "master", rules.default_branch].includes(name)
}

const FORCING = ["-f", "--force", "--force-if-includes"]

const isForcing = (option: string): boolean =>
  FORCING.includes(option) || option.startsWith("--force-with-lease") || /^-(?=.*f)\p{L}+$/u.test(option)

/** Why that `git push` must not run, or "". */
function pushRefusal(args: readonly string[], rules: Rules, cwd: string): string {
  const options = args.filter((word) => word.startsWith("-"))
  const [, ...refs] = args.filter((word) => !word.startsWith("-"))
  if (rules.force_push && (options.some(isForcing) || refs.some((ref) => ref.startsWith("+")))) {
    return "un push forcé est interdit (garde-fou `force_push`)"
  }
  const deleting = options.includes("-d") || options.includes("--delete") || refs.some((ref) => ref.startsWith(":"))
  if (rules.delete_branch && deleting) {
    return "supprimer une branche distante est interdit (garde-fou `delete_branch`)"
  }
  if (!rules.push_default) return ""
  if (options.includes("--all") || options.includes("--mirror")) {
    return "un push de toutes les branches atteindrait la branche par défaut"
  }
  // `git push` and `git push origin` push the branch checked out.
  if (refs.length === 0 && isDefaultBranch(branchOf(cwd), rules)) {
    return "la branche par défaut est celle de la session"
  }
  if (refs.some((ref) => isDefaultBranch(ref.replace(/^\++/, "").split(":").at(-1) ?? "", rules))) {
    return "un push sur la branche par défaut est interdit (garde-fou `push_default`)"
  }
  return ""
}

/** Why a session that delivers nothing is refused its push or its pull request. */
const UNDELIVERED =
  "ce ticket n'est pas un ticket de code : il ne pousse aucune branche et n'ouvre aucune " +
  "pull request, son compte rendu va dans le résultat du ticket (garde-fou `deliver`)"

const isDeleting = (word: string): boolean => word === "--delete" || /^-[a-zA-Z]*[dD]$/.test(word)

function gitRefusal(words: readonly string[], rules: Rules, cwd: string): string {
  if (!rules.deliver && opensPullRequest(words)) return UNDELIVERED
  const found = gitCommand(words)
  if (found?.sub === "push") return rules.deliver ? pushRefusal(found.args, rules, cwd) : UNDELIVERED
  if (found?.sub === "branch" && rules.delete_branch && found.args.some(isDeleting)) {
    return "supprimer une branche est interdit (garde-fou `delete_branch`)"
  }
  return ""
}

// -- the shell -----------------------------------------------------------------

/** What writes to a path it names, or may. */
const WRITERS = new RegExp(
  String.raw`(?:^|[\s;&|(])(?:rm|mv|cp|tee|touch|truncate|chmod|chown|ln|install|dd|rsync|patch|` +
    String.raw`sed\s+(?:-[a-zA-Z]*i|--in-place)|perl\s+-[a-zA-Z]*i|git\s+(?:checkout|restore|rm|mv|clean))\b`,
)
const REDIRECTION = />>?\s*\S/

function shellRefusal(command: string, rules: Rules, cwd: string): string {
  const pattern = rules.commands.find((one) => hits(one, command))
  if (pattern !== undefined) return `la commande correspond au motif interdit \`${pattern}\``
  const commands = segments(command)
  for (const words of commands) {
    const reason = gitRefusal(words, rules, cwd)
    if (reason) return reason
  }
  // Every word that is no option may be a path.
  const names = commands
    .flat()
    .map((word) => word.replace(/^>+/, ""))
    .filter((word) => word !== "" && !word.startsWith("-"))
    .map((word) => fromRoot(word, cwd))
  const forbidden = names.find((name) => isNamedBy(rules.forbidden, name))
  if (forbidden !== undefined) return forbiddenPath(forbidden)
  if (!WRITERS.test(command) && !REDIRECTION.test(command)) return ""
  const kept = names.find((name) => isNamedBy(rules.read_only, name))
  return kept === undefined ? "" : readOnlyPath(kept)
}

// -- the decision --------------------------------------------------------------

/** What Claude Code gives a `PreToolUse` hook. */
export interface ToolCall {
  tool: string
  input: Table
  cwd: string
}

export function toolCall(event: Table): ToolCall {
  const { tool_name: tool, tool_input: input, cwd } = event
  return {
    tool: typeof tool === "string" ? tool : "",
    input: isTable(input) ? input : {},
    cwd: typeof cwd === "string" && isAbsolute(cwd) ? cwd : process.cwd(),
  }
}

/** The tools that write to the path they are given; the others only read it. */
const WRITING = ["Write", "Edit", "MultiEdit", "NotebookEdit"]
const PATHS = ["file_path", "notebook_path", "path"]

/** Why this tool call must not run, or "" when it may. */
export function decide({ tool, input, cwd }: ToolCall, rules: Rules): string {
  if (!isActive(rules)) return ""
  if (tool.startsWith(computer.PREFIX)) return computer.decide(tool, input, rules)
  if (tool === "Bash") return typeof input["command"] === "string" ? shellRefusal(input["command"], rules, cwd) : ""
  for (const key of PATHS) {
    const path = input[key]
    if (typeof path !== "string" || !path) continue
    const name = fromRoot(path, cwd)
    if (isNamedBy(rules.forbidden, name)) return forbiddenPath(name)
    if (WRITING.includes(tool) && isNamedBy(rules.read_only, name)) return readOnlyPath(name)
  }
  return ""
}
