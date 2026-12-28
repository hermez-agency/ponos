/** Starting a session detached from this process, and saying where to follow it. */

import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { closeSync, rmSync } from "node:fs"
import { dirname, extname } from "node:path"

import { EFFORT_VARIABLE } from "@ponos/core"
import { resumedModel } from "@ponos/core/agent"
import { type Masking, openPrivate, privateDir } from "@ponos/db"

import { entryArguments } from "../entry.ts"
import { composeEnvironment, makeTmp, warnPinned } from "../leftovers.ts"
import { which } from "../shell.ts"
import { prepareQueue } from "../steering.ts"
import { type Asked, sessionCommand } from "./arguments.ts"
import { inheritable } from "./environment.ts"
import type { Handle } from "./handle.ts"
import { NotStarted } from "./outcome.ts"

export interface Launch extends Asked {
  prompt: string
  cwd: string
  log: string
  /** What its transcript, its steps and its answer are masked with, before anything reads them. */
  masking: Pick<Masking, "forms" | "scrub">
  /** Drawn here when it is not given. */
  session?: string
  timeoutMinutes?: number
  /** Added last: a key configured for the runner wins over one that happens to be in its shell. */
  environment?: Readonly<Record<string, string>>
  /** Whether messages may be sent to it while it runs: a ticket's work, which is what one corrects. */
  steerable?: boolean
}

export function newSession(): string {
  return randomUUID()
}

export function stderrPath(log: string): string {
  return `${log.slice(0, log.length - extname(log).length)}.err`
}

/** The model asked for, or what a conversation begun with another provider needs named. */
function modelNamed({ environment, fork, model = "", resume }: Launch, session: string, ours: NodeJS.ProcessEnv): string {
  if (model || !(resume || fork)) return model
  return resumedModel(fork?.session ?? session, { ...ours, ...environment })
}

export function launch(asked: Launch): Handle {
  const binary = which("claude")
  if (!binary) throw new NotStarted("claude not found in PATH")
  const { cwd, log, prompt, session = newSession(), timeoutMinutes = 30 } = asked
  const queue = asked.steerable ? prepareQueue(session) : ""
  const tmp = makeTmp(session)
  const ours = inheritable()
  // It would win over the `--effort` passed.
  if (asked.effort) delete ours[EFFORT_VARIABLE]
  warnPinned(cwd)
  privateDir(dirname(log))
  const [stderr, code] = [stderrPath(log), `${log}.code`]
  rmSync(code, { force: true })
  // Private from their first byte, and there for whoever follows before the tether opens them.
  for (const path of [log, stderr]) closeSync(openPrivate(path, "w"))
  const specification = {
    command: sessionCommand(binary, session, { ...asked, model: modelNamed(asked, session, ours) }, queue),
    cwd,
    log,
    stderr,
    code,
    environment: {
      ...ours,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      ...composeEnvironment(cwd),
      ...(tmp && { TMPDIR: tmp }),
      ...asked.environment,
    },
    prompt,
    forms: asked.masking.forms(),
  }
  const { NODE_OPTIONS: _, ...environment } = inheritable()
  const started = Date.now() / 1000
  // A session of its own, so that neither this process's end nor a signal sent to its group
  // reaches it — and a group of its own, to end it all by.
  const tether = spawn(process.execPath, entryArguments("tether/main", session), {
    cwd,
    env: environment,
    stdio: ["pipe", "ignore", "ignore"],
    detached: true,
  })
  tether.once("error", () => {}) // Told below, by the pid it does not have.
  tether.stdin.on("error", () => {}) // Killed before it read: its missing code says it.
  if (tether.pid === undefined) throw new NotStarted(`cannot start a session in ${cwd}`)
  tether.stdin.end(JSON.stringify(specification))
  tether.unref()
  return { session, pid: tether.pid, log, stderr, code, cwd, started, timeoutMinutes, tmp }
}
