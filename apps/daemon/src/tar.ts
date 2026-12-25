/**
 * A `.tar.gz` written and read as it goes by: a library of films is never held in memory.
 *
 * The format Python's `tarfile` writes by default, since the two read each other's: `ustar`,
 * and before a file whose name or size does not fit there, a `pax` record that says it.
 */

import { open } from "node:fs/promises"
import { Readable } from "node:stream"
import { createGunzip, createGzip } from "node:zlib"

const BLOCK = 512
/** Past this, a size takes more than its eleven octal digits. */
const LARGEST = 0o77777777777

/** What is read is no archive, or not one whole. */
export class NotATar extends Error {}

export interface TarFile {
  name: string
  mode: number
  /** In seconds. */
  modified: number
  /** Its bytes, or where they are; null for a folder. */
  content: Uint8Array | { path: string; size: number } | null
}

// -- written -------------------------------------------------------------------------

function header(name: string, type: string, { mode, modified, size }: { mode: number; modified: number; size: number }): Buffer {
  const said = Buffer.alloc(BLOCK)
  const octal = (value: number, at: number, digits: number) => said.write(value.toString(8).padStart(digits, "0"), at, "latin1")
  said.write(name, 0, 100, "utf8")
  octal(mode & 0o7777, 100, 7)
  octal(0, 108, 7)
  octal(0, 116, 7)
  octal(size > LARGEST ? 0 : size, 124, 11)
  octal(Math.max(0, Math.floor(modified)), 136, 11)
  said.write("        ", 148, "latin1")
  said.write(`${type}`, 156, "latin1")
  said.write("ustar\u000000", 257, "latin1")
  octal(said.reduce((sum, byte) => sum + byte, 0), 148, 6)
  said.write("\0 ", 154, "latin1")
  return said
}

const padding = (size: number): Buffer => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK)

/** One `pax` record, which counts its own length in what it says. */
function record(key: string, value: string): string {
  const said = ` ${key}=${value}\n`
  const bytes = Buffer.byteLength(said)
  const digits = String(bytes + String(bytes).length).length
  return `${bytes + digits}${said}`
}

async function* written(files: Iterable<TarFile>): AsyncGenerator<Uint8Array> {
  for (const { content, mode, modified, name } of files) {
    const spelled = content ? name : `${name}/`
    const size = content instanceof Uint8Array ? content.length : (content?.size ?? 0)
    const extended = [
      ...(Buffer.byteLength(spelled) > 100 || /[^ -~]/.test(spelled) ? [record("path", spelled)] : []),
      ...(size > LARGEST ? [record("size", String(size))] : []),
    ].join("")
    if (extended) {
      const said = Buffer.from(extended)
      yield Buffer.concat([header("././@PaxHeader", "x", { mode: 0, modified: 0, size: said.length }), said, padding(said.length)])
    }
    yield header(spelled, content ? "0" : "5", { mode, modified, size })
    if (content instanceof Uint8Array) yield content
    else if (content) yield* exactly(content.path, size)
    yield padding(size)
  }
  yield Buffer.alloc(2 * BLOCK)
}

/** The bytes its header announced: a file that shrank meanwhile would put every other out of place. */
async function* exactly(path: string, size: number): AsyncGenerator<Uint8Array> {
  if (size === 0) return
  const file = await open(path)
  let left = size
  // Closed by the stream, at its end or when it is given up.
  for await (const chunk of file.createReadStream({ end: size - 1 })) {
    left -= (chunk as Buffer).length
    yield chunk as Buffer
  }
  if (left > 0) throw new NotATar(`${path} changed while it was read`)
}

export function tarred(files: Iterable<TarFile>): NodeJS.ReadableStream {
  const [plain, gzip] = [Readable.from(written(files)), createGzip()]
  plain.once("error", (error) => gzip.destroy(error))
  return plain.pipe(gzip)
}

// -- read ------------------------------------------------------------------------------

export interface TarEntry {
  name: string
  kind: "file" | "folder" | "other"
  /** Read before the next entry is asked for, or passed over. */
  body: AsyncGenerator<Buffer>
}

/** What comes in, taken by the number of bytes wanted. */
class Taking {
  readonly #from: AsyncIterator<Buffer>
  #held: Buffer = Buffer.alloc(0)

