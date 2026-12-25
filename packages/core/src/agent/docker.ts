/** Whether Docker is here and answers: the local CI needs it, and the settings page says so. */

import { execFile } from "node:child_process"

import { which } from "./which.ts"

export interface Docker {
  installed: boolean
  /** Whether its daemon answers. */
  running: boolean
  version: string
  error: string
}

/** The settings page is opened often, and a daemon just started should not wait for a restart. */
const CACHE_MS = 60_000

let asked: { at: number; found: Promise<Docker> } | null = null

/** Asked once a minute. */
export function docker({ fresh = false } = {}): Promise<Docker> {
  if (fresh || !asked || performance.now() - asked.at >= CACHE_MS) asked = { at: performance.now(), found: probe() }
  return asked.found
}

function probe(): Promise<Docker> {
  if (!which("docker")) return Promise.resolve({ installed: false, running: false, version: "", error: "" })
  return new Promise((answered) => {
    execFile("docker", ["info", "--format", "{{.ServerVersion}}"], { timeout: 10_000, killSignal: "SIGKILL" }, (failed, out, err) => {
      const version = out.trim()
      if (!failed && version) return answered({ installed: true, running: true, version, error: "" })
      const said = (err.trim() || version).split("\n").at(-1)?.trim()
      answered({ installed: true, running: false, version: "", error: said || (failed?.killed ? "it did not answer in 10 s" : `exit ${failed?.code ?? 0}`) })
    })
  })
}
