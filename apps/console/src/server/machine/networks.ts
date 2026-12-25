/** Who may knock at the machine's doors: this machine, the tailnet, and what `[machine]` names. */

import { BlockList, isIP } from "node:net"

import { network } from "@ponos/core/agent"

/** This machine, then Tailscale's addresses: what a device of the tailnet is reached at. */
const OURS = ["127.0.0.0/8", "::1/128", "100.64.0.0/10", "fd7a:115c:a1e0::/48"]

const family = (address: string): "ipv4" | "ipv6" => (isIP(address) === 6 ? "ipv6" : "ipv4")

/** Whether `address` is one of ours. What is no address, "" included, is nobody's. */
export function isPrivate(address: string, networks: readonly string[] = []): boolean {
  if (!isIP(address)) return false
  // One list per family: a `BlockList` reads an IPv4 network in the IPv6 address that maps it,
  // and an address is only ever held against the networks written like it.
  const allowed = new BlockList()
  for (const written of [...OURS, ...networks]) {
    const [net = "", kept] = (network(written) ?? "").split("/")
    if (isIP(net) === isIP(address)) allowed.addSubnet(net, Number(kept), family(net))
  }
  return allowed.check(address, family(address))
}
