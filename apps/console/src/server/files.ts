/** The files the API serves, each under a policy that runs nothing of it, from the console's own origin. */

import { readFileSync } from "node:fs"
import { basename, extname, join } from "node:path"

import { findPageFile, type LibraryFile, previewsDir, servedAs } from "@ponos/db"

import { NotThere } from "./answers.ts"
import { servedType } from "./chat/attachments.ts"
import type { PonosConsole } from "./console.ts"

/** Drawn by an `<img>` and never run: an SVG opened on its own would be a page with a script. */
export const PICTURE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

/** It shows itself, and runs nothing. */
const SANDBOXED = "sandbox; default-src 'none'; img-src 'self'; media-src 'self'"

function contents(path: string, missing: string): Buffer<ArrayBuffer> {
  try {
    return readFileSync(path)
  } catch {
    throw new NotThere(missing)
  }
}

/** A file a page of the board names is served from here, or is not there at all. */
export function pageFile({ state }: PonosConsole, id: string): Response {
  const missing = `no such file: ${id}`
  const kept = findPageFile(state, id)
  if (!kept) throw new NotThere(missing)
  const { type, inline } = servedAs(kept)
  return new Response(contents(kept, missing), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${basename(kept)}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  })
}

function libraryPolicy({ type }: LibraryFile, download: boolean): Record<string, string> {
  if (type !== "application/pdf") {
    return { "Content-Security-Policy": SANDBOXED }
  }
  // The one file the preview frames: a PDF cannot be read from inside a sandbox.
  if (download) return {}
  return { "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'" }
}

/** RFC 5987's spelling of a name: everything but letters, digits and `_.-~/`, escaped. */
function spelled(name: string): string {
  return encodeURIComponent(name)
    .replace(/[!'()*]/g, (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`)
    .replaceAll("%2F", "/")
}

/** A file of the library, under the type of its extension: shown, or downloaded when asked. */
export function libraryFile({ library }: PonosConsole, id: number, download: boolean): Response {
  const found = library.get(id)
  const body = contents(library.pathOf(found), "this file is not on the disk any more")
  const type = found.type.startsWith("text/") ? `${found.type}; charset=utf-8` : found.type
  const disposition = `${download ? "attachment" : "inline"}; filename*=UTF-8''${spelled(found.name)}`
  return new Response(body, {
    headers: { "Content-Type": type, "Content-Disposition": disposition, ...libraryPolicy(found, download) },
  })
}

/** A file of a conversation, under the type of its extension and never the one it was sent with. */
export function chatFile({ chats }: PonosConsole, id: string): Response {
  const found = chats.file(id)
  const type = servedType(found)
  return new Response(contents(found.path, "this file is not on the disk any more"), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `inline; filename*=UTF-8''${spelled(found.name)}`,
      // Chrome opens no PDF in a sandbox, and its viewer is one.
      ...(type !== "application/pdf" && { "Content-Security-Policy": SANDBOXED }),
    },
  })
}

/** A capture kept for a ticket, by its name and never by a path. */
export function ticketPreview({ state }: PonosConsole, ticket: string, name: string): Response {
  const missing = "no such capture"
  if (name !== basename(name) || extname(name) !== ".png") throw new NotThere(missing)
  const folder = previewsDir(state, ticket)
  const headers = {
    "Content-Type": "image/png",
    "Content-Security-Policy": PICTURE_POLICY,
    "Cache-Control": "private, max-age=3600",
  }
  return new Response(contents(join(folder, name), missing), { headers })
}
