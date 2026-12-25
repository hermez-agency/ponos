export interface Address {
  host: string
  port: number
}

/** `[machine] desktop` as a host and a port, null when there is no desktop. */
export function desktopAddress(written: string): Address | null {
  const [, host = "", port = ""] = /^(.+):(\d+)$/.exec(written.trim()) ?? []
  return host && Number(port) < 65_536 ? { host: host.replace(/^\[|\]$/g, ""), port: Number(port) } : null
}
