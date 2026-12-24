/**
 * The files the pages carried, kept beside `ponos.db` under `page-files/` — `page_files.py`.
 *
 * A page names a file by its block, and the file is the one whose name is that block's id.
 * Only what a browser cannot run is shown: the rest is sent as a download, because these
 * files are served from the console's own origin.
 */

import { readdirSync } from "node:fs"
import { extname, join } from "node:path"

import { bare } from "@ponos/core"

const TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
}

/** The file kept for that block, or null. */
export function findPageFile(state: string, block: string): string | null {
  const name = bare(block).toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(name)) return null
  const folder = join(state, "page-files")
  let files: string[]
  try {
    files = readdirSync(folder)
  } catch {
    return null
  }
  // `.gone` marks a file that could not be fetched.
  const kept = files.find((file) => file.startsWith(name) && /^.{32}\.[a-z0-9]{1,5}$/.test(file) && !file.endsWith(".gone"))
  return kept === undefined ? null : join(folder, kept)
}

/** The type a kept file is served as, and whether it is shown rather than downloaded. */
export function servedAs(path: string): { type: string; inline: boolean } {
  const suffix = extname(path).slice(1)
  const type = Object.hasOwn(TYPES, suffix) ? TYPES[suffix] : undefined
  return type ? { type, inline: true } : { type: "application/octet-stream", inline: false }
}
