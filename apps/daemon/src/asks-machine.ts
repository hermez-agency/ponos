/**
 * What the console asks of the daemon about this machine: the room the runner takes on its
 * disk, Orca, a browser opened for somebody, a push to try a phone, and the skills the
 * projects' own repositories bring — `web/upkeep.py`, and the routes beside it.
 */

import { spawn } from "node:child_process"
import { closeSync } from "node:fs"
import { join } from "node:path"

import { Invalid } from "@ponos/core"
import { hostOf } from "@ponos/core/agent"
import { liveBrowsers, liveDir, NotFound, openPrivate, personId, privateDir, sendToBrowser, stamp } from "@ponos/db"

import { installCommand, missingChromium } from "./browser/chromium.ts"
import { placeSizes, tidiedAt, tidy, worktreeSizes } from "./cleanup.ts"
import { type Ask, NotNow } from "./control.ts"
import { entryArguments } from "./entry.ts"
import { chooseOrca, isDesktopLeased, orcaDetails } from "./orca.ts"
import { tryPhone } from "./push.ts"
import { diskMb } from "./resources.ts"
import type { Runner } from "./runner.ts"
import { quoted } from "./shell.ts"
import { skillsInRepository } from "./skills.ts"

/** In ms: weighing every worktree reads each of its files. */
const SIZES_HELD = 600_000
/** How many worktrees the page lists, the heaviest first. */
const WORKTREES_SHOWN = 20

interface Weighed {
  at: Date
  sizes: Awaited<ReturnType<typeof placeSizes>>
  worktrees: Awaited<ReturnType<typeof worktreeSizes>>
}

async function weighed(): Promise<Weighed> {
  const at = new Date()
  const worktrees = await worktreeSizes()
  const sizes = await placeSizes({ worktrees: worktrees.reduce((total, { size }) => total + size, 0) })
  return { at, sizes, worktrees }
}

/** The room the runner takes, and what keeps it in check. The free space is of now: only the sizes are held. */
function shownDisk({ config: { runner }, resources, state }: Runner, { at, sizes, worktrees }: Weighed) {
  const room = diskMb(state)
  const tidied = tidiedAt()
  return {
    sizes,
    worktrees: worktrees.slice(0, WORKTREES_SHOWN),
    free_mb: room?.free ?? null,
    disk_mb: room?.total ?? null,
    min_free_disk_mb: runner.min_free_disk_mb,
    short: resources.shortOfDisk(runner.min_free_disk_mb, state) !== null,
    stale_worktree_days: runner.stale_worktree_days,
    total: sizes.worktrees + sizes.logs + sizes.scratch,
    measured_at: stamp(at),
    tidied_at: tidied ? stamp(new Date(tidied)) : "",
    retention_days: runner.log_retention_days,
    logs_max_mb: runner.log_max_mb,
    clean_done_worktrees: runner.clean_done_worktrees,
  }
}

async function shownOrca() {
  const { service = "", startup = "", state } = await orcaDetails()
  return { state, service, startup, leased: state !== "unavailable" && isDesktopLeased() }
}

/**
 * Start a browser on a project's profile for somebody to drive from the console, and say its
 * id. What it signs in to stays in the profile: that is how a second factor, or a CAPTCHA the
 * browser never answers itself, is got past.
 */
function openBrowser({ config, state }: Runner, project: string, url: string): string {
  const lacking = missingChromium()
  if (lacking) throw new NotNow(lacking)
  if (!hostOf(url)) throw new Invalid("say which address to open")
  const id = personId(project)
  if (liveBrowsers(state).some((one) => one.id === id)) {
    sendToBrowser(state, id, { action: "goto", url })
    return id
  }
  const folder = privateDir(liveDir(state))
  const errors = openPrivate(join(folder, `${id}.log`), "a")
  try {
    const environment = {
      ...process.env,
      NODE_OPTIONS: "",
      PONOS_BROWSER_PROJECT: project,
      PONOS_BROWSER_TICKET: "",
      PONOS_BROWSER_SESSION: id,
      PONOS_BROWSER_HEADLESS: config.browser.headless ? "1" : "0",
      PONOS_BROWSER_LOGINS: "{}",
      PONOS_BROWSER_DOWNLOADS: folder,
    }
    const args = entryArguments("browser/main", "--person", url)
    const child = spawn(process.execPath, args, { detached: true, env: environment, stdio: ["ignore", "ignore", errors] })
    // One that could not start says it by never showing itself, as one that closed would.
    child.on("error", () => {})
    child.unref()
  } finally {
    closeSync(errors)
  }
  return id
}

interface Declared {
  id: string
  path: string
  github: string
}

/** Where each of those projects is cloned, and the skills its repository brings; one without a clone is left out. */
async function repositorySkills({ resolver }: Runner, projects: readonly Declared[]) {
  const found = await Promise.all(
    projects.map(async ({ github, id, path }) => {
      const root = await resolver.locate({ path, github, page: id })
      return root ? [{ project: id, root, skills: skillsInRepository(root) }] : []
    }),
  )
  return found.flat()
}

const said = (value: unknown) => String(value ?? "")

export function machineAsks(runner: () => Runner): Record<string, Ask> {
  let held: Weighed | undefined
  return {
    disk: async () => {
      if (!held || Date.now() - held.at.getTime() > SIZES_HELD) held = await weighed()
      return shownDisk(runner(), held)
    },
    "disk/clean": async () => {
      const tidied = await tidy(runner(), { now: true })
      held = await weighed()
      const { freed = 0, logs = 0, removed = [] } = tidied ?? {}
      return { removed: removed.length, logs, freed, ...shownDisk(runner(), held) }
    },
    orca: shownOrca,
    "orca/switch": async ({ on }) => {
      const failed = await chooseOrca(on === true)
      if (failed) throw new NotNow(failed)
      return shownOrca()
    },
    browser: () => Promise.resolve({ missing: missingChromium(), install: [installCommand().map(quoted).join(" ")] }),
    "browser/open": ({ project, url }) => Promise.resolve({ id: openBrowser(runner(), said(project), said(url)) }),
    "push/test": async ({ endpoint }) => {
      const { board, config, http, masking, state, voice } = runner()
      const desk = { board, state, http, mask: masking.mask, contact: config.web.email }
      const status = await tryPhone(desk, said(endpoint), voice)
      if (status === null) throw new NotFound("This browser is not subscribed")
      return { status }
    },
    "project/skills": async ({ projects }) => ({ found: await repositorySkills(runner(), (projects ?? []) as Declared[]) }),
  }
}
