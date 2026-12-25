/**
 * What a message to the workspace carries besides its words — `web/attachments.py`.
 *
 * Claude Code takes no file in a request: it reads one from the disk. So an attachment is
 * never *sent*: it is written to a folder of the conversation, under the runner's state rather
 * than in a repository, where it would end up in somebody's commit, and the message names its
 * path with a word on how to look at it. A video cannot be watched: a few frames are drawn
 * from it when `ffmpeg` is here, and the message says so when it is not.
 *
 * The files leave with their conversation, or after `web.attachment_days`. Meanwhile they are
 * nobody else's to read: a screenshot shows whatever was on the screen.
 */

import { execFile } from "node:child_process"
import { randomBytes } from "node:crypto"
import { readdirSync, rmdirSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"
import { promisify } from "node:util"

import { ACCEPTED, accepted, type Attachment, type AttachmentKind, extension, Invalid, safeName, UNNAMED } from "@ponos/core"
import { which } from "@ponos/core/agent"
import { copyPrivate, megabytes, privateDir } from "@ponos/db"

import { NotThere, Refusal } from "../answers.ts"

/** Enough to tell a screen recording's steps apart, few enough to read in one breath. */
const FRAMES = 8
/** In ms. */
const FFMPEG_TIMEOUT = 120_000
const PROBE_TIMEOUT = 30_000
const DAY = 86_400_000

const run = promisify(execFile)

export interface KeptFile {
  id: string
  name: string
  path: string
}

function kindOf(name: string): readonly [AttachmentKind, string] {
  return ACCEPTED[extension(name)] ?? ["document", "application/octet-stream"]
}

/** The type it is served back as: ours, never the one the page announced. */
export const servedType = ({ name }: KeptFile): string => kindOf(name)[1]

const sizeOf = (path: string): number => statSync(path, { throwIfNoEntry: false })?.size ?? 0

/** The file as the page draws it. */
export function shownFile({ id, name, path }: KeptFile): Attachment {
  const [kind, type] = kindOf(name)
  return { id, name, kind, type: type.split(";", 1)[0] ?? "", size: sizeOf(path) }
}

function names(folder: string): string[] {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false
const framesDir = (path: string): string => `${path}.frames`
const gone = (id: string) => new NotThere(`no such attachment: ${id} — it was removed, or the conversation is over`)

/** One conversation's files: `<root>/<conversation>/<id>-<name>`. */
export class Folder {
  readonly #root: string
  readonly #path: string

  constructor(root: string, conversation: string) {
    this.#root = root
    this.#path = join(root, conversation)
  }

  /** Keep the `length` bytes announced, or refuse them: a length that lied keeps nothing. */
  async save(name: string, source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, length: number, limit: number): Promise<KeptFile> {
    if (!accepted(name)) {
      const offered = Object.keys(ACCEPTED).toSorted().join(", ")
      throw new Invalid(`“${name}” is not a kind of file the console takes — only ${offered}`)
    }
    if (length > limit) {
      const most = `the ${megabytes(limit)} a file may be (web.attachment_max_mb)`
      throw new Refusal(413, `“${name}” is ${megabytes(length)}, past ${most}`)
    }
    if (length <= 0) throw new Invalid(`“${name}” is empty`)
    privateDir(this.#root)
    privateDir(this.#path)
    const id = randomBytes(6).toString("hex")
    const safe = safeName(name)
    const kept = accepted(safe) ? safe : `${UNNAMED}.${extension(name)}`
    const path = join(this.#path, `${id}-${kept}`)
    try {
      const size = await copyPrivate(path, source, length)
      if (size < length) throw new Invalid(`“${name}” arrived cut short (${size} of ${length} bytes)`)
    } catch (error) {
      rmSync(path, { force: true })
      throw error
    }
    return { id, name: kept, path }
  }

  find(id: string): KeptFile {
    const found = fileIn(this.#path, id)
    if (!found) throw gone(id)
    return found
  }

  remove(id: string): void {
    const { path } = this.find(id)
    rmSync(path, { force: true })
    rmSync(framesDir(path), { recursive: true, force: true })
  }

  clear(): void {
    rmSync(this.#path, { recursive: true, force: true })
  }
}

function fileIn(folder: string, id: string): KeptFile | null {
  if (!/^[0-9a-f]{12}$/.test(id)) return null
  const name = names(folder).find((one) => one.startsWith(`${id}-`) && isFile(join(folder, one)))
  return name ? { id, name: name.slice(id.length + 1), path: join(folder, name) } : null
}

/** A file of any conversation: its name is drawn, and nobody guesses it. */
export function findFile(root: string, id: string): KeptFile {
  for (const folder of names(root)) {
    const found = fileIn(join(root, folder), id)
    if (found) return found
  }
  throw gone(id)
}

/**
 * Remove what has been there longer than `days`, by the age of each file: a conversation that
 * goes on for a month keeps what was dropped in it this week.
 */
export function prune(root: string, days: number, now = Date.now()): void {
  for (const folder of names(root).map((name) => join(root, name))) {
    for (const path of names(folder).map((name) => join(folder, name))) {
      const kept = statSync(path, { throwIfNoEntry: false })
      if (kept && kept.mtimeMs < now - days * DAY) rmSync(path, { recursive: true, force: true })
    }
    try {
      rmdirSync(folder)
    } catch {
      // Something is left in it.
    }
  }
}

/** A few stills along a video, drawn once and kept beside it; none when `ffmpeg` cannot. */
export async function framesOf(path: string, search: string | undefined): Promise<string[]> {
  const binary = which("ffmpeg", search)
  if (!binary) return []
  const folder = framesDir(path)
  const drawn = () => names(folder).filter((name) => /^frame-.*\.jpg$/.test(name)).toSorted().map((name) => join(folder, name))
  if (drawn().length > 0) return drawn()
  privateDir(folder)
  const every = await spacing(path, search)
  const filter = `fps=1/${every.toFixed(3)},scale='min(1280,iw)':-2`
  const asked = ["-v", "error", "-y", "-i", path, "-vf", filter, "-frames:v", String(FRAMES), join(folder, "frame-%02d.jpg")]
  // What it drew before it failed is still worth looking at.
  await run(binary, asked, { timeout: FFMPEG_TIMEOUT }).catch(() => {})
  return drawn()
}

/** In seconds, between two frames: spread over the duration, or five when nobody can say it. */
async function spacing(path: string, search: string | undefined): Promise<number> {
  const probe = which("ffprobe", search)
  if (!probe) return 5
  const asked = ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]
  const said = await run(probe, asked, { timeout: PROBE_TIMEOUT }).then(({ stdout }) => Number.parseFloat(stdout), () => Number.NaN)
  return Number.isNaN(said) ? 5 : Math.max(0.5, said / FRAMES)
}

/** How a session is to look at one of these files. */
async function howToRead({ name, path }: KeptFile, search: string | undefined): Promise<string> {
  const [kind] = kindOf(name)
  const suffix = extension(name)
  if (kind === "image") return "An image: look at it with the Read tool."
  if (suffix === "pdf") return "A PDF: read it with the Read tool, which pages through it."
  if (["txt", "md", "csv", "json"].includes(suffix)) return "Text: read it with the Read tool."
  if (kind !== "video") {
    return "An Office file: open it with what this machine has — python's zipfile on its XML, or a library if one is installed."
  }
  const stills = await framesOf(path, search)
  if (stills.length > 0) {
    const listed = stills.map((still) => `    ${still}`).join("\n")
    return (
      `A video, which cannot be watched as such: ${stills.length} frames ` +
      `were taken along it, in order — look at them with the Read tool:\n${listed}`
    )
  }
  if (which("ffmpeg", search)) {
    return "A video, and ffmpeg could not take a frame from it. You cannot see what is in it: say so rather than guess."
  }
  return (
    "A video, and ffmpeg is not installed on this machine, so no frame " +
    "could be taken from it. You cannot see what is in it: say so in your answer rather than guess."
  )
}

/** The part of the message that says what came with it; "" when nothing did. */
export async function filesBrief(files: readonly KeptFile[], search: string | undefined): Promise<string> {
  if (files.length === 0) return ""
  const told = files.map(async (file) => {
    const how = await howToRead(file, search)
    return `- ${file.name} (${kindOf(file.name)[0]}, ${megabytes(sizeOf(file.path))}): ${file.path}\n  ${how}`
  })
  return [
    "Attached to this message — files on this machine. Read them from their paths before answering; the message is about them.",
    ...(await Promise.all(told)),
  ].join("\n")
}
