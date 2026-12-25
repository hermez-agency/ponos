/**
 * A project's two pictures, the cover and the icon — `images.py`.
 *
 * What the page is given is always this console's own address, and what answers there is a
 * file of this machine: one uploaded is beside `ponos.db`, one somebody else keeps is
 * copied here, so that a console left open does not depend on another server. The address
 * carries a version, which changes whenever the picture may have.
 */

import { createHash } from "node:crypto"
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { basename, extname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { bare, Invalid } from "@ponos/core"
import { Unanswered } from "@ponos/core/agent"
import { type NewPicture, type Page, PICTURE_SLOTS, type PictureSlot, privateDir, StoreError, writePrivate } from "@ponos/db"

import { NotThere } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { PICTURE_POLICY } from "./files.ts"

export const MAX_PICTURE = 20 * 1024 * 1024
const MEGABYTES = MAX_PICTURE / (1024 * 1024)

/** What a project's page may show. An SVG is drawn from somebody else's address, never kept: it is a document. */
const SUFFIXES: Readonly<Record<string, string>> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/svg+xml": ".svg",
}

const digest = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16)
const isLocal = (url: string) => url.startsWith("file:")

function modified(url: string): string {
  try {
    return String(statSync(fileURLToPath(url), { bigint: true }).mtimeNs)
  } catch {
    return ""
  }
}

export interface ShownPicture {
  kind: "image" | "emoji" | ""
  src?: string
  url?: string
  emoji?: string
}

/** A picture as the page draws it. */
export function shownPicture(page: Page, slot: PictureSlot): ShownPicture {
  const picture = page[slot]
  if (!picture) return { kind: "" }
  if ("emoji" in picture) return { kind: "emoji", emoji: picture.emoji }
  const { url } = picture
  const seen = isLocal(url) ? `local:${url}|${page.edited}|${modified(url)}` : `external:${url}|${page.edited}|`
  return { kind: "image", ...(!isLocal(url) && { url }), src: `/api/projects/${bare(page.id)}/image/${slot}?v=${digest(seen)}` }
}

function slotOf(named: string): PictureSlot | undefined {
  return PICTURE_SLOTS.find((one) => one === named)
}
const noSlot = (named: string) => `a project has a cover and an icon, not a ${named}`

/** What those bytes are: what the server said, when it is a picture's type, else what they start with. */
function sniffed(data: Buffer, declared = ""): string {
  const said = (declared.split(";")[0] ?? "").trim().toLowerCase()
  if (said in SUFFIXES) return said
  const at = (start: number, end: number) => data.toString("latin1", start, end)
  if (at(0, 4) === "\x89PNG") return "image/png"
  if (at(0, 2) === "\xff\xd8") return "image/jpeg"
  if (at(0, 4) === "GIF8") return "image/gif"
  if (at(0, 4) === "RIFF" && at(8, 12) === "WEBP") return "image/webp"
  if (["ftypavif", "ftypavis"].includes(at(4, 12))) return "image/avif"
  const text = at(0, 1024).trimStart().toLowerCase()
  return text.startsWith("<svg") || (text.startsWith("<?xml") && text.includes("<svg")) ? "image/svg+xml" : ""
}

// -- changing one ----------------------------------------------------------------

/** What was chosen, checked: an image sent, the address of one, an emoji for the icon, or none. */
function checked(slot: PictureSlot, given: NewPicture): NewPicture {
  if (!given) return given
  if ("data" in given) {
    const type = sniffed(Buffer.from(given.data), given.type)
    if (!type) throw new Invalid("that file is not a picture")
    if (type === "image/svg+xml") throw new Invalid("an SVG is a document, not an image this board keeps: send it as a PNG")
    return { data: given.data, type }
  }
  if ("url" in given && !/^https?:/i.test(given.url)) throw new Invalid("a picture's address starts with https://")
  if ("emoji" in given && slot !== "icon") throw new Invalid("a cover is an image, not an emoji")
  return given
}

/** Make that the project's cover or icon; both, as they now are. */
export function setPicture({ hub, pages }: PonosConsole, id: string, named: string, given: NewPicture) {
  const slot = slotOf(named)
  if (!slot) throw new Invalid(noSlot(named))
  const page = pages.setPicture(id, slot, checked(slot, given))
  hub.publish("projects", { saved: bare(id) })
  return { id: bare(id), cover: shownPicture(page, "cover"), icon: shownPicture(page, "icon") }
}

// -- giving one ------------------------------------------------------------------

async function downloaded({ http }: PonosConsole, url: string): Promise<{ data: Buffer; type: string }> {
  const where = URL.parse(url)?.host || url.slice(0, 60)
  const answer = await http.send("GET", url, { timeout: 20, limit: MAX_PICTURE }).catch((error: unknown) => {
    if (error instanceof Unanswered) throw new StoreError(`the picture at ${where} could not be fetched: ${error.message}`)
    throw error
  })
  const { body, kind, status } = answer
  if (status >= 400) throw new StoreError(`${where} answered ${status} for the picture`)
  if (body.length > MAX_PICTURE) throw new StoreError(`the picture at ${where} is larger than ${MEGABYTES} MB`)
  const type = sniffed(body, kind)
  if (!type) throw new StoreError(`what ${where} answered is not a picture (${kind})`)
  return { data: body, type }
}

/** The copy of a picture somebody else keeps: the one here, fetched again once its page has changed since. */
async function copied(console: PonosConsole, { id, edited }: Page, slot: PictureSlot, url: string) {
  const folder = join(console.state, "images")
  privateDir(folder)
  const mine = `${digest(`${bare(id)}:${slot}`)}-`
  const name = mine + digest(url)
  const copy = readdirSync(folder).find((one) => one.startsWith(name))
  const kept = () => {
    const data = readFileSync(join(folder, copy ?? ""))
    return { data, type: sniffed(data) }
  }
  if (copy && statSync(join(folder, copy)).mtimeMs >= Date.parse(edited)) return kept()
  try {
    const { data, type } = await downloaded(console, url)
    for (const old of readdirSync(folder)) if (old.startsWith(mine)) rmSync(join(folder, old), { force: true })
    writePrivate(join(folder, `${name}${SUFFIXES[type]}`), data)
    return { data, type }
  } catch (error) {
    // The old copy is better than no picture: it is what was shown until a moment ago.
    if (error instanceof StoreError && copy) return kept()
    throw error
  }
}

function local(url: string) {
  const path = fileURLToPath(url)
  if (!Object.values(SUFFIXES).includes(extname(path).toLowerCase())) throw new NotThere(`${basename(path)} is not a picture`)
  try {
    const data = readFileSync(path)
    return { data, type: sniffed(data) || "application/octet-stream" }
  } catch {
    throw new NotThere(`${path}: No such file or directory`)
  }
}

export async function pictureFile(console: PonosConsole, id: string, named: string): Promise<Response> {
  const slot = slotOf(named)
  if (!slot) throw new NotThere(noSlot(named))
  const page = console.pages.query("projects", (one) => bare(one.id) === bare(id))[0]
  const picture = page?.[slot]
  if (!page || !picture || !("url" in picture)) throw new NotThere(`no image for the ${slot} of ${bare(id)}`)
  const { data, type } = isLocal(picture.url) ? local(picture.url) : await copied(console, page, slot, picture.url)
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": type, "Content-Security-Policy": PICTURE_POLICY, "Cache-Control": "private, max-age=86400" },
  })
}
