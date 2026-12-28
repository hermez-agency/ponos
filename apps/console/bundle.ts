/** How the pages are bundled: the aliases, the service worker and the way the first load is cut. */

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import type { Plugin, Rolldown } from "vite"

import { WORKFLOW_ICONS } from "../../packages/core/src/workflow-look.ts"

const at = (...where: string[]) => path.resolve(import.meta.dirname, ...where)

/* The robot is not the console's own: it is `mascot/`, the drawing the site
 * shows too (`site.toml`), bundled here as it is — `@mascot` is that
 * directory, and the favicon is read from it too. */
export const MASCOT = at("../../mascot")

/* The conversation is `packages/chat`, shared with Ponos Chat. The console
 * reads its source rather than its `dist/`: nothing to build first, hot reload
 * across both, and one build of the whole. */
const CHAT = at("../../packages/chat/src")

export const ALIASES = [
  { find: /^@\//, replacement: `${at("src")}/` },
  { find: /^@mascot\//, replacement: `${MASCOT}/` },
  { find: /^@ponos\/chat$/, replacement: `${CHAT}/index.ts` },
  { find: /^@ponos\/chat\/ui\/(.+)$/, replacement: `${CHAT}/ui/$1` },
]

/**
 * The packages have their own `node_modules`: without this, two Reacts, two Base UI and two
 * sets of icons in one page.
 */
export const DEDUPE = [
  "react",
  "react-dom",
  "@base-ui/react",
  "class-variance-authority",
  "clsx",
  "cmdk",
  "lucide-react",
  "tailwind-merge",
]

/* The service worker is a template, and its version is what the build shipped.
 *
 * `pwa/sw.js` says `__BUILD__` where the deployment goes: a hash of the names
 * of the files the build wrote — which are themselves hashes of what they hold
 * — so two builds of the same sources write the same worker, and any change to
 * the console writes a different one. A worker that never changed would never
 * be reinstalled, and an installed app would stay on the build it was
 * installed with.
 */
export function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    // The browser's files alone: the server's bundle has no page to keep.
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_options, bundle) {
      const build = createHash("sha256").update(Object.keys(bundle).toSorted().join("\n")).digest("hex").slice(0, 12)
      const template = readFileSync(at("pwa/sw.js"), "utf8")
      this.emitFile({ type: "asset", fileName: "sw.js", source: template.replaceAll("__BUILD__", build) })
    },
  }
}

/* Every `import()` asked for twice before it fails — see `src/lib/retry.ts`.
 * Written into the built code, the packages' as the console's: after the
 * TypeScript and the JSX are gone. Vite wraps its preloads around the result,
 * so a stylesheet of a part is not asked for again: there is none, the console
 * has the one, in the page. */
export function retryImports(): Plugin {
  const helper = at("src/lib/retry.ts")
  return {
    name: "retry-imports",
    // The build alone: a test's `vi.mock(import(…))` names a module rather than loads it.
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    enforce: "post",
    transform(code, id) {
      if (id === helper || !/\.[cm]?[jt]sx?(\?|$)/.test(id) || !code.includes("import(")) return
      const found: { start: number; end: number }[] = []
      const walk = (node: unknown) => {
        if (!node || typeof node !== "object") return
        const { type, start, end } = node as { type?: string; start: number; end: number }
        if (type === "ImportExpression") found.push({ start, end })
        for (const child of Object.values(node)) walk(child)
      }
      walk(this.parse(code))
      if (!found.length) return
      let out = code
      for (const { start, end } of found.toSorted((a, b) => b.start - a.start)) {
        out = `${out.slice(0, start)}__retried(() => ${out.slice(start, end)})${out.slice(end)}`
      }
      return { code: `import { retried as __retried } from ${JSON.stringify(helper)};\n${out}`, map: null }
    },
  }
}

/* The names of the built files, and how the first load is cut.
 *
 * Every name carries a hash of what it holds, so the server can tell a
 * browser to keep `assets/` for a year: a build that changes a file changes
 * its name, and the page — never cached — is what points at the new one. An
 * update is seen on the next load, nothing to clear; a second load downloads
 * nothing but that page.
 *
 * The libraries every page needs are apart from the console's own code: one
 * file of 800 kB became three, and a change to the console no longer rewrites
 * the part of the bundle that did not change. Only what the first page loads
 * anyway — the lazy Markdown editor stays lazy, which a catch-all
 * `node_modules` group would undo.
 *
 * The last three take what is left of the first load by its tag, `$initial`,
 * rather than by name. Since `i18n.ts` awaits the French dictionary at its
 * top, the console's own code came out in forty pieces, each compressed on its
 * own: put back together it is 13 kB lighter gzipped. Stylesheets stay out of
 * `views`, or the font's would be a second `console-*.css`.
 *
 * What only a lazy page draws of the same libraries is none of the first load's either, and comes
 * last, for the groups above to have taken what they need of it: the hundred icons a workflow's
 * node may be given (`workflow-icon-set.ts`) with that page, and the rest in one file.
 *
 * A group takes along whatever its modules import, and Start's own entry imports the
 * whole console: it stays in the entry, which has no name to match here.
 */
const UI = /node_modules[\\/](@base-ui|@radix-ui|@floating-ui|lucide-react|sonner|date-fns|react-day-picker)[\\/]/
const NODE_ICONS = new RegExp(`lucide-react[\\\\/].*[\\\\/](${WORKFLOW_ICONS.join("|")})\\.m?js$`)

export const OUTPUT: Rolldown.OutputOptions = {
  // The entry is only the door: what it opens is `console`, below.
  entryFileNames: "assets/start-[hash].js",
  chunkFileNames: "assets/[name]-[hash].js",
  assetFileNames: "assets/console-[hash].[ext]",
  codeSplitting: {
    groups: [
      { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
      { name: "ui", tags: ["$initial"], test: UI },
      { name: "router", tags: ["$initial"], test: /node_modules[\\/]@tanstack[\\/](?!react-start|start-)/ },
      { name: "views", tags: ["$initial"], test: /node_modules[\\/](?!@tanstack[\\/](react-start|start-)|\.pnpm[\\/]@tanstack\+(react-start|start-)).*\.[cm]?js$/ },
      { name: "console", tags: ["$initial"], test: /(apps[\\/]console|packages[\\/]chat)[\\/]src[\\/]/ },
      { name: "workflow-icons", test: NODE_ICONS },
      { name: "ui-lazy", test: UI },
    ],
  },
}
