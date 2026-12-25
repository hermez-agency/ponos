/**
 * What the console asks of the daemon to be connected to GitHub: the App made in one trip
 * through the browser, a token pasted, and both forgotten — the half of `web/github.py` that
 * holds credentials or speaks to GitHub.
 *
 * The trips under way are kept in this process, as the Python keeps them in its console: one
 * the daemon was restarted during is refused as a link that expired.
 */

import { hostname } from "node:os"

import { Invalid } from "@ponos/core"
import { NotFound } from "@ponos/db"

import type { Ask } from "./control.ts"
import { GitHubAppError } from "./github/app.ts"
import { begin, convert, States } from "./github/manifest.ts"
import { GitHubTokenError } from "./github/token.ts"
import type { Runner } from "./runner.ts"

const said = (value: unknown) => String(value ?? "")

/** A token GitHub refuses, or that lacks a permission, is not kept: the one already there is left alone. */
async function keepToken({ access }: Runner, token: string) {
  try {
    const checked = await access.check(token)
    if (checked.ok) access.save(token)
    return { saved: checked.ok, ...checked }
  } catch (error) {
    throw error instanceof GitHubTokenError ? new Invalid(error.message) : error
  }
}

export function githubAsks(runner: () => Runner): Record<string, Ask> {
  const states = new States()
  return {
    github: async () => {
      const { access, apps } = runner()
      const [connected, token] = await Promise.all([apps.describe(), access.describe()])
      return { apps: connected, token }
    },
    "github/token": ({ token }) => keepToken(runner(), said(token)),
    "github/token/forget": () => {
      if (!runner().access.forget()) throw new NotFound("no token is kept here")
      return Promise.resolve({ forgotten: true })
    },
    "github/connect": ({ console, organisation, origin }) => {
      const [installation = ""] = hostname().split(".")
      const trip = { console: said(console), organisation: said(organisation), installation, origin: said(origin) }
      return Promise.resolve(begin(states, trip))
    },
    "github/disconnect": ({ slug }) => {
      const { apps } = runner()
      const app = apps.apps().find((one) => one.slug === slug)
      if (!app || !apps.forget(app.slug)) throw new NotFound(`no GitHub app ${said(slug)} is connected here`)
      return Promise.resolve({ forgotten: app.slug, settings_url: app.html_url.replace("/apps/", "/settings/apps/") })
    },
    // Three answers, and none of them a failure: the page that follows says each in its own words.
    "github/callback": async ({ code, state }) => {
      if (!states.take(said(state))) return { expired: true, error: "", install_url: "" }
      const { apps } = runner()
      try {
        const app = await convert(apps, said(code))
        apps.save(app)
        return { expired: false, error: "", install_url: apps.installUrl(app) }
      } catch (error) {
        if (!(error instanceof GitHubAppError)) throw error
        return { expired: false, error: error.message, install_url: "" }
      }
    },
    "github/installed": () => {
      runner().apps.reread()
      return Promise.resolve({})
    },
  }
}
