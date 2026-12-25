/**
 * The bell on a phone: Web Push, signed and encrypted here — the sending half of `push.py`.
 *
 * The browser's push service carries the message and cannot read it: it is sealed for that
 * browser alone (RFC 8291), and signed with the console's own key (VAPID, RFC 8292). No
 * account anywhere, and nothing sent until a browser subscribed.
 */

import { createCipheriv, createECDH, createHash, hkdfSync, randomBytes, sign } from "node:crypto"

import { head, type Voice } from "@ponos/core"
import { type Http, Unanswered } from "@ponos/core/agent"
import { type Bell, type Database, pointOf, pushSubscribed, signingKey, type Subscription, unsubscribePush } from "@ponos/db"

import { log } from "./log.ts"

/** Who a push service writes to about us, when the console was given no address. */
const SUBJECT = "https://the-ponos.app"
/** In seconds: a phone off since yesterday is told, one off for a week finds the console. */
const TTL = 86_400
const TOKEN_LASTS = 12 * 3600
/** The services refuse past 4096 bytes, encryption included. */
const LONGEST_BODY = 600

const derived = (secret: Uint8Array, salt: Uint8Array, info: Uint8Array | string, length: number): Buffer =>
  Buffer.from(hkdfSync("sha256", secret, salt, info, length))

/** One aes128gcm record for that browser. `salt` is a test's to choose. */
export function encrypt(payload: Uint8Array, { auth, p256dh }: Pick<Subscription, "p256dh" | "auth">, salt = randomBytes(16)): Buffer {
  const theirs = Buffer.from(p256dh, "base64url")
  const ephemeral = createECDH("prime256v1")
  const ours = ephemeral.generateKeys()
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours])
  const secret = derived(ephemeral.computeSecret(theirs), Buffer.from(auth, "base64url"), info, 32)
  const key = derived(secret, salt, "Content-Encoding: aes128gcm\0", 16)
  const nonce = derived(secret, salt, "Content-Encoding: nonce\0", 12)
  const cipher = createCipheriv("aes-128-gcm", key, nonce)
  const size = Buffer.alloc(5)
  size.writeUInt32BE(4096)
  size.writeUInt8(ours.length, 4)
  // One record, the last: its delimiter is 0x02, with no padding after it.
  return Buffer.concat([salt, size, ours, cipher.update(payload), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()])
}

const encoded = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url")

/** The VAPID header: a token for that service's origin, and the key that signed it. */
export function authorization(key: NonNullable<ReturnType<typeof signingKey>>, endpoint: string, subject = SUBJECT): string {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + TOKEN_LASTS, sub: subject }
  const signed = `${encoded({ typ: "JWT", alg: "ES256" })}.${encoded(claims)}`
  const signature = sign("sha256", Buffer.from(signed), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")
  return `vapid t=${signed}.${signature}, k=${pointOf(key).toString("base64url")}`
}

export interface PushDesk {
  board: Database
  state: string
  http: Pick<Http, "send">
  /** Sealed for the phone, and still nothing a vault gave a session. */
  mask: (text: string) => string
  /** The address of whoever runs the console, "" for none. */
  contact: string
}

interface Message {
  title: string
  body: string
  /** One waiting message per tag: a ticket's. */
  tag: string
  kind: string
  /** Where a tap opens the console. */
  url: string
}

/** Post one message to one browser: the push service's status, 0 without an answer. */
async function post(desk: PushDesk, subscription: Subscription, message: Message, urgent = false): Promise<number> {
  const { endpoint } = subscription
  const host = URL.parse(endpoint)?.host ?? "?"
  const key = signingKey(desk.state)
  if (!key) return 0
  const payload = JSON.stringify({ ...message, title: desk.mask(message.title), body: desk.mask(message.body) })
  const answer = await quietAbout(host, () =>
    desk.http.send("POST", endpoint, {
      headers: {
        Authorization: authorization(key, endpoint, desk.contact ? `mailto:${desk.contact}` : SUBJECT),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(TTL),
        Urgency: urgent ? "high" : "normal",
        // An id is not always of the alphabet a topic takes.
        Topic: createHash("sha256").update(message.tag).digest("hex").slice(0, 32),
      },
      body: new Uint8Array(encrypt(Buffer.from(payload), subscription)),
      timeout: 15,
      attempts: 2,
    }),
  )
  if (!answer) return 0
  const { status } = answer
  // Unsubscribed, or the phone was reset: the address is dead for good.
  if (status === 404 || status === 410) unsubscribePush(desk.board, endpoint)
  else if (status >= 400) log.warning(`push to ${host} refused: ${status} ${answer.body.toString().slice(0, 200)}`)
  return status
}

/** A phone that could not be told never fails a ticket. */
async function quietAbout<T>(host: string, sending: () => Promise<T>): Promise<T | null> {
  try {
    return await sending()
  } catch (error) {
    if (error instanceof Unanswered) log.warning(`push to ${host}: ${error.message}`)
    else log.error(`push to ${host}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
    return null
  }
}

/** Tell every subscribed browser what the bell just rang for: how many took it. */
export async function ringPhones(
  desk: PushDesk,
  { body, kind, ticket, title }: { kind: Bell; ticket: string; title: string; body: string },
): Promise<number> {
  const tab = kind === "review" ? "decide" : "discussion"
  const url = `/?view=console/tickets/read/${ticket}&tab=${tab}`
  const message = { title, body: head(body, LONGEST_BODY), tag: ticket, kind, url }
  const sent = pushSubscribed(desk.board).map((subscription) => post(desk, subscription, message, kind === "question"))
  return (await Promise.all(sent)).filter((status) => status >= 200 && status < 300).length
}

/** One push to the browser that asked, in the words of a real one; null when it never subscribed. */
export async function tryPhone(desk: PushDesk, endpoint: string, voice: Voice): Promise<number | null> {
  const subscription = pushSubscribed(desk.board).find((one) => one.endpoint === endpoint)
  if (!subscription) return null
  const said = { title: voice.say("push-test-title"), body: voice.say("push-test-body") }
  return post(desk, subscription, { ...said, tag: "ponos-test", kind: "test", url: "/" })
}
