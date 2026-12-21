/* The colouring of a fenced block: what it reads, and what it leaves alone.
 *
 *     npm test          (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { highlight, knows, type Kind } from "./highlight.ts"

const of = (code: string, language: string, kind: Kind) =>
  (highlight(code, language) ?? []).filter((token) => token.kind === kind).map((token) => token.text)

test("the tokens put back together are the code, to the character", () => {
  const code = 'const a = "x\\"y" // note\n/* b */ let n = 0x1F + 2.5e3\n`t ${a}`'
  assert.equal((highlight(code, "ts") ?? []).map((token) => token.text).join(""), code)
})

test("TypeScript: keywords, strings, comments, numbers and literals", () => {
  const code = 'export const n = 42 // the answer\nif (ok === true) return "yes"'
  assert.deepEqual(of(code, "ts", "keyword"), ["export", "const", "if", "return"])
  assert.deepEqual(of(code, "ts", "string"), ['"yes"'])
  assert.deepEqual(of(code, "ts", "comment"), ["// the answer"])
  assert.deepEqual(of(code, "ts", "number"), ["42"])
  assert.deepEqual(of(code, "ts", "literal"), ["true"])
})

test("a property named like a keyword, a digit inside a word, stay plain", () => {
  assert.deepEqual(of("node.type = utf8", "js", "keyword"), [])
  assert.deepEqual(of("node.type = utf8", "js", "number"), [])
})

test("Python: its comments, its triple-quoted strings across lines, its literals", () => {
  const code = 'def f():\n    """Two\n    lines"""\n    return None  # nothing'
  assert.deepEqual(of(code, "python", "keyword"), ["def", "return"])
  assert.deepEqual(of(code, "py", "string"), ['"""Two\n    lines"""'])
  assert.deepEqual(of(code, "python", "comment"), ["# nothing"])
  assert.deepEqual(of(code, "python", "literal"), ["None"])
})

test("a shell comment starts a word: `#` inside one is not a comment", () => {
  assert.deepEqual(of("echo a#b # done", "bash", "comment"), ["# done"])
})

test("SQL keywords whatever their case", () => {
  assert.deepEqual(of("SELECT id from t -- all", "sql", "keyword"), ["SELECT", "from"])
  assert.deepEqual(of("SELECT id from t -- all", "sql", "comment"), ["-- all"])
})

test("a one-quote string stops at the end of its line", () => {
  assert.deepEqual(of('"open\nnext', "js", "string"), ['"open'])
})

test("a patch: what it adds, what it takes away, where", () => {
  const code = "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new\n same"
  assert.deepEqual(of(code, "diff", "inserted"), ["+new\n"])
  assert.deepEqual(of(code, "diff", "deleted"), ["-old\n"])
  assert.deepEqual(of(code, "diff", "comment"), ["--- a/x\n+++ b/x\n@@ -1 +1 @@\n"])
})

test("a language not read here, or no language, is left as it is", () => {
  assert.equal(highlight("<p>hi</p>", "html"), null)
  assert.equal(highlight("plain", ""), null)
  assert.equal(knows("TSX"), true)
  assert.equal(knows("brainfuck"), false)
})

test("a block too long to be worth it is left as it is", () => {
  assert.equal(highlight("x".repeat(50_000), "js"), null)
})
