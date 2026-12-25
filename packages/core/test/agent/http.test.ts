import { createServer } from "node:http"
import { type AddressInfo, createServer as listen, type Server } from "node:net"

import { expect, onTestFinished, test } from "vitest"

import { Http, type Sending, Unanswered } from "../../src/agent/http.ts"

const URL = "https://example.test/x"

const failure = (code: string, syscall = "", more = {}) =>
  new TypeError("fetch failed", { cause: Object.assign(new Error(`${syscall} ${code}`), { code, syscall, ...more }) })
const REFUSED = failure("ECONNREFUSED", "connect")
const CUT = failure("UND_ERR_SOCKET")

/** A service that answers, or fails, as the script says, one entry per request. */
function scripted(...script: (Response | Error)[]) {
  const [seen, pauses]: [Request[], number[]] = [[], []]
  const http = new Http({
    pause: (seconds) => {
      pauses.push(seconds)
      return Promise.resolve()
    },
    fetch: (request) => {
      seen.push(request)
      const next = script.shift()
      if (!next) throw new Error("asked once too many")
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    },
  })
  return { http, seen, pauses }
}

const status = (code: number, headers = {}) => new Response(null, { status: code, headers })

async function refusal(sending: Promise<unknown>): Promise<Unanswered> {
  const error = await sending.catch((thrown: unknown) => thrown)
  if (!(error instanceof Unanswered)) throw new Error("it was answered")
  return error
}

test("a read is asked again after a 5xx and after a silence", async () => {
  const { http, seen, pauses } = scripted(status(503), CUT, new Response("ok"))
  const answer = await http.send("get", URL)
  expect([answer.status, answer.body.toString()]).toEqual([200, "ok"])
  expect(pauses).toEqual([1.5, 3])
  const asked = seen.map(({ method, headers }) => `${method} as ${headers.get("user-agent")}`)
  expect(asked).toEqual(["GET as ponos", "GET as ponos", "GET as ponos"])
})

test.each([500, 502, 503, 504])("a POST answered %i is not sent twice: it may have been carried out", async (code) => {
  const { http, seen } = scripted(status(code))
  expect((await http.send("POST", URL, { body: "x" })).status).toBe(code)
  expect(seen).toHaveLength(1)
})

test.each(["PUT", "DELETE", "HEAD", "OPTIONS"])("a %s sets a value or reads one: sent again", async (method) => {
  const { http, seen } = scripted(status(502), status(200))
  expect((await http.send(method, URL)).status).toBe(200)
  expect(seen).toHaveLength(2)
})

test("a service says itself whether its POST only reads, and its GET does more", async () => {
  const reads = scripted(status(503), status(200))
  expect((await reads.http.send("POST", URL, { replayable: true })).status).toBe(200)
  const adds = scripted(status(503))
  expect((await adds.http.send("GET", URL, { replayable: false })).status).toBe(503)
})

test("another refusal is an answer, and asked once", async () => {
  for (const code of [400, 401, 404, 501]) {
    expect((await scripted(status(code)).http.send("GET", URL)).status).toBe(code)
  }
})

test("a 429 is waited out as it asks, whatever the method, and its body is sent whole again", async () => {
  const { http, seen, pauses } = scripted(status(429, { "Retry-After": "5" }), status(200))
  expect((await http.send("POST", URL, { body: "said" })).status).toBe(200)
  expect(pauses).toEqual([5])
  expect(await Promise.all(seen.map((request) => request.text()))).toEqual(["said", "said"])
})

test.each([
  ["3600", 60],
  ["0", 1.5],
  ["Wed, 21 Oct 2026 07:28:00 GMT", 1.5],
])("a Retry-After of %s is a pause of %d", async (asked, waited) => {
  const { http, pauses } = scripted(status(429, { "Retry-After": asked }), status(200))
  await http.send("GET", URL)
  expect(pauses).toEqual([waited])
})

test("what keeps failing comes back as its last answer", async () => {
  const { http, seen } = scripted(status(503), status(503), status(503), status(429))
  expect((await http.send("GET", URL)).status).toBe(429)
  expect(seen).toHaveLength(4)
})

test.each([
  ["nobody listening", REFUSED],
  ["no such name", failure("ENOTFOUND", "getaddrinfo")],
  ["a connection that never opened in time", failure("UND_ERR_CONNECT_TIMEOUT")],
  ["a certificate refused", failure("SELF_SIGNED_CERT_IN_CHAIN")],
  ["every address of the host refused", failure("ECONNREFUSED", "", { errors: [REFUSED.cause, REFUSED.cause] })],
])("%s: the service was never reached, so even a POST is sent again", async (_, error) => {
  expect((await scripted(error, status(200)).http.send("POST", URL)).status).toBe(200)
  const { http, pauses } = scripted(error, error)
  const given = await refusal(http.send("POST", URL, { attempts: 2 }))
  expect(given.offline).toBe(true)
  expect(given.message).toContain("gave up after 2 attempts")
  expect(pauses).toEqual([1.5])
})

