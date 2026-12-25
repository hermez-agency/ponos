/** The addresses a project is given by hand: its repository's, and its site's. */

/**
 * A repository reference cut into its path, the host first when it has one: the `origin`
 * of a clone (`git@github.com:owner/name.git`), the address of a pull request, or what a
 * project declares (`owner/name`).
 */
export function referenceParts(reference: string): string[] {
  return reference
    .trim()
    .replace(/\.git$/, "")
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^[^@/]+@/, "")
    .replace(":", "/")
    .split("/")
    .filter(Boolean)
}

// GitHub's own rules, near enough: an owner is letters, digits and inner hyphens; a
// repository adds dots and underscores.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
const NAME = /^[A-Za-z0-9._-]{1,100}$/
const HOSTS = ["github.com", "www.github.com"]

/**
 * `owner/name`, an https or ssh address, as `https://github.com/owner/name`; "" when it is
 * none of those. A longer address — a branch, a file — is the repository it is in.
 */
export function githubUrl(given: string): string {
  const parts = referenceParts(given.trim().replace(/\/+$/, ""))
  const long = parts.length >= 3 && HOSTS.includes((parts[0] ?? "").toLowerCase())
  if (!long && parts.length !== 2) return ""
  const [owner = "", named = ""] = long ? parts.slice(1, 3) : parts
  const name = named.replace(/\.git$/, "")
  if (!OWNER.test(owner) || !NAME.test(name) || [".", ".."].includes(name)) return ""
  return `https://github.com/${owner}/${name}`
}

/** Whether a site is an address a browser opens: http or https, a host, no space. */
export function isSite(given: string): boolean {
  return /^https?:\/\/[^/?#]/i.test(given) && !given.includes(" ")
}
