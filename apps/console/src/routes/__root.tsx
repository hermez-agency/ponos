import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router"

import favicon from "../../../../mascot/favicon.svg?url&no-inline"
import { ConsolePage } from "../drawn.tsx"
import styles from "../index.css?url"

/* Before the first paint, or the console flashes white on the way to dark. Dark is the
 * default, and what a browser with storage switched off gets. */
const THEME = `try{document.documentElement.classList.toggle("dark",localStorage.getItem("ponos-theme")!=="light")}catch(e){}`

export const Route = createRootRoute({
  ssr: false,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "referrer", content: "no-referrer" },
      { title: "Ponos" },
      { name: "theme-color", content: "#05070d" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: favicon },
      // Installable as an app. `use-credentials`: the console is behind a cookie, and a
      // manifest is fetched without it unless the page says otherwise.
      { rel: "manifest", href: "/static/manifest.webmanifest", crossOrigin: "use-credentials" },
      { rel: "apple-touch-icon", href: "/static/pwa/apple-touch-icon.png" },
      { rel: "stylesheet", href: styles },
    ],
    scripts: [{ children: THEME }],
  }),
  shellComponent: Shell,
  // One page for every address, drawn here and not by a route: the first connection writes its
  // step in the address, from `/` to `/setup`, and a page a route drew would start over. An
  // address the console does not have is marked by the guard, and the page says so.
  component: ConsolePage,
})

/** The document. The server and the script above write on `<html>` what React does not know of. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="root">{children}</div>
        <Scripts />
      </body>
    </html>
  )
}
