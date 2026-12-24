import * as React from "react"
import { toast } from "sonner"

import { api, why } from "@/lib/api"
import { dismissKey, failing, forget } from "@/lib/health"
import { useT } from "@/lib/i18n"
import type { HealthCheck, HealthReport } from "@/lib/types"

/* The installation's health, shared by what draws it.
 *
 * The band over the dashboard (blocking checks) and the pill of the runner's
 * line (everything else) read the same report and the same hidden warnings:
 * a warning hidden from the pill's panel must leave the count at once, and one
 * request answers both. The store lives at module level and is fed while at
 * least one reader is mounted (the first asks the server, the stream's
 * `ponos:health` events keep it current).
 *
 * The warnings the user hid are kept with the browser, never a reason for the
 * page to fail. */

/* The warnings hidden in this browser: an object, each hidden warning's key
 * (its check and its message, see `dismissKey`) set to true. */
const DISMISSED_KEY = "ponos.health.dismissed"

type Snapshot = { report: HealthReport | null; checking: boolean; dismissed: Record<string, true> }

const readDismissed = (): Record<string, true> => {
  try {
    const read: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "{}")
    return read && typeof read === "object" && !Array.isArray(read) ? (read as Record<string, true>) : {}
  } catch {
    return {}
  }
}

let state: Snapshot = { report: null, checking: false, dismissed: readDismissed() }
const listeners = new Set<() => void>()
// The newest request wins: an answer that arrives after a later one is stale.
let asked = 0

function set(next: Partial<Snapshot>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function keep(next: Record<string, true>) {
  set({ dismissed: next })
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next))
  } catch {
    // Storage off: the choice lasts as long as the tab.
  }
}

function check(fresh = false) {
  const mine = ++asked
  set({ checking: true })
  api.health(fresh).then(
    (read) => mine === asked && set({ report: read, checking: false }),
    () => mine === asked && set({ checking: false })
  )
}

// An answer past its time is still the one given, and the check it started
// arrives on the stream. A reconnection replays older ones: the newest wins.
function onStream(event: Event) {
  const read = (event as CustomEvent<HealthReport>).detail
  const current = state.report
  if (!current || current.checked_at < read.checked_at) set({ report: read })
}

/** Test seam: forget everything, as a page load would. */
export function resetHealth() {
  asked++
  state = { report: null, checking: false, dismissed: readDismissed() }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    state = { ...state, dismissed: readDismissed() }
    window.addEventListener("ponos:health", onStream)
    check()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener("ponos:health", onStream)
  }
}

export function useHealth() {
  const t = useT()
  const { report, checking, dismissed } = React.useSyncExternalStore(subscribe, () => state)

  // What the server no longer says is forgotten, so the storage does not fill.
  React.useEffect(() => {
    if (!report) return
    const kept = forget(report.checks, dismissed)
    if (Object.keys(kept).length !== Object.keys(dismissed).length) keep(kept)
  }, [report, dismissed])

  const fix = React.useCallback(
    async (one: HealthCheck) => {
      if (!one.fix) return false
      try {
        const read = await api.fixHealth(one.fix.action, one.fix.target)
        asked++
        set({ report: read })
        toast.success(t("Done."))
      } catch (error) {
        toast.error(why(error))
        return false
      }
    },
    [t]
  )
  const hide = React.useCallback((one: HealthCheck) => keep({ ...state.dismissed, [dismissKey(one)]: true }), [])
  const restore = React.useCallback((one: HealthCheck) => {
    const { [dismissKey(one)]: _gone, ...rest } = state.dismissed
    keep(rest)
  }, [])
  const restoreAll = React.useCallback(() => keep({}), [])
  const recheck = React.useCallback(() => check(true), [])

  return { report, checking, dismissed, failing: report ? failing(report.checks) : [], fix, hide, restore, restoreAll, recheck }
}
