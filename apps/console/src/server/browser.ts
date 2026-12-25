/**
 * The Browser page: what Ponos's own browser keeps for each project, those running now, and
 * the one somebody drives from here to get past a second factor — the browser routes of
 * `web/routes.py`.
 */

import { readFileSync } from "node:fs"

import { trim } from "@ponos/core"
import { BrowserProfiles, liveBrowsers, liveScreen, profileSlug, sendToBrowser } from "@ponos/db"
import { z } from "zod"

import { decimal, NotThere, Refusal, textField } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { orWithout } from "./projects.ts"

/** What somebody does in the browser they watch. */
export const ACTION = z.object({
  action: textField(""),
  x: decimal(0),
  y: decimal(0),
  text: textField(""),
  key: textField(""),
  url: textField(""),
})

export async function browserView(console: PonosConsole) {
  const { daemon, state } = console
  const names = new Map(console.projects().map(({ name }) => [profileSlug(name), name]))
  // Only the daemon starts one, so only it can say why it could not.
  const own = await orWithout({ missing: "the daemon does not answer", install: [] }, () => daemon.browser())
  return {
    ...own,
    profiles: new BrowserProfiles(state).all().map((profile) => ({ ...profile, project: names.get(profile.slug) ?? "" })),
    live: liveBrowsers(state).map(({ at, id, person, project, ticket, title, url, waiting }) => {
      return { id, project, ticket, url, title, at, person: Boolean(person), waiting: waiting ?? "" }
    }),
  }
}

/** Forget all a project's browser kept: every site is signed out. */
export function resetBrowser(console: PonosConsole, project: string) {
  if (!trim(project)) throw new Refusal(400, "say which project's profile to reset")
  new BrowserProfiles(console.state).reset(project)
  return browserView(console)
}

export function openBrowser({ daemon }: PonosConsole, project: string, url: string) {
  if (!trim(project)) throw new Refusal(400, "say which project's profile to open")
  return daemon.openBrowser(project, url)
}

/** The last screen one wrote, never kept by a browser. */
export function browserScreen({ state }: PonosConsole, id: string): Response {
  const path = liveScreen(state, id)
  try {
    if (!path) throw new NotThere("no such browser")
    return new Response(readFileSync(path), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } })
  } catch {
    throw new NotThere("no such browser")
  }
}

export function actInBrowser({ state }: PonosConsole, id: string, action: z.output<typeof ACTION>): { ok: true } {
  sendToBrowser(state, id, action)
  return { ok: true }
}
