import type * as React from "react"
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router"
import { render } from "@testing-library/react"

// The bar of a list's filters scrolls, and asks jsdom for animations it does not know. Here rather than in
// `setup.ts`: a dialog that finds them waits for them before it closes, and the others' tests count on it closing at once.
Element.prototype.getAnimations ??= () => []

/** Draws `children` inside a router of its own, at an address: react-resource-view reads it, even for a list that has none. */
export function renderRouted(children: React.ReactNode, address = "/") {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => children }),
    history: createMemoryHistory({ initialEntries: [address] }),
  })
  return render(<RouterProvider router={router as never} />)
}
