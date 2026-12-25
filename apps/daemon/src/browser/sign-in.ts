/**
 * Signing in with a login of the vault, by its name — `browser_login`.
 *
 * **Only where it belongs**: an entry granted to the session's project, on its own site
 * (`sameSite`), checked on the address asked for and again on every page the browser lands
 * on. A redirection to somebody else's form is refused, and nothing is typed in it.
 *
 * **Never past a second factor**: a CAPTCHA or a one-time code is reported as it is, with a
 * screenshot, and a person finishes the sign-in on the same profile.
 */

import { mkdirSync } from "node:fs"
import { join } from "node:path"

import { hostOf, sameSite } from "@ponos/core/agent"
import { type SignIn, writePrivate } from "@ponos/db"

import type { Engine } from "./engine.ts"
import { FORM, type Form } from "./page-scripts.ts"

const SECOND_FACTOR =
  /two[- ]factor|2fa|two[- ]step|verification code|security code|authenticator|one[- ]time (?:code|password)|enter the code|code de v[ée]rification|double authentification|authentification [àa] deux|code de s[ée]curit[ée]|saisissez le code|entrez le code/i
const CAPTCHA = /captcha|are you a robot|not a robot|je ne suis pas un robot/i

/** How it ended, for the vault's journal, and what the model is told. */
export interface Ended {
  result: SignIn
  said: string
}

const refused = (said: string): Ended => ({ result: "login-refused", said: `refused: ${said}` })
const failed = (said: string): Ended => ({ result: "login-failed", said: `failed: ${said}` })
const connected = (said: string): Ended => ({ result: "login", said: `connected: ${said}` })

export async function signIn(engine: Engine, entry: string, url: string): Promise<Ended> {
  const { logins } = engine.told
  if (!Object.hasOwn(logins, entry)) {
    const names = Object.keys(logins).toSorted().join(", ") || "none"
    return refused(`'${entry}' is not a login granted to this project (granted: ${names}).`)
  }
  const site = logins[entry]
  if (!site) return failed(`the entry ${entry} has no site address. Somebody has to give it one in Context → Vault.`)
  const target = url || site
  if (!sameSite(target, site)) {
    return refused(`${hostOf(target)} is not the site of ${entry} (${hostOf(site)}). A login is only typed on its own site.`)
  }
  const [user, password] = [engine.value(`${entry}_USER`), engine.value(`${entry}_PASSWORD`)]
  if (!user || !password) return failed(`the vault does not give ${entry}'s user and password here.`)

  const page = await engine.page()
  const strayed = () => !sameSite(page.url(), site)
  const look = () => page.evaluate<Form>(FORM)
  await page.goto(target.includes("://") ? target : `https://${target}`, { waitUntil: "domcontentloaded" })
  await engine.settle()
  if (strayed()) return refused(`the sign-in page is on ${hostOf(page.url())}, not on ${hostOf(site)}: nothing was typed.`)
  let form = await look()
  if (form.captcha) return stopped(engine, "a CAPTCHA")
  if (!form.password && !form.user) return connected(`no sign-in form on ${await engine.where()} — already signed in.`)
  if (form.user) {
    const field = page.locator("[data-ponos-login=user]")
    await field.fill(user)
    if (!form.password) {
      // A form in two steps: the address first, the password on the next screen.
      await field.press("Enter")
      await engine.settle()
      if (strayed()) {
        return refused(`the next step is on ${hostOf(page.url())}, not on ${hostOf(site)}: the password was not typed.`)
      }
      form = await look()
      if (form.captcha) return stopped(engine, "a CAPTCHA")
      if (!form.password) return failed(`no password field after the user on ${await engine.where()}.`)
    }
  }
  const field = page.locator("[data-ponos-login=password]")
  await field.fill(password)
  await field.press("Enter")
  await engine.settle()
  await page.waitForLoadState("domcontentloaded").catch(() => {})
  const after = await look()
  const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 5000)
  if (after.captcha || (after.password && CAPTCHA.test(text))) return stopped(engine, "a CAPTCHA")
  if (after.otp || (!after.password && SECOND_FACTOR.test(text))) return stopped(engine, "a second factor")
  if (after.password) {
    return failed(`the site did not let the login in — ${(await engine.masked(after.errors)) || "the form is still there"}.`)
  }
  return connected(`now on ${await engine.where()}.`)
}

async function stopped(engine: Engine, what: string): Promise<Ended> {
  engine.waiting = what
  const target = join(engine.told.downloads, "ponos-browser-sign-in.png")
  let shot = ""
  try {
    mkdirSync(engine.told.downloads, { recursive: true })
    writePrivate(target, await engine.screenshot())
    shot = ` A screenshot is at ${target}.`
  } catch {
    // The words are what the session stops on.
  }
  return {
    result: "login-second-factor",
    said:
      `second factor requested: the site asks for ${what}, which Ponos's browser never ` +
      `answers.${shot} Stop here and end blocked (CATEGORY: manual): ask the person to ` +
      "finish signing in from the console — the project's settings, Browser, Sign in " +
      "here — and to answer « done »; the session it opens stays in the project's profile.",
  }
}
