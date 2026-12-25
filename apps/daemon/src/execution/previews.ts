/** A ticket's pages before and after, taken before the push and shown on its pull request — `execution.py`. */

import { rmSync } from "node:fs"
import { join } from "node:path"

import { bare, shortId } from "@ponos/core"
import { previewsDir, previewShots, stateDir, writePreviewPages } from "@ponos/db"

import { pushPictures } from "../git/push.ts"
import { addBaseWorktree, removeWorktree } from "../git/worktrees.ts"
import { commentPullRequest } from "../github/pull-requests.ts"
import { log as journal } from "../log.ts"
import { shoot, type Taken } from "../previews.ts"
import { planSetup, runSetup } from "../setup.ts"
import type { ExecutionDesk, RunningJob } from "./desk.ts"
import { beside } from "./given.ts"
import { logOf } from "./session.ts"

/**
 * Photograph the project's pages on the branch and on its base, when the project asks for it:
 * whether pairs were kept. Never a failure: a pass that cannot be taken is a line on the
 * ticket, and the work goes to review without pictures.
 */
export async function takePreviews(desk: ExecutionDesk, job: RunningJob): Promise<boolean> {
  const { dryRun, say, settings, voice } = desk
  const { project, ticket } = job
  const setting = settings.preview(project.page_id)
  if (!setting.command || !setting.url || dryRun || !project.path) return false
  const folder = previewsDir(stateDir(), ticket.id)
  // One pass replaces another.
  rmSync(folder, { recursive: true, force: true })
  say(`    · captures: ${setting.command} (${setting.pages.length} page(s))`)
  let taken: Taken & { pairs: number }
  try {
    writePreviewPages(folder, setting.pages)
    taken = await bothSides(desk, job, project.path, folder)
  } catch (error) {
    if (!(error instanceof Error)) throw error
    journal.warning(`captures failed: ${error.stack ?? error.message}`)
    taken = { files: [], skipped: error.message, pairs: 0 }
  }
  if (taken.pairs > 0) {
    say(`    · captures: ${taken.pairs} before/after pair(s) — ${folder}`)
    return true
  }
  rmSync(folder, { recursive: true, force: true })
  say(`    ! captures not taken: ${taken.skipped}`)
  job.notes.push(voice.say("previews-skipped", { reason: taken.skipped }))
  return false
}

async function bothSides(
  { config, settings }: ExecutionDesk,
  job: RunningJob,
  repository: string,
  folder: string,
): Promise<Taken & { pairs: number }> {
  const { base, project, secrets, workdir } = job
  const log = beside(logOf(job), ".preview.log")
  const setting = settings.preview(project.page_id)
  const after = await shoot(setting, { workdir, folder, side: "after", log, secrets })
  if (after.skipped) return { ...after, pairs: 0 }
  const before = `${workdir}-base`
  try {
    const refused = await addBaseWorktree(repository, before, base)
    if (refused) return { files: [], skipped: refused, pairs: 0 }
    const plan = planSetup(settings.setup(project.page_id), before)
    if (plan) {
      const minutes = config.runner.setup_timeout_minutes
      const ran = await runSetup(plan, { workdir: before, log: beside(logOf(job), ".preview.base-setup.log"), minutes, secrets })
      if (!ran.ok) return { files: [], skipped: "the setup command failed on the base", pairs: 0 }
    }
    const taken = await shoot(setting, { workdir: before, folder, side: "before", log, secrets })
    return { ...taken, pairs: Math.min(taken.files.length, after.files.length) }
  } finally {
    await removeWorktree(repository, before)
  }
}

/**
 * The captures in a comment of the pull request. Shown from a commit beside the branch, which
 * any reader of the repository can see; when it cannot be pushed, from the console, which only
 * its owner can.
 */
export async function attachPreviews(desk: ExecutionDesk, job: RunningJob, pullRequest: string): Promise<void> {
  const { config, github, voice } = desk
  const { notes, ticket, workdir } = job
  const shots = previewShots(stateDir(), ticket.id)
  const folder = previewsDir(stateDir(), ticket.id)
  const files = shots.map(({ file }) => join(folder, file))
  const commit = await pushPictures(github, workdir, `previews/${shortId(ticket.id)}`, files)
  const [repository = ""] = pullRequest.split("/pull/")
  const console = config.web.url.replace(/\/+$/, "")
  const link = (file: string): string => {
    if (commit && repository.startsWith("https://github.com/")) return `${repository}/blob/${commit}/${file}?raw=true`
    return console && `${console}/api/tickets/${bare(ticket.id)}/previews/${file}`
  }
  if (await commentPullRequest(github, pullRequest, voice.previewsComment(shots, link))) return
  notes.push(voice.say("previews-not-posted"))
}
