/**
 * An address or a network, spelled one way — what `ipaddress.ip_network(strict=False)`
 * answers. `10.0.1.5/24` is the network it is in, an address alone is a network of one,
 * and a mask reads written out. Not `node:net`'s `BlockList`: it takes the same words
 * but cannot say back what it understood, and the console shows it.
 */

import { isIPv4, isIPv6 } from "node:net"

function ones(width: number, count: number): bigint {
  return ((1n << BigInt(count)) - 1n) << BigInt(width - count)
}

function ipv4(address: string): bigint {
  return address.split(".").reduce((whole, byte) => (whole << 8n) | BigInt(byte), 0n)
}

function groups(part: string): string[] {
  return part ? part.split(":") : []
}

function ipv6(address: string): bigint {
  // The last two groups may be written as an IPv4 address.
  const tail = /[^:]*$/.exec(address)?.[0] ?? ""
  const whole = tail.includes(".")
    ? address.slice(0, -tail.length) +
      [ipv4(tail) >> 16n, ipv4(tail) & 0xffffn].map((group) => group.toString(16)).join(":")
    : address
  const [before = "", after] = whole.split("::")
  const [left, right] = [groups(before), groups(after ?? "")]
  const all = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right]
  return all.reduce((sum, group) => (sum << 16n) | BigInt(`0x${group}`), 0n)
}

function said4(value: bigint): string {
  return [24n, 16n, 8n, 0n].map((shift) => (value >> shift) & 0xffn).join(".")
}

function said6(value: bigint): string {
  const spread = Array.from({ length: 8 }, (_, index) =>
    ((value >> BigInt(112 - index * 16)) & 0xffffn).toString(16),
  ).join(":")
  // The longest run of zeros, the first of two as long, when it is more than one group.
  const runs = Array.from(spread.matchAll(/(?<![^:])0(?::0)+(?![^:])/g))
  const longest = runs.reduce((best, [run]) => (run.length > best.length ? run : best), "")
  if (!longest) return spread
  const at = runs.find(([run]) => run === longest)?.index ?? 0
  const [before, after] = [spread.slice(0, at), spread.slice(at + longest.length)]
  return `${before.replace(/:$/, "")}::${after.replace(/^:/, "")}`
}

/** How many bits of the address the mask keeps, null for no mask at all. */
function prefix(mask: string, width: number): number | null {
  if (/^[0-9]+$/.test(mask)) return Number(mask) <= width ? Number(mask) : null
  if (width !== 32 || !isIPv4(mask)) return null
  const value = ipv4(mask)
  const counts = Array.from({ length: 33 }, (_, count) => count)
  // A netmask, else a hostmask: `/255.255.255.0` and `/0.0.0.255` are one network.
  return (
    counts.find((count) => ones(32, count) === value) ??
    counts.find((count) => (ones(32, count) ^ 0xffffffffn) === value) ??
    null
  )
}

/** The network, or null for what is no address nor network. */
export function network(written: string): string | null {
  const [address = "", mask, ...more] = written.split("/")
  const width = isIPv4(address) ? 32 : isIPv6(address) && !address.includes("%") ? 128 : 0
  if (width === 0 || more.length > 0) return null
  const kept = mask === undefined ? width : prefix(mask, width)
  if (kept === null) return null
  const value = (width === 32 ? ipv4(address) : ipv6(address)) & ones(width, kept)
  return `${width === 32 ? said4(value) : said6(value)}/${kept}`
}
