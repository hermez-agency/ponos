/**
 * The two sessions a self-review waits for — `review.py`: the one that reads the branch, and
 * the ticket's own, picked up once on what was found.
 */

import { PLANNING_MODE, titleOf } from "@ponos/core"

import { type KeyDesk, withConsole } from "./execution/console-key.ts"
import { ownerOf, remoteUrl } from "./git/repository.ts"
import { reviewFix, reviewPrompt } from "./prompts/reminders.ts"
import { providerEnvironment } from "./provider.ts"
import type { OpenRun } from "./reports/desk.ts"
import type { ReviewDesk } from "./review.ts"
import { paid, type PaidDesk } from "./session/paid.ts"
import { relocate } from "./session/transcripts.ts"

export interface ReviewSessionsDesk extends PaidDesk, KeyDesk, Pick<ReviewDesk, "voice"> {
  /** What the pick-up does goes on being written in the ticket's run. */
  readonly journals: ReadonlyMap<string, OpenRun>
  /** What a session on a repository of that owner is given of GitHub. */
  githubEnvironment: (owner: string) => Promise<Record<string, string>>
}

export function reviewSessions(desk: ReviewSessionsDesk): Pick<ReviewDesk, "readBranch" | "pickUp" | "relocate"> {
  const { config, masking, voice } = desk
  const limits = { timeoutMinutes: config.runner.timeout_minutes, maxBudget: config.budget.per_ticket_usd }
  return {
    readBranch: ({ ticket, body, workdir }, reading) => {
      const { ci, effort, log, model } = reading
      const checked = ci.ran ? { ...ci, tail: masking.mask(ci.tail) } : ci
      return paid(desk, ticket.id, {
        ...limits,
        prompt: reviewPrompt({ title: titleOf(ticket), body }, { ...reading, ci: checked }),
        cwd: workdir,
        log,
        model,
        effort,
        // The guardrail rather than the prompt: a reader that can write is a second author.
        permissionMode: PLANNING_MODE,
        environment: providerEnvironment(config, model),
      })
    },
    pickUp: async ({ project, secrets, ticket, workdir, workers }, { effort, log, model, points, session }) => {
      const owner = project.path && !desk.dryRun ? ownerOf(await remoteUrl(workdir)) : ""
      const github = owner ? await desk.githubEnvironment(owner) : {}
      const run = desk.journals.get(ticket.id)?.run
      return withConsole(desk, { session, ticket }, { log }, ({ mcpConfig }) =>
        paid(desk, ticket.id, {
          ...limits,
          prompt: reviewFix(points, voice.instruction()),
          cwd: workdir,
          log,
          model,
          effort,
          session,
          resume: true,
          permissionMode: config.runner.permission_mode,
          environment: { ...secrets, ...providerEnvironment(config, model), ...github },
          workers,
          ...(mcpConfig && { mcpConfig }),
          onEvent: run && ((event) => run.event(event)),
        }),
      )
    },
    relocate: (session, folder) => {
      relocate(session, folder)
    },
  }
}
