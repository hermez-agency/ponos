/**
 * The console's half of « Connect GitHub »: the trip out, and the two ways back —
 * `web/github.py`. The credentials, and every word with GitHub, are the daemon's.
 *
 * What comes back from GitHub is two redirections, and neither carries the console's cookie:
 * it is `SameSite=Strict`, and that navigation started on github.com. The callback is checked
 * by its `state` instead, good for an hour and once; the installation's return writes nothing
 * and is not checked. Both lead back where the trip started, which the `state` says: one of
 * two pages of this console, so nothing there needs to be believed.
 */

import { html, redirect, Refusal } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { attribute as escaped } from "./pages.ts"
import { orWithout } from "./projects.ts"
import { saveSettings } from "./settings.ts"
import { leavingForGithub, unfinished } from "./setup.ts"

type Origin = "setup" | "settings"

/** Where the browser lands once GitHub is done with it, by where it started. */
const BACK: Readonly<Record<Origin, string>> = {
  setup: "/setup?step=github",
  settings: "/?view=console/settings/read/config/github-app",
}
const AGAIN: Readonly<Record<Origin, string>> = {
  setup: "the GitHub step of the first connection",
  settings: "Settings › GitHub › Connect GitHub",
}
/** Where a fine-grained token is revoked: the console only forgets it. */
const TOKENS = "https://github.com/settings/personal-access-tokens"
const MODE = "github_access.mode"

/** A return that says nothing, an installation changed from GitHub itself, goes where somebody still is. */
function originOf(console: PonosConsole, state: string): Origin {
  const [said] = state.split(".")
  if (said === "setup" || said === "settings") return said
  return unfinished(console) ? "setup" : "settings"
}

export async function githubStatus({ daemon }: PonosConsole) {
  const { apps, token } = await daemon.github()
  // « Add repositories » is pressed in the Settings, and comes back to them.
  return { apps: apps.map((app) => ({ ...app, install_url: `${app.install_url}?state=settings` })), token }
}

/** Check the token that was pasted; kept, it is also the way chosen: an App no longer comes first. */
export async function saveToken(console: PonosConsole, token: string) {
  const checked = await console.daemon.saveGithubToken(token)
  if (checked.saved) await saveSettings(console, { settings: { [MODE]: "token" } })
  return checked
}

/** Drop the token from this machine. GitHub still has it: the answer says where to revoke it. */
export async function forgetToken(console: PonosConsole) {
  await console.daemon.forgetGithubToken()
  if (console.config.github_access.mode === "token") await saveSettings(console, { settings: { [MODE]: "" } })
  return { forgotten: true, tokens_url: TOKENS }
}

/** What the page posts to GitHub, as a form: it is the person who creates the app, in their own browser. */
export function connect(console: PonosConsole, base: string, organisation: string, origin: Origin) {
  leavingForGithub(console, origin === "setup")
  return console.daemon.connectGithub({ console: base, organisation, origin })
}

/** GitHub's return with the app: on to where it is installed, or a page that says why not. */
export async function returned(console: PonosConsole, code: string, state: string): Promise<Response> {
  const origin = originOf(console, state)
  const back = BACK[origin]
  const refused = (why: string) => html(page("GitHub did not give the app", why, back), 502)
  try {
    const { error, expired, install_url: install } = await console.daemon.githubReturned(code, state)
    if (error) return refused(error)
    if (!expired) return redirect(303, `${install}?state=${origin}`)
    const why = `It was used already, or it is more than an hour old. Start again from the console: ${AGAIN[origin]}.`
    return html(page("This link has expired", why, back), 400)
  } catch (error) {
    // No daemon to ask: a browser is reading, and JSON is no page.
    if (error instanceof Refusal) return refused(error.message)
    throw error
  }
}

/**
 * The page the installation's return shows. It moves on by itself, so that the console is
 * opened by a navigation of its own origin, and the cookie goes with it.
 */
export async function installed(console: PonosConsole, action: string, state: string): Promise<Response> {
  // What it reaches is asked of GitHub when it is shown: without a daemon, nothing remembers it either.
  await orWithout(undefined, () => console.daemon.githubInstalled())
  const back = BACK[originOf(console, state)]
  const next = `${back}${back.includes("?") ? "&" : "?"}github=${encodeURIComponent(action || "install")}`
  return html(page("GitHub connected", "Back to the console…", next, true))
}

/** A page of its own, without the bundle: its link leads `to`, where it `moves` on by itself or stays to be read. */
function page(title: string, text: string, to: string, moves = false): string {
  const moving = moves ? `<meta http-equiv="refresh" content="0;url=${escaped(to)}">` : ""
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${escaped(title)}</title>${moving}` +
    "<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem}</style>" +
    `</head><body><h1>${escaped(title)}</h1><p>${escaped(text)}</p>` +
    `<p><a href="${escaped(to)}">Ponos</a></p></body></html>`
  )
}
