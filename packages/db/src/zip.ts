/**
 * The files of a `.zip`, read without writing any on the disk, and the same written.
 *
 * Node inflates but does not open an archive, and a skill dropped on the console or a Ponos
 * exported is no reason for a library: the central directory names each file, its size and
 * where it starts. What this does not read — an encrypted file, an archive past 4 GB — is
 * refused.
 */

import { crc32, deflateRawSync, inflateRawSync } from "node:zlib"

export class NotAnArchive extends Error {}

export interface ZipEntry {
  name: string
  /** As announced: `read` holds it to it. */
  size: number
  read: () => Uint8Array
}

const [END, DIRECTORY, LOCAL] = [0x06054b50, 0x02014b50, 0x04034b50]
/** The end record is 22 bytes, then a comment of 65 535 at most. */
const END_SIZE = 22
const END_SEARCH = END_SIZE + 0xffff

function endOf(data: Buffer): number {
  for (let at = data.length - END_SIZE; at >= Math.max(0, data.length - END_SEARCH); at -= 1) {
    if (data.readUInt32LE(at) === END) return at
  }
  throw new NotAnArchive("no end record")
}

export function zipEntries(bytes: Uint8Array): ZipEntry[] {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    const end = endOf(data)
    const entries: ZipEntry[] = []
    let at = data.readUInt32LE(end + 16)
    for (let left = data.readUInt16LE(end + 10); left > 0; left -= 1) {
      if (data.readUInt32LE(at) !== DIRECTORY) throw new NotAnArchive("no directory entry")
      const [flags, method] = [data.readUInt16LE(at + 8), data.readUInt16LE(at + 10)]
      const [packed, size] = [data.readUInt32LE(at + 20), data.readUInt32LE(at + 24)]
      const [named, extra, comment] = [28, 30, 32].map((offset) => data.readUInt16LE(at + offset)) as [
        number,
        number,
        number,
      ]
      const start = data.readUInt32LE(at + 42)
      const name = data.toString("utf8", at + 46, at + 46 + named)
      if (!name.endsWith("/")) {
        entries.push({ name, size, read: () => unpacked(data, { start, packed, size, method, flags }) })
      }
      at += 46 + named + extra + comment
    }
    return entries
  } catch (error) {
    if (error instanceof RangeError) throw new NotAnArchive("cut short", { cause: error })
    throw error
  }
}

function unpacked(
  data: Buffer,
  { start, packed, size, method, flags }: Record<"start" | "packed" | "size" | "method" | "flags", number>,
): Uint8Array {
  if (data.readUInt32LE(start) !== LOCAL || flags & 1) throw new NotAnArchive("a file that cannot be read")
  const body = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28)
  const held = data.subarray(body, body + packed)
  if (method === 0) return held
  if (method !== 8) throw new NotAnArchive("a file that cannot be read")
  try {
    return inflateRawSync(held, { maxOutputLength: Math.max(1, size) })
  } catch (error) {
    throw new NotAnArchive("a file that is not what was announced", { cause: error })
  }
}

/** What a reader needs to know to read it: 2.0, a deflated file. */
const NEEDED = 20
/** The name is UTF-8. */
const UTF8 = 0x0800

/** The 26 bytes a file is described by in both places: before its content, and in the directory. */
function description(name: Buffer, packed: Buffer, plain: Buffer, at: Date): Buffer {
  const said = Buffer.alloc(26)
  said.writeUInt16LE(NEEDED, 0)
  said.writeUInt16LE(UTF8, 2)
  said.writeUInt16LE(8, 4)
  said.writeUInt16LE((at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1), 6)
  said.writeUInt16LE(((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(), 8)
  said.writeUInt32LE(crc32(plain), 10)
  said.writeUInt32LE(packed.length, 14)
  said.writeUInt32LE(plain.length, 18)
  said.writeUInt16LE(name.length, 22)
  return said
}

/** An archive of these files, each deflated, in the order given. */
export function zipped(files: Iterable<readonly [name: string, text: string]>, at = new Date()): Buffer {
  const [contents, directory]: [Buffer[], Buffer[]] = [[], []]
  let offset = 0
  for (const [spelled, text] of files) {
    const [name, plain] = [Buffer.from(spelled), Buffer.from(text)]
    const packed = deflateRawSync(plain)
    const said = description(name, packed, plain, at)
    const opening = Buffer.alloc(4)
    opening.writeUInt32LE(LOCAL)
    // In the directory: who made it before, and after it the comment, the disk, the attributes, the place.
    const [entry, rest] = [Buffer.alloc(6), Buffer.alloc(14)]
    entry.writeUInt32LE(DIRECTORY)
    entry.writeUInt16LE(NEEDED, 4)
    rest.writeUInt32LE(offset, 10)
    contents.push(opening, said, name, packed)
    directory.push(entry, said, rest, name)
    offset += opening.length + said.length + name.length + packed.length
  }
  const listed = Buffer.concat(directory)
  const end = Buffer.alloc(END_SIZE)
  end.writeUInt32LE(END)
  for (const place of [8, 10]) end.writeUInt16LE(directory.length / 4, place)
  end.writeUInt32LE(listed.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...contents, listed, end])
}
