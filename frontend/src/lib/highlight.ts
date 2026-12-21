/* A light colouring of the code a conversation shows.
 *
 * What a session writes in a fence is mostly a few lines — a command, a patch,
 * a snippet of TypeScript or Python — read once and copied. A full highlighter
 * (a grammar per language, a theme engine) would weigh more than the console's
 * whole conversation does, for what a reader takes in at a glance: where the
 * strings and the comments are, which words are the language's own. So this
 * reads those few things, for the languages a session actually writes, and
 * leaves any other fence as the plain text it was.
 *
 * Nothing on the first load: `markdown.tsx` imports it the first time a fenced
 * block names a language, and Vite makes it a chunk of its own. Nothing
 * imported either, so that `node --test` reads it as it stands.
 */

export type Kind = "keyword" | "literal" | "string" | "number" | "comment" | "inserted" | "deleted" | "plain"

export interface Token {
  kind: Kind
  text: string
}

interface Grammar {
  keywords: ReadonlySet<string>
  literals: ReadonlySet<string>
  /** What opens a comment that runs to the end of the line. */
  line: readonly string[]
  /** A comment's opening and closing, when the language has one that spans lines. */
  block?: readonly [string, string]
  /** The quotes a string opens with; the longest are tried first. */
  quotes: readonly string[]
  /** Keywords matched whatever their case, as SQL writes them. */
  caseless?: boolean
  /** A `#` opens a comment only at the start of a word, as a shell reads it. */
  hashAfterSpace?: boolean
}

const words = (text: string): ReadonlySet<string> => new Set(text.split(/\s+/).filter(Boolean))

const NONE = words("")
const C_LITERALS = words("true false null nullptr NULL nil None undefined NaN Infinity this self super")

const JS = words(
  "as async await break case catch class const continue debugger default delete do else enum export extends finally for from function get if implements import in instanceof interface keyof let new of package private protected public readonly return satisfies set static switch throw try type typeof var void while with yield declare namespace abstract"
)
const PYTHON = words(
  "and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield"
)
const SHELL = words(
  "if then else elif fi for while until do done case esac in function return local export readonly unset shift break continue exit source alias set trap"
)
const SQL = words(
  "select from where and or not insert into values update set delete create table index view drop alter add column primary key foreign references join left right inner outer on as group by order having limit offset distinct union all case when then else end is null like in between exists default unique begin commit rollback with returning"
)
const GO = words(
  "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var"
)
const RUST = words(
  "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return static struct trait type unsafe use where while"
)
const JAVA = words(
  "abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static super switch synchronized throw throws transient try void volatile while var val fun object when override data sealed internal open lateinit"
)
const C = words(
  "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while class namespace template typename public private protected virtual override new delete using try catch throw bool"
)