  constructor(from: AsyncIterable<Buffer>) {
    this.#from = from[Symbol.asyncIterator]()
  }

  /** At most `count` bytes of what is there; none at the end. */
  async some(count: number): Promise<Buffer> {
    while (this.#held.length === 0) {
      const { done, value } = await this.#from.next()
      if (done) return this.#held
      this.#held = value
    }
    const taken = this.#held.subarray(0, count)
    this.#held = this.#held.subarray(taken.length)
    return taken
  }

  async *pour(count: number): AsyncGenerator<Buffer> {
    for (let left = count; left > 0; ) {
      const taken = await this.some(left)
      if (taken.length === 0) throw new NotATar("the archive is cut short")
      left -= taken.length
      yield taken
    }
  }

  async whole(count: number): Promise<Buffer> {
    const taken: Buffer[] = []
    for await (const part of this.pour(count)) taken.push(part)
    return Buffer.concat(taken)
  }
}

const words = (block: Buffer, from: number, to: number): string => {
  const field = block.subarray(from, to)
  const end = field.indexOf(0)
  return field.toString("utf8", 0, end < 0 ? field.length : end)
}

function number(block: Buffer, from: number, to: number): number {
  // A size too large for its octal digits, as GNU's writes it.
  if ((block[from] ?? 0) & 0x80) return Number(BigInt(`0x${block.toString("hex", from, to)}`) & ((1n << BigInt((to - from) * 8 - 1)) - 1n))
  const said = words(block, from, to).trim()
  if (!/^[0-7]*$/.test(said)) throw new NotATar("a header that is none")
  return Number.parseInt(said || "0", 8)
}

/** The records of a `pax` header: what the next file's says in better words. */
function records(said: Buffer): Map<string, string> {
  const found = new Map<string, string>()
  for (let at = 0; at < said.length; ) {
    const space = said.indexOf(" ", at)
    const length = Number(said.toString("latin1", at, space))
    if (space < 0 || !Number.isInteger(length) || length <= 0) throw new NotATar("an extended header that is none")
    const line = said.toString("utf8", space + 1, at + length - 1)
    const equals = line.indexOf("=")
    found.set(line.slice(0, equals), line.slice(equals + 1))
    at += length
  }
  return found
}

/** What `pax`, or GNU's own way, may announce before a file; nothing in ours is larger. */
const MOST_SAID = 1024 * 1024

async function announced(from: Taking, size: number): Promise<Buffer> {
  if (size > MOST_SAID) throw new NotATar("an extended header of that size is none")
  const said = await from.whole(size)
  await from.whole(padding(size).length)
  return said
}

/** What the archive holds, one after the other. Throws `NotATar`, or what `zlib` says of it. */
export async function* untarred(packed: NodeJS.ReadableStream): AsyncGenerator<TarEntry> {
  const plain = createGunzip()
  packed.once("error", (error) => plain.destroy(error))
  const from = new Taking(packed.pipe(plain) as AsyncIterable<Buffer>)
  let said = new Map<string, string>()
  for (;;) {
    const block = await from.whole(BLOCK)
    if (block.every((byte) => byte === 0)) return
    const sum = block.reduce((total, byte, at) => total + (at >= 148 && at < 156 ? 32 : byte), 0)
    if (sum !== number(block, 148, 156)) throw new NotATar("it is no tar archive")
    const type = String.fromCharCode(block[156] ?? 0)
    const size = Number(said.get("size") ?? number(block, 124, 136))
    if (type === "x") {
      said = records(await announced(from, size))
      continue
    }
    if (type === "g" || type === "L") {
      const text = await announced(from, size)
      if (type === "L") said.set("path", words(text, 0, text.length))
      continue
    }
    const folder = words(block, 257, 263) === "ustar" ? words(block, 345, 500) : ""
    const name = said.get("path") ?? [folder, words(block, 0, 100)].filter(Boolean).join("/")
    said = new Map()
    const kind = type === "5" ? "folder" : type === "0" || type === "\0" ? "file" : "other"
    const body = from.pour(size)
    yield { name: name.replace(/\/+$/, ""), kind, body }
    // What the caller did not read of it.
    for await (const _ of body);
    await from.whole(padding(size).length)
  }
}
