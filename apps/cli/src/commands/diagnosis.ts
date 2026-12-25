/** `ponos config`: the file, brought to today's format and opened — `commands/diagnosis.py`. */

import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"

import { ConfigError } from "@ponos/core/agent"
import { convertConfig } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { complain, mistaken, RESET, say, YELLOW } from "../terminal.ts"

/** A file just converted is not opened: an editor would cover what is said of it. The next time opens it. */
export function config(here: Here, given: Values): number {
  const file = here.file()
  const { path } = file
  if (!existsSync(path)) {
    complain(`${path} does not exist — run install.sh again`)
    return 1
  }
  try {
    const { backup, moved, notes, removed } = convertConfig(file, here.board())
    for (const line of moved) say(`  moved    ${line}`)
    for (const line of removed) say(`  removed  ${line}`)
    for (const line of notes) say(`  ${YELLOW}note${RESET}     ${line}`)
    const changed = moved.length > 0 || removed.length > 0 || backup !== null
    if (changed) say(`${path} is in today's format — the previous one is kept as ${backup ?? path}`)
    file.load()
    if (changed) return 0
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return mistaken(error)
  }
  if (given.flag("convert")) {
    say(`${path} is already in today's format: nothing to convert`)
    return 0
  }
  const editor = process.env["EDITOR"] || process.env["VISUAL"] || "nano"
  return spawnSync(editor, [path], { stdio: "inherit" }).status ?? 1
}
