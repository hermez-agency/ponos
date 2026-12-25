import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto"
import { statSync } from "node:fs"
import { join } from "node:path"

import { Http } from "@ponos/core/agent"
import { bellOf, pushKey, pushSubscribed, ringBell, subscribePush } from "@ponos/db"
import { expect, test } from "vitest"

import { ringPhones } from "../src/push.ts"
import { board, machine } from "./support.ts"

const ENDPOINT = "https://push.example.test/send/abc"

const derived = (secret: Uint8Array, salt: Uint8Array, info: Uint8Array | string, size: number) =>
  Buffer.from(hkdfSync("sha256", secret, salt, info, size))
const mask = (text: string) => text.replaceAll("s3cret", "••••")

/** What a browser holds of its subscription, and how it opens what it is sent (RFC 8291). */
function browser(endpoint = ENDPOINT) {
  const key = createECDH("prime256v1")
  const [point, auth] = [key.generateKeys(), randomBytes(16)]
  const open = (body: Buffer): unknown => {
    const [salt, theirs, sealed] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)]
    expect([body.readUInt32BE(16), body[20]]).toEqual([4096, 65])
    const secret = derived(key.computeSecret(theirs), auth, Buffer.concat([Buffer.from("WebPush: info\0"), point, theirs]), 32)
    const cipher = createDecipheriv(
      "aes-128-gcm",
      derived(secret, salt, "Content-Encoding: aes128gcm\0", 16),
      derived(secret, salt, "Content-Encoding: nonce\0", 12),
    )
    cipher.setAuthTag(sealed.subarray(-16))
    const plain = Buffer.concat([cipher.update(sealed.subarray(0, -16)), cipher.final()])
    expect(plain.at(-1)).toBe(2)
    return JSON.parse(plain.subarray(0, -1).toString())
  }
  return { open, subscription: { endpoint, p256dh: point.toString("base64url"), auth: auth.toString("base64url") } }
}

/** The claims of a VAPID header, once its signature checks against the key it names. */
function verified(header: string, expected: string): Record<string, unknown> {
  const [, token = "", key = ""] = /^vapid t=(.*), k=(.*)$/.exec(header) ?? []
  const [head = "", claims = "", signature = ""] = token.split(".")
  expect(key).toBe(expected)
  const point = Buffer.from(key, "base64url")
  const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((one) => one.toString("base64url"))
  const jwk = createPublicKey({ key: { kty: "EC", crv: "P-256", x: x ?? "", y: y ?? "" }, format: "jwk" })
  const signed = { key: jwk, dsaEncoding: "ieee-p1363" } as const
  expect(verify("sha256", Buffer.from(`${head}.${claims}`), signed, Buffer.from(signature, "base64url"))).toBe(true)
  return JSON.parse(Buffer.from(claims, "base64url").toString())
}

function service(status: () => number) {
  const on = machine()
  const sent: { headers: Headers; body: Buffer }[] = []
  const http = new Http({
    fetch: async (request) => {
      sent.push({ headers: request.headers, body: Buffer.from(await request.arrayBuffer()) })
      return new Response(null, { status: status() })
    },
  })
  const held = board(on)
  return { sent, state: on.state, board: held, desk: { board: held, state: on.state, http, mask, contact: "a@b.c" } }
}

test("a bell reaches a subscribed phone sealed, signed, and opening the decision", async () => {
  const { board: held, desk, sent, state } = service(() => 201)
  const question = { kind: "question", ticket: "t1", title: "Blocked · Le header", body: "Which s3cret?" } as const
  expect(await ringPhones(desk, question)).toBe(0)
  const key = pushKey(state)
  expect([Buffer.from(key, "base64url").length, pushKey(state)]).toEqual([65, key])
  expect(statSync(join(state, "web", "vapid.pem")).mode & 0o077).toBe(0)
  const phone = browser()
  for (let time = 0; time < 2; time += 1) expect(subscribePush(held, phone.subscription, { label: "Android" })).toBe(true)
  expect(pushSubscribed(held)).toMatchObject([{ label: "Android" }])
  expect(await ringPhones(desk, question)).toBe(1)
  expect(await ringPhones(desk, { ...question, kind: "review", ticket: "t2" })).toBe(1)
  const [first, second] = sent
  if (!first || !second) throw new Error("two were sent")
  expect(first.headers.get("content-encoding")).toBe("aes128gcm")
  expect([first, second].map(({ headers }) => headers.get("urgency"))).toEqual(["high", "normal"])
  expect(first.headers.get("topic")).toMatch(/^[0-9a-f]{32}$/)
  expect(verified(first.headers.get("authorization") ?? "", key)).toMatchObject({ aud: "https://push.example.test", sub: "mailto:a@b.c" })
  expect(phone.open(first.body)).toEqual({
    title: "Blocked · Le header",
    body: "Which ••••?",
    tag: "t1",
    kind: "question",
    url: "/?view=console/tickets/read/t1&tab=discussion",
  })
  expect(phone.open(second.body)).toMatchObject({ url: "/?view=console/tickets/read/t2&tab=decide" })
  expect(() => browser().open(first.body)).toThrow()
})

test("a subscription the service forgot is dropped, one it refuses is kept, and a bad one never is", async () => {
  let status = 500
  const { board: held, desk, state } = service(() => status)
  pushKey(state)
  const { subscription } = browser()
  expect(subscribePush(held, { ...subscription, endpoint: "http://plain.test" })).toBe(false)
  expect(subscribePush(held, { ...subscription, auth: "short" })).toBe(false)
  expect(subscribePush(held, subscription)).toBe(true)
  const ring = () => ringPhones(desk, { kind: "failed", ticket: "t", title: "", body: "" })
  expect([await ring(), pushSubscribed(held).length]).toEqual([0, 1])
  status = 410
  expect([await ring(), pushSubscribed(held).length]).toEqual([0, 0])
})

test("only what needs somebody rings, and a ticket already waiting unread does not ring twice", () => {
  const moments = [["review"], ["failed"], ["blocked"], ["blocked", "merge.checks-failed"], ["blocked", "access.credentials"], ["done"], ["merged"]] as const
  expect(moments.map(([verdict, code]) => bellOf(verdict, code))).toEqual(["review", "failed", "question", "ci", expect.any(String), "", ""])
  const held = board(machine())
  expect([ringBell(held, "review", "t", "T"), ringBell(held, "review", "t", "T"), ringBell(held, "ci", "t", "T")]).toEqual([true, false, true])
})
