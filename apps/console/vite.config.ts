import tailwindcss from "@tailwindcss/vite"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { visualizer } from "rollup-plugin-visualizer"
import { defineConfig, minifySync, searchForWorkspaceRoot } from "vite"

import { ALIASES, DEDUPE, MASCOT, OUTPUT, retryImports, serviceWorker } from "./bundle.ts"

/** The robot's module as `src/server/robot.ts` writes it into a page: without its comments, and nothing in it that ends a script. */
function robotModule(): string {
  const { code } = minifySync("ponos-robot.js", readFileSync(join(MASCOT, "ponos-robot.js"), "utf8"), { module: true })
  return code.replaceAll("</script", "<\\/script")
}

export default defineConfig({
  // Where the Python console serves the same files: an installed app, its
  // worker and its manifest find them where they were.
  base: "/static/",
  plugins: [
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
    // `pnpm run dev` draws the pages and has no board: the API is a console you
    // started yourself — `python3 scripts/demo.py` and `PONOS_ORIGIN`, say. Open
    // that one once first, its cookie is what lets this one in.
    proxy: {
      "/api": { target: process.env["PONOS_ORIGIN"] || "http://127.0.0.1:8787", changeOrigin: false, ws: true },
    },
  },
})
