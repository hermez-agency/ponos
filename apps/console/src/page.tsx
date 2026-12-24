// First, before any resource is declared: the views need their router and
// their dialect in place by the time `createViewResource` runs.
import "./lib/resource-view"

import { Suspense, lazy, type ReactNode } from "react"

import App from "./App"
import { Guarded } from "./components/console/error-screen"
import { startServiceWorker } from "./lib/service-worker"

startServiceWorker()

/* The server marks the page `data-setup` when what it serves is the first
 * connection rather than the console — see `web/server.py`, `server/marks.ts`
 * and `setup.tsx`. */
const setup = Boolean(document.documentElement.dataset.setup)
/* And `data-missing` when the address is one the console does not have — see
 * `web/app.py` and `not-found.tsx`. */
const missing = document.documentElement.dataset.missing !== undefined

const NotFound = lazy(() =>
  import("./components/console/not-found").then((module) => ({ default: module.NotFound }))
)

/* A page seen once, kept out of the console's first load, which has a budget. */
const SetupApp = lazy(() =>
  import("./components/console/setup").then((module) => ({ default: module.SetupApp }))
)

/** Everything a browser draws: the console, `children`, or one of the two pages that come in its place. */
export function Page({ children }: { children: ReactNode }) {
  return (
    // Whatever the router does not hold: the two pages that have none, and what is drawn around it.
    <Guarded whole>
      {missing ? (
        <Suspense fallback={null}>
          <NotFound />
        </Suspense>
      ) : setup ? (
        <Suspense fallback={null}>
          <SetupApp />
        </Suspense>
      ) : (
        <App>{children}</App>
      )}
    </Guarded>
  )
}
