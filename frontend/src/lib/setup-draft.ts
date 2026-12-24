import * as React from "react"

/* What was typed in a step of the first connection and not sent yet.
 *
 * Each step is drawn afresh when it is opened, and the trip to GitHub reloads
 * the page: what somebody had typed was gone. It is kept in `sessionStorage` —
 * this tab, until it is closed — and forgotten once it is sent. Never a
 * secret: a password, a key, a token or a code stays in the field it was typed
 * in, and `keeps` refuses the rest of what must not be written down.
 */

const PREFIX = "ponos-setup-draft-"

function read<T>(key: string, initial: T): T {
  try {
    const kept = sessionStorage.getItem(PREFIX + key)
    return kept === null ? initial : (JSON.parse(kept) as T)
  } catch {
    return initial
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === undefined) sessionStorage.removeItem(PREFIX + key)
    else sessionStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Storage switched off: the draft lasts as long as its step is on screen.
  }
}

/** A state kept for this tab: its value, how to change it, and how to forget
 * what was kept. Without a key, a plain state. */
export function useDraft<T>(
  key: string | null,
  initial: T,
  keeps: (value: T) => boolean = () => true
): [T, (value: T) => void, () => void] {
  const [value, setValue] = React.useState<T>(() => (key ? read(key, initial) : initial))
  const change = (next: T) => {
    setValue(next)
    if (key) write(key, keeps(next) ? next : undefined)
  }
  const forget = () => {
    if (key) write(key, undefined)
  }
  return [value, change, forget]
}
