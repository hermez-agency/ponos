/**
 * The files of a `.zip`, read without writing any on the disk.
 *
 * Node inflates but does not open an archive, and one skill dropped on the console is no
 * reason for a library: the central directory names each file, its size and where it starts.
 * What this does not read — an encrypted file, an archive past 4 GB — is refused.
 */

import { inflateRawSync } from "node:zlib"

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
