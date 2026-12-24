/**
 * The console's password, kept as a scrypt digest rather than as itself — `passwords.py`.
 *
 * A vault opened by whoever holds its key gives a digest, not the password. The parameters
 * are written with it, `scrypt:n:r:p:salt:hash`, so that raising them one day leaves every
 * password written before readable. A value without that prefix is a password in clear: the
 * environment's, which is not ours to rewrite.
 */

import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto"

import { trim } from "@ponos/core"

/** 32 MiB and a tenth of a second: nothing for somebody signing in, a lot for somebody guessing. */
const COST = { n: 2 ** 15, r: 8, p: 1 }
const LENGTH = 32

function derived(password: string, salt: Buffer, { n, r, p }: typeof COST, length: number): Buffer {
  // Node's ceiling is exactly what these parameters need, and the computation takes a little more.
  return scryptSync(password, salt, length, { N: n, r, p, maxmem: 2 * 128 * r * n + 1024 * 1024 })
}

/** The password, as Ponos's vault keeps it. */
export function digest(password: string): string {
  const salt = randomBytes(16)
  const hash = derived(password, salt, COST, LENGTH)
  return ["scrypt", COST.n, COST.r, COST.p, salt.toString("base64url"), hash.toString("base64url")].join(":")
}

export function isDigest(value: string): boolean {
  return /^scrypt:\d+:\d+:\d+:[^:]*:[^:]*$/.test(trim(value))
}

function hashed(text: string): Buffer {
  return createHash("sha256").update(text).digest()
}

/** Compared through a hash: `timingSafeEqual` refuses two lengths, which would tell them. */
function same(one: string, other: string): boolean {
  return timingSafeEqual(hashed(one), hashed(other))
}

/**
 * Whether `password` is the one `stored` keeps, a digest or a password in clear. A digest
 * whose parameters do not read is no way in.
 */
export function matchesPassword(password: string, stored: string): boolean {
  const kept = trim(stored)
  if (!kept) return false
  if (!isDigest(kept)) return same(password, kept)
  const [, n, r, p, salt = "", hash = ""] = kept.split(":")
  const wanted = Buffer.from(hash, "base64url")
  if (wanted.length === 0) return false // scrypt answers nothing for nothing, and they are equal
  try {
    const cost = { n: Number(n), r: Number(r), p: Number(p) }
    return timingSafeEqual(derived(password, Buffer.from(salt, "base64url"), cost, wanted.length), wanted)
  } catch {
    return false
  }
}

/** What a password of the console holds at the least: behind it, code runs on this machine. */
export const SHORTEST_PASSWORD = 8

/** Two strings, compared in a time that tells nothing of either. */
export function sameSecret(one: string, other: string): boolean {
  return same(one, other)
}
