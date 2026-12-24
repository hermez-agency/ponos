/** The process Claude Code starts before each tool: `main.ts [pre-tool-use] --rules FILE`. */

import { text } from "node:stream/consumers"

import { answer } from "./hook.ts"

const args = process.argv.slice(2)
const [flag, rules, ...more] = args[0] === "pre-tool-use" ? args.slice(1) : args
if (flag !== "--rules" || !rules || more.length > 0) {
  console.error("usage: ponos hook pre-tool-use --rules FILE")
  process.exitCode = 2
} else {
  const said = answer(await text(process.stdin), rules)
  if (said) console.log(said)
}
