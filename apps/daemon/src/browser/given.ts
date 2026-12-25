/**
 * The browser a ticket's session is started with, and what it is told of it — `_browser` and
 * `_browser_prompt` of `execution.py`.
 *
 * The profiles its ticket was given replace everything else. Otherwise an external ticket
 * acts in Ponos's own browser, unless the ticket, its project or `[browser]` say Claude in
 * Chrome — and in Claude in Chrome anyway, said once, where Playwright's Chromium is missing.
 */

import { actsInBrowser, BROWSER_SERVER, firstLine, kindOf, namedBrowser } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import type { BrowserHolds, ProjectSettings, Vault } from "@ponos/db"

import { entryArguments } from "../entry.ts"
import type { Browsing, RunningJob } from "../execution/desk.ts"
import { beside } from "../execution/given.ts"
import { heldBrowser, heldProfiles, unheldProfiles } from "../prompts/held.ts"
import { described, profileServers, type StdioServer, writeServers } from "./profiles.ts"

export interface BrowserDesk {
  readonly config: Config
  readonly dryRun: boolean
  readonly container: boolean
  readonly state: string
  readonly settings: Pick<ProjectSettings, "browser">
  readonly vault: Pick<Vault, "logins">
  readonly holds: BrowserHolds
  /** Why Ponos's own browser cannot start here, "" when it can. */
  browserMissing: () => string
  say: (message: string) => void
}

type Told = Pick<RunningJob, "body" | "kind" | "project" | "session" | "ticket" | "workdir">

export function browsing(desk: BrowserDesk, job: Told, log: string): Browsing {
  const { config, container, dryRun, holds, settings } = desk
  if (dryRun) return { told: "" }
  const { browsers } = config
  const declared = Object.values(browsers.profiles)
  const file = beside(log, ".mcp.json")
  const given = declared.length > 0 ? described(browsers, holds.heldBy(job.ticket.id)) : []
  if (given.length > 0) {
    const names = given.map(({ name }) => name)
    for (const name of names) holds.makeShortTmp(name)
    const others = declared.filter(({ name }) => !names.includes(name))
    return {
      told: heldProfiles(given, others),
      chrome: false,
      mcpConfig: writeServers(file, profileServers(browsers, names, holds)),
    }
  }
  const elsewhere = container ? "" : namedBrowser(job.body)
  // Several, and the ticket names none: not the runner's to choose.
  const unheld = declared.length > 0 && actsInBrowser(job.kind || kindOf(job.ticket.kind)) && !elsewhere ? unheldProfiles(declared, container) : ""
  const chosen = namedBrowser(job.body) || settings.browser(job.project.page_id) || config.browser.default
  if (job.kind !== "external" || chosen !== "ponos") return { told: unheld }
  const lacking = desk.browserMissing()
  if (lacking) {
    desk.say(
      container
        ? "    ! no browser for this ticket: it was given no profile (ponos doctor)"
        : `    ! Ponos's browser: ${lacking} — Claude in Chrome instead (ponos doctor)`,
    )
    return { told: unheld }
  }
  const logins = loginsOf(desk, job.project.name)
  return {
    told: [heldBrowser(logins), unheld].filter(Boolean).join("\n\n"),
    chrome: false,
    mcpConfig: writeServers(file, { [BROWSER_SERVER]: ownBrowser(desk, job, logins) }),
  }
}

/** The logins its project was granted; a vault that cannot be read costs it those, and nothing else. */
function loginsOf({ say, vault }: BrowserDesk, project: string): Record<string, string> {
  try {
    return vault.logins(project)
  } catch (error) {
    if (!(error instanceof Error)) throw error
    say(`    ! the vault of Ponos cannot be read: ${firstLine(error)}`)
    return {}
  }
}

/** `ponos-browser`, told whose it is by its environment: never a value of the vault. */
function ownBrowser({ config, state }: BrowserDesk, job: Told, logins: Readonly<Record<string, string>>): StdioServer {
  return {
    type: "stdio",
    command: process.execPath,
    args: entryArguments("browser/main"),
    env: {
      // A project's own, meant for its scripts, would be loaded in here.
      NODE_OPTIONS: "",
      PONOS_BROWSER_PROJECT: job.project.name,
      PONOS_BROWSER_TICKET: job.ticket.id,
      PONOS_BROWSER_SESSION: job.session,
      PONOS_BROWSER_HEADLESS: config.browser.headless ? "1" : "0",
      PONOS_BROWSER_LOGINS: JSON.stringify(logins),
      PONOS_BROWSER_DOWNLOADS: job.workdir,
      XDG_STATE_HOME: state.replace(/\/ponos$/, ""),
    },
  }
}
