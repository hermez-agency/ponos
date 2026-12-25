/**
 * A login only where it belongs — the guard of `browser.py` against phishing.
 *
 * The browser types a login of the vault on the host of its entry's address, or on one of
 * its subdomains: never on a page that merely looks like it, nor on the identity provider
 * somebody redirected it to. Read by `URL`, as Chromium reads an address: two readings of one
 * address are how a guard and a browser end up on two different sites.
 */

/** The host of an address, in lower case; "" when it has none. */
export function hostOf(url: string): string {
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase().replace(/\.+$/, "")
  } catch {
    return ""
  }
}

/**
 * May a login made for `entry` be typed on `url`? Its host, or one of its subdomains — not
 * the other way round, and nowhere at all for an entry without an address.
 */
export function sameSite(url: string, entry: string): boolean {
  const [page, own] = [hostOf(url), hostOf(entry)]
  return page !== "" && own !== "" && (page === own || page.endsWith(`.${own}`))
}
