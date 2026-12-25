#!/usr/bin/env node
/**
 * Ask every external link of the README, CONTRIBUTING.md and the guide whether it still
 * answers — `check-links.py`.
 *
 *     node scripts/check-links.mjs               # the pages of this repository
 *     node scripts/check-links.mjs <directory>   # those of another one: `node-docs.mjs preview`
 *
 * `apps/cli/test/documentation.test.ts` holds the links that point into this repository to a
 * page and a heading that exist; only the network can say that a host went away. No suite
 * touches the network, so this runs once a week (`links.yml`) and never stands between a pull
 * request and `main`: a site that is down for an hour is not a reason to refuse a commit.
 *
 * A link is dead when its host does not answer, or answers 404, 410 or 5xx. A 401, 403 or 429
 * is a site that turns robots away, not a missing page: it is printed, and does not fail the
 * run. The addresses given as examples, or of a local console, are links to nothing.
 */

import { globSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

const ROOT = resolve(process.argv[2] ?? join(import.meta.dirname, ".."))
const PAGES = ["README.md", "CONTRIBUTING.md", "guide/*.md"]
const LINK = /https?:\/\/[^\s)"'<>`\]]+/g
const SKIPPED = new RegExp(
  "//(127\\.0\\.0\\.1|localhost)[:/]" +
    "|example\\.com|…|\\.\\.\\.|/owner/repo|/you/|/your-" +
    // Origins the site preconnects to, and an API base: no page lives there.
    "|^https://fonts\\.(googleapis|gstatic)\\.com/?$|^https://raw\\.githubusercontent\\.com/$" +
    "|^https://openrouter\\.ai/api/v1$",
)
const REFUSING = [401, 403, 429]
const AGENT = "Mozilla/5.0 (compatible; ponos-links; +https://github.com/hermez-agency/ponos)"
const AT_ONCE = 8
const TIMEOUT = 20_000

/** Each address, and the pages that link it. */
function links() {
  const found = new Map()
  for (const page of globSync(PAGES, { cwd: ROOT }).toSorted()) {
    const text = readFileSync(join(ROOT, page), "utf8")
    for (const { 0: written, index } of text.matchAll(LINK)) {
      // `https://…/r/<name>.json`: the beginning of an address, and not one.
      if (/^<\w/.test(text.slice(index + written.length))) continue
      const url = written.replaceAll("&amp;", "&").replace(/[.,;:]+$/, "").split("#")[0]
      if (url && !SKIPPED.test(url)) found.set(url, (found.get(url) ?? new Set()).add(page))
    }
  }
  return found
}

/** The HTTP status of `url`, or why nothing answered; a HEAD first, a GET if refused. */
async function status(url) {
  for (const method of ["HEAD", "GET"]) {
    try {
      const answer = await fetch(url, { method, headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(TIMEOUT) })
      await answer.body?.cancel()
      if (method === "GET" || answer.ok || ![...REFUSING, 404, 405].includes(answer.status)) return answer.status
    } catch (error) {
      return error.cause?.code ?? error.message
    }
  }
}

const found = links()
const waiting = [...found.keys()].toSorted()
const total = waiting.length
let dead = 0
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let url = waiting.shift(); url; url = waiting.shift()) {
      const answer = await status(url)
      if (typeof answer === "number" && answer < 400) continue
      const refusing = REFUSING.includes(answer)
      if (!refusing) dead += 1
      console.log(`${refusing ? "refused" : "dead"}: ${url} (${answer}) — ${[...found.get(url)].join(", ")}`)
    }
  }),
)
console.log(`${total} links, ${dead} dead`)
process.exitCode = dead > 0 ? 1 : 0
