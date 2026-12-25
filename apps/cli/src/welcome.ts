/** What a bare `ponos` shows. */

import { DEFAULT_LANGUAGE, understood } from "@ponos/core"
import { interfaceLanguage } from "@ponos/core/agent"
import { version } from "@ponos/daemon/version.js"

import { PONOS, TAGLINE } from "./commands.ts"
import type { Here } from "./here.ts"
import { BOLD, dim, GREEN, RESET, say, title } from "./terminal.ts"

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
