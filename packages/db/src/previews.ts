/**
 * The captures kept for a ticket, in the state directory — the files of `preview.py`: the
 * daemon takes them, the console shows them.
 */

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { bare, lines, type Shot } from "@ponos/core"

import { privateDir, writePrivate } from "./disk.ts"

export const SIDES = ["before", "after"] as const
export type Side = (typeof SIDES)[number]

/** The address of each page, in the order they were taken. */
const PAGES = "pages.txt"

export function previewsDir(state: string, ticket: string): string {
  return join(state, "previews", bare(ticket).slice(0, 32))
}

export function writePreviewPages(folder: string, pages: readonly string[]): void {
  privateDir(folder)
  writePrivate(join(folder, PAGES), pages.join("\n"))
}

/** Before then after, each with the address of its page. */
export function previewShots(state: string, ticket: string): Shot[] {
  const folder = previewsDir(state, ticket)
  const kept = read(() => readdirSync(folder).toSorted(), [])
  const pages = read(() => lines(readFileSync(join(folder, PAGES), "utf8")), [])
  return SIDES.flatMap((side) => {
    const shots = kept.filter((file) => file.startsWith(`${side}-`) && file.endsWith(".png"))
    return shots.map((file) => ({ side, page: pages[Number(file.slice(side.length + 1, -4))] ?? "", file }))
  })
}

function read<T>(look: () => T, otherwise: T): T {
  try {
    return look()
  } catch {
    return otherwise
  }
}
