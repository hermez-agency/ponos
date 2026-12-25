import { which } from "./which.ts"

const NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"]

/** The Chrome that photographs a project's pages, "" when there is none. */
export function chrome(): string {
  return NAMES.map((name) => which(name)).find(Boolean) ?? ""
}
