/** What a bare `ponos` shows, and which version this is. */

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

import { DEFAULT_LANGUAGE, understood } from "@ponos/core"
import { interfaceLanguage } from "@ponos/core/agent"

import manifest from "../package.json" with { type: "json" }
import { PONOS, TAGLINE } from "./commands.ts"
import type { Here } from "./here.ts"
import { BOLD, dim, GREEN, RESET, say, title } from "./terminal.ts"

/** The number and the commit, `0.1.0+1a2b3c4`: between two releases the number alone says little. */
export function version(): string {
  const root = join(import.meta.dirname, "../../..")
  const git = (...words: string[]) =>
    execFileSync("git", words, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 }).trim()
  if (!existsSync(join(root, ".git"))) return manifest.version
  try {
    const tagged = git("tag", "--points-at", "HEAD").split("\n").includes(`v${manifest.version}`)
    return tagged ? manifest.version : `${manifest.version}+${git("log", "-1", "--format=%h")}`
  } catch {
    // No git, or a copy it will not read: the number alone.
    return manifest.version
  }
}

/** The product and its version, framed: measured without the colours, which take no room. */
function banner(): string {
  const number = version()
  const drawn = [
    [`Ponos ${number}`, `${BOLD}Ponos${RESET} ${GREEN}${number}${RESET}`],
    [TAGLINE, dim(TAGLINE)],
  ] as const
  const width = Math.max(...drawn.map(([plain]) => plain.length))
  const edge = "─".repeat(width)
  const side = dim("│")
  return [
    `  ${dim(`╭─${edge}─╮`)}`,
    ...drawn.map(([plain, coloured]) => `  ${side} ${coloured}${" ".repeat(width - plain.length)} ${side}`),
    `  ${dim(`╰─${edge}─╯`)}`,
  ].join("\n")
}

/**
 * Not the usage block: whoever types the name alone is looking at the thing for the first
 * time, or checking what they installed.
 */
export function welcome(here: Here): void {
  const commands = PONOS.verbs?.commands ?? []
  const width = Math.max(...commands.map(({ name }) => name.length))
  say(`\n${banner()}\n`)
  title("  Commands")
  for (const { help, name } of commands) say(`    ${name.padEnd(width)}  ${dim(help)}`)
  say(`\n  ${dim("ponos <command> --help says what a command takes.")}`)
  say(`  ${dim("Start with:")} ponos doctor`)
  const spoken = language(here)
  if (spoken !== DEFAULT_LANGUAGE) {
    say(`  ${dim(`The CLI speaks English; the console follows runner.language (${spoken}).`)}`)
  }
  say()
}

function language(here: Here) {
  try {
    return understood(interfaceLanguage(here.read().runner))
  } catch {
    // A file that cannot be read is no reason to refuse a welcome.
    return DEFAULT_LANGUAGE
  }
}
