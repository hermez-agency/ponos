/**
 * What a push on a phone is made with, kept here — the disk half of `push.py`.
 *
 * The browsers that subscribed, and the key the console signs with (VAPID, RFC 8292): drawn
 * the first time a browser asks for it and kept beside the console's token, so that there is
 * no account to open and no key to paste. The daemon sends (`push.ts` there).
 */

import { createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject } from "node:crypto"
import { linkSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { head } from "@ponos/core"
import { asc, eq } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { besideIt, errorCode, privateDir, writePrivate } from "./disk.ts"
import { quietly } from "./errors.ts"
import { pushSubscriptions } from "./schema.ts"

export interface Subscription {
  endpoint: string
  /** The browser's public point, and the secret it drew, in base64url. */
  p256dh: string
  auth: string
}

/** The 65 bytes of a public point of P-256, uncompressed. */
export function pointOf(key: KeyObject): Buffer {
  const { x = "", y = "" } = createPublicKey(key).export({ format: "jwk" })
  return Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")])
}

const keyPath = (state: string): string => join(state, "web", "vapid.pem")

/** The key already drawn; null when no browser ever asked for it. */
export function signingKey(state: string): KeyObject | null {
  try {
    const key = createPrivateKey(readFileSync(keyPath(state)))
    return key.asymmetricKeyDetails?.namedCurve === "prime256v1" ? key : null
  } catch {
    return null
  }
}

/**
 * The key, drawn if need be. Linked into place rather than written there: two consoles drawing
 * one at the same moment keep the first, and neither hands a browser a key the other then
 * replaces — a subscription made with it would be refused for good.
 */
function drawnKey(state: string): KeyObject {
  const found = signingKey(state)
  if (found) return found
  const path = keyPath(state)
  privateDir(join(state, "web"))
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
  const scratch = besideIt(path, "drawn")
  writePrivate(scratch, String(privateKey.export({ type: "pkcs8", format: "pem" })))
  try {
    linkSync(scratch, path)
  } catch (error) {
    if (errorCode(error) !== "EEXIST") throw error
  } finally {
    rmSync(scratch, { force: true })
  }
  const kept = signingKey(state)
  if (!kept) throw new Error(`${path} could not be read back`)
  return kept
}

/** What a browser subscribes with (`applicationServerKey`). */
export const pushKey = (state: string): string => pointOf(drawnKey(state)).toString("base64url")

/** Keep a browser's subscription; false for one that is none. */
export function subscribePush(board: Database, given: Subscription, { label = "", who = "" } = {}): boolean {
  const { auth, endpoint, p256dh } = given
  const isWhole = Buffer.from(p256dh, "base64url").length === 65 && Buffer.from(auth, "base64url").length === 16
  if (!isWhole || URL.parse(endpoint)?.protocol !== "https:") return false
  const kept = { p256dh, auth, label: head(label, 120), who }
  board.write((orm) => {
    orm
      .insert(pushSubscriptions)
      .values({ endpoint, ...kept, created: stamp() })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: kept })
      .run()
  })
  return true
}

export function unsubscribePush(board: Database, endpoint: string): void {
  board.write((orm) => void orm.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)).run())
}

/** Every subscribed browser; none when they cannot be read. */
export function pushSubscribed(board: Database) {
  return quietly([], () =>
    board.read((orm) => orm.select().from(pushSubscriptions).orderBy(asc(pushSubscriptions.created)).all()),
  )
}
