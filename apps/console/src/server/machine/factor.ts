/**
 * The second factor of the machine's doors: RFC 6238's codes, as every authenticator app
 * gives them — SHA-1, six digits, thirty seconds.
 */

import { createHmac, randomBytes } from "node:crypto"

import { sameSecret } from "@ponos/db"

const STEP = 30
const DIGITS = 6
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

/** The bytes of a base32 text, null for what is not one. */
function bytesOf(secret: string): Buffer | null {
  const written = secret.replace(/\s/g, "").toUpperCase().replace(/=+$/, "")
  if (!/^[A-Z2-7]+$/.test(written)) return null
  const bits = [...written].map((letter) => LETTERS.indexOf(letter).toString(2).padStart(5, "0")).join("")
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)))
}

/** A secret as authenticator apps read it: 160 random bits in base32. */
export function newSecret(): string {
  const bits = [...randomBytes(20)].map((byte) => byte.toString(2).padStart(8, "0")).join("")
  return (bits.match(/.{5}/g) ?? []).map((five) => LETTERS[Number.parseInt(five, 2)]).join("")
}

/** The code of one step; "" when the secret is none. */
export function codeAt(secret: string, counter: number): string {
  const key = bytesOf(secret)
  if (!key || key.length === 0) return ""
  const moment = Buffer.alloc(8)
  moment.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac("sha1", key).update(moment).digest()
  const offset = (digest.at(-1) ?? 0) & 0x0f
  const number = digest.readUInt32BE(offset) & 0x7fffffff
  return String(number % 10 ** DIGITS).padStart(DIGITS, "0")
}

/** The `otpauth://` address an app takes the secret from, a QR code of it. */
export function factorAddress(secret: string, label: string): string {
  return `otpauth://totp/Ponos:${encodeURIComponent(label)}?secret=${secret}&issuer=Ponos&digits=${DIGITS}&period=${STEP}`
}

/**
 * The codes already spent: a step's either side is taken, and none twice — one read over a
 * shoulder is no second factor. In memory: a console started again forgets the last step,
 * which a code good for ninety seconds does not make a hole.
 */
export class Factor {
  readonly #last = new Map<string, number>()

  check(secret: string, typed: string, now = Date.now() / 1000): boolean {
    const code = typed.replace(/\s/g, "")
    if (!secret || !/^[0-9]{6}$/.test(code)) return false
    const step = Math.floor(now / STEP)
    for (const counter of [step - 1, step, step + 1]) {
      if (counter < 0 || counter <= (this.#last.get(secret) ?? -1)) continue
      if (!sameSecret(codeAt(secret, counter), code)) continue
      this.#last.set(secret, counter)
      return true
    }
    return false
  }
}
