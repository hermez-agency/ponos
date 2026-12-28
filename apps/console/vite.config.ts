import tailwindcss from "@tailwindcss/vite"
import { readFileSync } from "node:fs"
import { request } from "node:http"
import { join } from "node:path"

import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { visualizer } from "rollup-plugin-visualizer"
import { defineConfig, minifySync, type Plugin, searchForWorkspaceRoot } from "vite"

import { ALIASES, DEDUPE, MASCOT, OUTPUT, retryImports, serviceWorker } from "./bundle.ts"

/** The robot's module as `src/server/robot.ts` writes it into a page: without its comments, and nothing in it that ends a script. */
function robotModule(): string {
  const { code } = minifySync("ponos-robot.js", readFileSync(join(MASCOT, "ponos-robot.js"), "utf8"), { module: true })
  return code.replaceAll("</script", "<\\/script")
}

/** The console whose board `pnpm run dev` shows: one you started yourself, `pnpm demo` say. */
const ORIGIN = process.env["PONOS_ORIGIN"] ?? "http://127.0.0.1:8787"

/**
 * The pages hot reloaded, and that console behind them. TanStack Start answers `/api` itself
 * before Vite's own proxy is asked, on a server that has no board here: what is asked of the
 * API leaves first. Open that console once before, its cookie is what lets this one in.
 */
const consoleFirst: Plugin = {
  name: "ponos-console-first",
  configureServer({ middlewares }) {
    middlewares.use((asked, answer, next) => {
      if (!asked.url?.startsWith("/api/")) return next()
      const passed = request(new URL(asked.url, ORIGIN), { method: asked.method, headers: asked.headers }, (given) => {
        answer.writeHead(given.statusCode ?? 502, given.headers)
        given.pipe(answer)
      })
      passed.on("error", (error) => answer.writeHead(502).end(`no console on ${ORIGIN}: ${error.message}`))
      // The stream of the board is open for as long as the page is.
      answer.on("close", () => passed.destroy())
      asked.pipe(passed)
    })
  },
}

export default defineConfig({
  // An installed app, its worker and its manifest find them where they have always been.
  base: "/static/",
  plugins: [
    consoleFirst,
    // The pages stay at `/`: only the built files are under `/static/`.
    tanstackStart({ router: { basepath: "/" } }),
    react(),
    retryImports(),
    tailwindcss(),
    serviceWorker(),
    // `PONOS_BUNDLE_STATS=1 pnpm run build` draws what each chunk is made of in
    // `bundle-stats.html`: a chunk is named after its first module, and the one
    // called `i18n` turned out to be the packages every page shares.
    Boolean(process.env["PONOS_BUNDLE_STATS"]) && {
      ...visualizer({ filename: "bundle-stats.html", gzipSize: true }),
      applyToEnvironment: (environment: { name: string }) => environment.name === "client",
    },
  ],
  define: { "globalThis.PONOS_ROBOT": JSON.stringify(robotModule()) },
  resolve: { alias: ALIASES, dedupe: DEDUPE },
  environments: {
    client: { build: { rollupOptions: { output: OUTPUT } } },
    // The document the server draws names the stylesheet and the icon: as the browser's build does.
    ssr: { build: { rollupOptions: { output: { assetFileNames: OUTPUT.assetFileNames } } } },
  },
  server: {
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), MASCOT] },
    // The desktop and the terminal of the Machine page: WebSockets, which no middleware sees.
    proxy: { "/api": { target: ORIGIN, changeOrigin: false, ws: true } },
  },
})