test("a request cut on its way out was never whole: sent again, and the service was there", async () => {
  const cut = failure("EPIPE", "write")
  expect((await scripted(cut, status(200)).http.send("POST", URL)).status).toBe(200)
  expect((await refusal(scripted(cut).http.send("POST", URL, { attempts: 1 }))).offline).toBe(false)
})

test("a POST whose answer was cut is not sent again, and says it may have been applied", async () => {
  for (const error of [CUT, failure("ECONNRESET", "read"), failure("UND_ERR_HEADERS_TIMEOUT")]) {
    const { http, seen } = scripted(error)
    const given = await refusal(http.send("POST", URL))
    expect(given.message).toContain("not retried, it may have been applied")
    expect([given.offline, seen.length]).toEqual([false, 1])
  }
})

test("a malformed request is refused at once, and quotes neither its address nor its headers", async () => {
  const { http, seen } = scripted()
  const cases: [string, Sending][] = [
    ["ftp://secret.test", {}],
    ["bot-secret", {}],
    ["https://user:secret@example.test", {}],
    [URL, { headers: { Authorization: "Bearer secret\nx" } }],
    [URL, { headers: { Authorization: "Bearer secret—" } }],
  ]
  for (const [url, sending] of cases) {
    const given = await refusal(http.send("GET", url, sending))
    expect([given.message, given.stack, String(given.cause)].join()).not.toContain("secret")
  }
  expect(seen).toEqual([])
})

test("an answer says its kind, its reason and its JSON", async () => {
  const headers = { "Content-Type": "Application/JSON; charset=x" }
  const typed = await scripted(new Response("[1]", { headers })).http.send("GET", URL)
  expect([typed.kind, typed.reason, typed.json()]).toEqual(["application/json", "OK", [1]])
  const bare = await scripted(new Response(Buffer.from("not json"))).http.send("GET", URL)
  expect([bare.kind, bare.json()]).toEqual(["text/plain", undefined])
})

// -- against a real socket ---------------------------------------------------------

async function served(server: Server): Promise<string> {
  await new Promise<void>((ready) => {
    server.listen(0, "127.0.0.1", ready)
  })
  onTestFinished(() => {
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

const real = () => new Http({ pause: () => Promise.resolve() })

test("reading stops once past the limit", async () => {
  let left = false
  const server = createServer((_, answer) => {
    answer.write("x".repeat(100))
    const more = setInterval(() => answer.write("x".repeat(100)), 5)
    answer.once("close", () => {
      clearInterval(more)
      left = true
    })
  })
  const answer = await real().send("GET", await served(server), { limit: 150 })
  expect(answer.body.length).toBeGreaterThan(150)
  expect(answer.body.length).toBeLessThan(2000)
  await expect.poll(() => left).toBe(true)
})

test("an answer cut while it is read: a GET is asked again, a POST is not", async () => {
  let asked = 0
  const url = await served(
    createServer((_, answer) => {
      asked += 1
      answer.writeHead(200, { "Content-Length": "100" }).write("half")
      setTimeout(() => answer.destroy(), 5)
    }),
  )
  expect((await refusal(real().send("POST", url, { body: "x" }))).message).toContain("may have been applied")
  expect(asked).toBe(1)
  expect((await refusal(real().send("GET", url, { attempts: 3 }))).message).toContain("gave up after 3 attempts")
  expect(asked).toBe(4)
})

test("a service that says nothing is given up on; one that is slow but speaks is not", async () => {
  const mute = await served(createServer(() => {}))
  const given = await refusal(real().send("POST", mute, { timeout: 0.05 }))
  expect(given.message).toContain("no answer in 0.05s — not retried")
  const slow = await served(
    createServer((_, answer) => {
      let left = 6
      const more = setInterval(() => (left-- > 0 ? answer.write("x") : answer.end()), 20)
      answer.once("close", () => clearInterval(more))
    }),
  )
  expect((await real().send("POST", slow, { timeout: 0.1 })).body.toString()).toBe("xxxxxx")
})

test("a port nobody listens on is offline", async () => {
  const server = listen()
  const url = await served(server)
  await new Promise((closed) => {
    server.close(closed)
  })
  expect((await refusal(real().send("POST", url, { attempts: 1 }))).offline).toBe(true)
})
