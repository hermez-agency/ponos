import path from "node:path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { visualizer } from "rollup-plugin-visualizer"
import { defineConfig, searchForWorkspaceRoot } from "vite"

import { ALIASES, DEDUPE, MASCOT, OUTPUT, retryImports, serviceWorker } from "../apps/console/bundle.ts"

/* The console Python serves, built from the sources of `apps/console`.
 *
 * `ponos service run` is `http.server` and the standard library, and that is
 * not going to change: a tool whose whole claim is "no dependency to install"
 * cannot ask for a Node runtime on the machine it runs on. So this build writes
 * straight into the package — `src/ponos/web/static` — and what it
 * writes is committed. Node is a thing *contributors* need; installing
 * ponos still needs python3 and git and nothing else.
 *
 * Everything is served under `/static/`, which is the one route the server
 * hands files from, so that is the base every asset URL is written against.
 *
 * This directory holds no page: it goes with the Python, at the switch.
 */
const CONSOLE = path.resolve(import.meta.dirname, "../apps/console")

export default defineConfig({
  base: "/static/",
  publicDir: path.join(CONSOLE, "public"),
  plugins: [
    react(),
    retryImports(),
    tailwindcss(),
    serviceWorker(),
    // `PONOS_BUNDLE_STATS=1 pnpm run build` draws what each chunk is made of in
    // `frontend/bundle-stats.html`.
    Boolean(process.env.PONOS_BUNDLE_STATS) && visualizer({ filename: "bundle-stats.html", gzipSize: true }),
  ],
  resolve: { alias: ALIASES, dedupe: DEDUPE },
  build: {
    outDir: path.resolve(import.meta.dirname, "../src/ponos/web/static"),
    emptyOutDir: true,
    rollupOptions: { output: OUTPUT },
  },
  server: {
    // The console and the mascot sit outside this project, and the dev server
    // serves nothing outside it unless told to.
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), MASCOT] },
    // `pnpm run dev` gives hot reload against a console you started yourself:
    //   ponos service run      (127.0.0.1:8787, prints its token)
    //   pnpm run dev --open
    // The token rides on the cookie the real console set, so open the console
    // once on its own port first.
    proxy: {
      "/api": {
        target: process.env.PONOS_ORIGIN || "http://127.0.0.1:8787",
        changeOrigin: false,
        // The Machine page's desktop and terminal are WebSockets.
        ws: true,
      },
    },
  },
})
