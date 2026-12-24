/**
 * The kinds of file Ponos takes, in a message or in its library — the list of
 * `web/attachments.py`.
 *
 * A list, and a short one: these files are served back from the console's own origin, and
 * an HTML page or an SVG would run there. The type is ours, never the browser's.
 */

import { head, trim, WORD } from "./text.ts"

export type AttachmentKind = "image" | "video" | "document"

/** Extension → what it is, and the type it is served back as. */
export const ACCEPTED: Readonly<Record<string, readonly [AttachmentKind, string]>> = {
  png: ["image", "image/png"],
  jpg: ["image", "image/jpeg"],
  jpeg: ["image", "image/jpeg"],
  webp: ["image", "image/webp"],
  gif: ["image", "image/gif"],
  mp4: ["video", "video/mp4"],
  webm: ["video", "video/webm"],
  mov: ["video", "video/quicktime"],
  pdf: ["document", "application/pdf"],
  txt: ["document", "text/plain; charset=utf-8"],
  md: ["document", "text/plain; charset=utf-8"],
  csv: ["document", "text/plain; charset=utf-8"],
  json: ["document", "text/plain; charset=utf-8"],
  docx: ["document", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xlsx: ["document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
}

/** The name of a file whose own had nothing worth keeping. */
export const UNNAMED = "file"

export function extension(name: string): string {
  return name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : ""
}

export function accepted(name: string): boolean {
  return Object.hasOwn(ACCEPTED, extension(name))
}

/**
 * A file name that stays in its folder and reads like the one dropped: its last component,
 * without what a shell or a path would read as something else.
 */
export function safeName(name: string): string {
  const base = name.replaceAll("\\", "/").split("/").filter((part) => part !== "" && part !== ".").at(-1) ?? ""
  return head(trim(base.replace(new RegExp(`[^${WORD}.\\- ]+`, "gu"), "-"), " .-"), 120) || UNNAMED
}
