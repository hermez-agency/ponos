/** Which display the desktop's screen is. */

import type { Address } from "@ponos/core/agent"

import { isPrivate } from "./networks.ts"

/**
 * What a window is started with to show there. Xvnc serves display N of this machine on port
 * 5900 + N; the console's own `DISPLAY`, outside a container, is its owner's screen.
 */
export function onScreen(address: Address | null): Record<string, string> {
  return address && address.port >= 5900 && isPrivate(address.host) ? { DISPLAY: `:${address.port - 5900}` } : {}
}
