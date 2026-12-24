/* The entry of the build Python serves (`frontend/`). The TypeScript console
 * comes in by Start's own, and draws the same `Page` in its router. */
import { StrictMode } from "react"
import { RouterProvider } from "@tanstack/react-router"
import { createRoot } from "react-dom/client"

import { Page } from "./page"
import { Console } from "./App"
import "./index.css"
import { consoleRouter } from "./lib/router"

const router = consoleRouter(Console)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page>
      <RouterProvider router={router} />
    </Page>
  </StrictMode>
)