const C_LIKE = { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'"] } as const

const GRAMMARS: Record<string, Grammar> = {
  js: { keywords: JS, literals: C_LITERALS, ...C_LIKE, quotes: ['"', "'", "`"] },
  json: { keywords: NONE, literals: words("true false null"), line: [], quotes: ['"'] },
  python: { keywords: PYTHON, literals: words("True False None self"), line: ["#"], quotes: ['"""', "'''", '"', "'"] },
  shell: { keywords: SHELL, literals: NONE, line: ["#"], quotes: ['"', "'"], hashAfterSpace: true },
  sql: { keywords: SQL, literals: words("true false null"), line: ["--"], block: ["/*", "*/"], quotes: ["'", '"'], caseless: true },
  css: { keywords: words("important media import supports keyframes"), literals: NONE, line: [], block: ["/*", "*/"], quotes: ['"', "'"] },
  config: { keywords: NONE, literals: words("true false null yes no on off"), line: ["#"], quotes: ['"""', "'''", '"', "'"] },
  go: { keywords: GO, literals: words("true false nil iota"), ...C_LIKE, quotes: ['"', "'", "`"] },
  rust: { keywords: RUST, literals: words("true false self Self None Some Ok Err"), ...C_LIKE },
  java: { keywords: JAVA, literals: C_LITERALS, ...C_LIKE },
  c: { keywords: C, literals: C_LITERALS, ...C_LIKE },
}

/** The names a fence is written with, to the grammar that reads it. */
const ALIASES: Record<string, string> = {
  js: "js", javascript: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", typescript: "js", tsx: "js", mts: "js",
  json: "json", jsonc: "json", json5: "json",
  py: "python", python: "python", python3: "python",
  sh: "shell", bash: "shell", zsh: "shell", shell: "shell", console: "shell", shellsession: "shell", dockerfile: "shell",
  sql: "sql", sqlite: "sql", postgres: "sql", postgresql: "sql", mysql: "sql",
  css: "css", scss: "css", less: "css",
  yaml: "config", yml: "config", toml: "config", ini: "config", env: "config", conf: "config",
  go: "go", golang: "go",
  rs: "rust", rust: "rust",
  java: "java", kotlin: "java", kt: "java", scala: "java", cs: "java", csharp: "java", swift: "java",
  c: "c", h: "c", cpp: "c", "c++": "c", cc: "c", hpp: "c",
}

/** Past this, a block is drawn as it is: coloured, it would cost a frame for what nobody reads line by line. */
const LONGEST = 40_000

/** Whether a fence's language is one this file colours. */
export function knows(language: string): boolean {
  const name = language.trim().toLowerCase()
  return name === "diff" || name === "patch" || name in ALIASES
}

/** The code cut into what it is made of, or null when its language is not one read here. */
export function highlight(code: string, language: string): Token[] | null {
  const name = language.trim().toLowerCase()
  if (code.length > LONGEST) return null
  if (name === "diff" || name === "patch") return diff(code)
  const grammar = GRAMMARS[ALIASES[name] ?? ""]
  return grammar ? read(code, grammar) : null
}

/** A patch is read line by line: what it adds, what it takes away, and where. */
function diff(code: string): Token[] {
  const out: Token[] = []
  const lines = code.split("\n")
  lines.forEach((line, index) => {
    const end = index < lines.length - 1 ? "\n" : ""
    const kind: Kind =
      line.startsWith("+++") || line.startsWith("---") || line.startsWith("@@")
        ? "comment"
        : line.startsWith("+")
          ? "inserted"
          : line.startsWith("-")
            ? "deleted"
            : "plain"
    push(out, kind, line + end)
  })
  return out
}

/** Adjacent text of one kind is one token: fewer spans to draw. */
function push(out: Token[], kind: Kind, text: string) {
  if (!text) return
  const last = out[out.length - 1]
  if (last && last.kind === kind) last.text += text
  else out.push({ kind, text })
}

const WORD = /[A-Za-z_$][\w$]*/y
const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/y

function read(code: string, grammar: Grammar): Token[] {
  const out: Token[] = []
  let at = 0
  while (at < code.length) {
    const char = code[at]
    // A comment that spans lines.
    if (grammar.block && code.startsWith(grammar.block[0], at)) {
      const close = code.indexOf(grammar.block[1], at + grammar.block[0].length)
      const end = close < 0 ? code.length : close + grammar.block[1].length
      push(out, "comment", code.slice(at, end))
      at = end
      continue
    }
    // A comment to the end of the line.
    const opener = grammar.line.find((mark) => code.startsWith(mark, at))
    if (opener && (!grammar.hashAfterSpace || at === 0 || /\s/.test(code[at - 1]))) {
      const close = code.indexOf("\n", at)
      const end = close < 0 ? code.length : close
      push(out, "comment", code.slice(at, end))
      at = end
      continue
    }
    // A string, its escapes stepped over; a one-quote string stops at the line's end.
    const quote = grammar.quotes.find((mark) => code.startsWith(mark, at))
    if (quote) {
      const spans = quote.length > 1 || quote === "`"
      let end = at + quote.length
      while (end < code.length && !code.startsWith(quote, end)) {
        if (code[end] === "\\") end += 1
        else if (code[end] === "\n" && !spans) break
        end += 1
      }
      end = Math.min(code.length, code.startsWith(quote, end) ? end + quote.length : end)
      push(out, "string", code.slice(at, end))
      at = end
      continue
    }
    // A number, unless it ends a word (`x1`, `utf8`).
    if (/\d/.test(char) && (at === 0 || !/[\w$]/.test(code[at - 1]))) {
      NUMBER.lastIndex = at
      const found = NUMBER.exec(code)
      if (found) {
        push(out, "number", found[0])
        at += found[0].length
        continue
      }
    }
    WORD.lastIndex = at
    const word = WORD.exec(code)
    if (word) {
      const text = word[0]
      const key = grammar.caseless ? text.toLowerCase() : text
      // `obj.type` is a property, not the keyword.
      const member = at > 0 && code[at - 1] === "."
      push(
        out,
        member ? "plain" : grammar.keywords.has(key) ? "keyword" : grammar.literals.has(text) ? "literal" : "plain",
        text
      )
      at += text.length
      continue
    }
    push(out, "plain", char)
    at += 1
  }
  return out
}
