import * as React from "react"

import type { StepKey } from "@/lib/setup"

/** Where a step leads: the same three ways out, at the same place, on every step. */
export interface Nav {
  step: StepKey
  /** The step before, or null on the first. */
  back: (() => void) | null
  next: () => void
  /** Somebody walked here, rather than opened the page here: the title takes the focus. */
  walked: boolean
}

export const NavContext = React.createContext<Nav>({
  step: "language",
  back: null,
  next: () => undefined,
  walked: false,
})

export const useNav = (): Nav => React.useContext(NavContext)
