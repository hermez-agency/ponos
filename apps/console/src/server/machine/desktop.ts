/** The desktop's screen: where its VNC server is, and which display that makes it. */

import { isPrivate } from "./networks.ts"

export interface Address {
  host: string
  port: number
}

/** `[machine] desktop` as a host and a port, null when there is no desktop. */
export function desktopAddress(written: string): Address | null {
  const [, host = "", port = ""] = /^(.+):(\d+)$/.exec(written.trim()) ?? []
  return host && Number(port) < 65_536 ? { host: host.replace(/^\[|\]$/g, ""), port: Number(port) } : null
}

/**
 * What a window is started with to show there. Xvnc serves display N of this machine on port
 * 5900 + N; the console's own `DISPLAY`, outside a container, is its owner's screen.
 */
export function onScreen(address: Address | null): Record<string, string> {
  return address && address.port >= 5900 && isPrivate(address.host) ? { DISPLAY: `:${address.port - 5900}` } : {}
}
