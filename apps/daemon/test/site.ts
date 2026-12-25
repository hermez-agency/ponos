/** A site to sign in to, on this machine: a form, a second factor, a CAPTCHA, a page behind them. */

import { randomUUID } from "node:crypto"
import { createServer, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { existsSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { onTestFinished, vi } from "vitest"

import { missingChromium } from "../src/browser/chromium.ts"
import type { Machine } from "./support.ts"

export const USER = "ada@hermez.test"
export const PASSWORD = "correct-horse-battery-staple-42"
export const CODE = "123456"

/** Where this machine keeps Playwright's Chromium: read before a case takes its home away. */
const DOWNLOADED = process.env["PLAYWRIGHT_BROWSERS_PATH"] ?? join(process.env["XDG_CACHE_HOME"] || join(homedir(), ".cache"), "ms-playwright")

/** Why no real browser can be started here; "" when one can. */
export const noChromium = missingChromium()

/** Playwright's Chromium in reach of the case's machine, which has a home of its own. */
export const withChromium = () => vi.stubEnv("PLAYWRIGHT_BROWSERS_PATH", DOWNLOADED)

const field = (label: string, name: string, more = "") => `<label>${label} <input name="${name}" ${more}></label>`
const SIGN_IN = field("E-mail", "email", 'type="email" autocomplete="username"') + field("Mot de passe", "password", 'type="password"')
const page = (title: string, body: string) => `<html><head><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`
const form = (action: string, fields: string) => `<form method="post" action="${action}">${fields}<button>Entrer</button></form>`

const go = (answer: ServerResponse, where: string, cookie = "") =>
  answer.writeHead(302, { Location: where, ...(cookie && { "Set-Cookie": `sid=${cookie}; Path=/; HttpOnly` }) }).end()

export async function site(): Promise<string> {
  const sessions = new Set<string>()
  const enter = (answer: ServerResponse) => {
    const id = randomUUID()
    sessions.add(`sid=${id}`)
    go(answer, "/private", id)
  }
  const server = createServer((asked, answer) => {
    const path = (asked.url ?? "/").split("?")[0] ?? "/"
    const say = (html: string) => answer.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html)
    if (asked.method === "POST") {
      let sent = ""
      asked.on("data", (more) => {
        sent += String(more)
      })
      asked.on("end", () => {
        const given = new URLSearchParams(sent)
        if (path === "/code") return given.get("code") === CODE ? enter(answer) : go(answer, "/code")
        if (path === "/two-steps") return say(page("Connexion", form("/login", field("E-mail", "email", 'type="hidden" value="' + given.get("email") + '"') + field("Mot de passe", "password", 'type="password"'))))
        if (given.get("email") !== USER || given.get("password") !== PASSWORD) {
          return say(page("Connexion", '<p role="alert">Identifiants incorrects</p>' + form(path, SIGN_IN)))
        }
        return path === "/otp-login" ? go(answer, "/code") : enter(answer)
      })
      return
    }
    if (path === "/login" || path === "/otp-login") return say(page("Connexion", form(path, SIGN_IN)))
    if (path === "/two-steps") return say(page("Connexion", form(path, field("E-mail", "email", 'type="email"'))))
    if (path === "/captcha-login") return say(page("Connexion", '<div class="g-recaptcha" data-sitekey="x"></div>' + form("/login", SIGN_IN)))
    if (path === "/code") return say(page("Double authentification", form("/code", field("Code de vérification", "code", 'autocomplete="one-time-code"'))))
    if (path === "/elsewhere") return go(answer, `http://localhost:${(server.address() as AddressInfo).port}/login`)
    if (!path.startsWith("/private")) return say(page("Accueil", ""))
    if (!(asked.headers.cookie ?? "").split("; ").some((one) => sessions.has(one))) return go(answer, "/login")
    return say(page("Espace privé", `<p>Projets : alpha, beta</p><p>Page ${path}</p><p>Connecté en tant que ${USER}</p>`))
  })
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))
  onTestFinished(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** Every file under the machine's root a value may have been written in. */
export function written(on: Machine): string[] {
  const files = readdirSync(on.root, { recursive: true, withFileTypes: true }).filter((one) => one.isFile())
  return files.map((one) => join(one.parentPath, one.name)).filter((path) => existsSync(path))
}
