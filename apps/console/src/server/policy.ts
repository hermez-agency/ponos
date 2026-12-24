/** What every answer is dressed in, and the Content-Security-Policy of a page — `web/server.py`. */

import { createHash } from "node:crypto"

/** What an answer that is no page is served under: opened on its own, it runs and loads nothing. */
const LOCKED = "default-src 'none'; frame-ancestors 'none'"

/** The service worker's own: its policy is the one it runs under, and it fetches. */
export const WORKER_POLICY = "default-src 'self'"

/** A year, once the proxy says HTTPS. */
export const HSTS = "max-age=31536000"

/** The build names a file after a hash of what it holds: it never changes under its name. */
export const IMMUTABLE = "public, max-age=31536000, immutable"

/** What every answer carries, unless it says otherwise. */
export const DRESS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  // The browser's powers a page here never needs, but the microphone, which dictation asks for.
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(self), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": LOCKED,
}

function hashes(pattern: RegExp, page: string): string {
  const found = Array.from(page.matchAll(pattern), ([, text = ""]) => createHash("sha256").update(text).digest("base64"))
  return [...new Set(found)].map((digest) => ` 'sha256-${digest}'`).join("")
}

export interface PageOptions {
  /** The console's own bundle, and the site its GitHub form posts to: its styles are written at runtime. */
  github?: string
  /** The consent page, whose form is answered by a redirect to the client `form-action` would stop. */
  leaves?: boolean
}

/**
 * The policy of one HTML page, from what that page holds: the lines it carries inline are
 * allowed by the hash of exactly those lines, so a script anybody manages to write into a
 * page is one the browser refuses to run.
 */
export function pagePolicy(page: string, { github = "", leaves = false }: PageOptions = {}): string {
  const styles = github ? "'self' 'unsafe-inline'" : `'self'${hashes(/<style[^>]*>(.*?)<\/style\s*>/gis, page)}`
  return [
    "default-src 'self'",
    `script-src 'self'${hashes(/<script(?![^>]*\bsrc=)[^>]*>(.*?)<\/script\s*>/gis, page)}`,
    `style-src ${styles}`,
    // A ticket's Markdown shows pictures from wherever they are hosted.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    ...(leaves ? [] : [github ? `form-action 'self' ${new URL(github).origin}` : "form-action 'self'"]),
  ].join("; ")
}
