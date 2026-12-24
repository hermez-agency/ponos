import { generateKeyPairSync } from "node:crypto"
import { join } from "node:path"

import { installation } from "@ponos/core/agent"
import { Vault } from "@ponos/db"

import { type App, GitHubApps } from "../src/github/app.ts"
import { GitHubAccess } from "../src/github/token.ts"
import { Http } from "../src/http.ts"
import type { Machine } from "./support.ts"

/** The key of an app GitHub never made. */
export const KEYS = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
})

export const APP: App = {
  id: 42,
  slug: "ponos-laptop",
  name: "Ponos — laptop",
  owner: "hermez",
  pem: KEYS.privateKey,
  client_id: "Iv1.abc",
  client_secret: "shh-client",
  webhook_secret: "hook-secret",
  html_url: "https://github.com/apps/ponos-laptop",
}

interface Asked {
  method: string
  path: string
  bearer: string
}

type Reply = [status: number, json?: unknown, headers?: Record<string, string>]

const API = "https://api.github.com"

/** GitHub, as a case answers it. */
export function gitHubApi(answer: (asked: Asked) => Reply) {
  const calls: Asked[] = []
  const http = new Http({
    pause: () => Promise.resolve(),
    fetch: (request) => {
      if (!request.url.startsWith(API)) throw new Error(`not GitHub's API: ${request.url}`)
      const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "")
      const asked = { method: request.method, path: request.url.slice(API.length), bearer }
      calls.push(asked)
      const [status, json = {}, headers = {}] = answer(asked)
      return Promise.resolve(new Response(JSON.stringify(json), { status, headers }))
    },
  })
  return { http, calls }
}

/** An app installed on `hermez`, whose tokens lapse when told. */
export function installed({ expires = "2099-01-01T00:00:00Z", selection = "all" } = {}) {
  let minted = 0
  return gitHubApi(({ path }) => {
    if (path.startsWith("/app/installations?")) {
      return [200, [{ id: 7, account: { login: "Hermez" }, repository_selection: selection }]]
    }
    if (path === "/app/installations/7/access_tokens") {
      return [201, { token: `ghs_token${minted++}`, expires_at: expires }]
    }
    if (path.startsWith("/installation/repositories")) return [200, { repositories: [{ full_name: "hermez/site" }] }]
    if (path === "/users/ponos-laptop%5Bbot%5D") return [200, { id: 99 }]
    return [404, { message: "Not Found" }]
  })
}

/** The vault of the case's own machine: its key in a file, no keyring in reach. */
export function vaultOf({ root, state, bin }: Machine): Vault {
  const nothing = { usable: () => false, read: () => null, write: () => false, clear: () => {} }
  return new Vault({ state, config: join(root, "config", "ponos"), environment: { PATH: bin }, keyring: nothing })
}

/** Everything that reaches GitHub on that machine, against a GitHub of the case's own. */
export function reaching(on: Machine, { http, now }: { http: Http; now?: () => number }) {
  const vault = vaultOf(on)
  const clock = now && { now }
  const apps = new GitHubApps({ vault, http, ...clock })
  return { vault, apps, access: new GitHubAccess({ apps, vault, http, machine: installation(), ...clock }) }
}
