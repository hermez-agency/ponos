/** What this machine is connected to: links, MCP, the desktop, Tailscale — `commands/connections.py`. */

import { readFileSync } from "node:fs"
import { userInfo } from "node:os"

import { factorAddress, newSecret } from "@ponos/console/alone/machine/factor.js"
import { tailscale, which } from "@ponos/core/agent"
import { COMPUTER_SERVICE, computerState, installComputer } from "@ponos/daemon/computer-service.js"
import { answer } from "@ponos/daemon/guards/hook.js"
import { chooseOrca, isDesktopLeased, orcaDetails } from "@ponos/daemon/orca.js"
import { LinkRefused, NotInstalled, openLink } from "@ponos/daemon/session/link.js"
import { isDatabaseFailure, NoSuchClient, OAuth } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, GREEN, ok, RED, RESET, say, title, warn, YELLOW } from "../terminal.ts"
import { refuseInstalledServices, systemctl, unitsWritten } from "./service.ts"
import { isVaultFault } from "./vault.ts"

/** A `ponos://` link: what the desktop calls on a click. */
export function open(_here: Here, given: Values): number {
  try {
    openLink(given.text("uri") ?? "")
    return 0
  } catch (error) {
    if (!(error instanceof LinkRefused || error instanceof NotInstalled)) throw error
    complain(`${RED}error:${RESET} ${error.message}`)
    return 1
  }
}

/** What Claude Code runs before each tool. */
export function hook(_here: Here, given: Values): number {
  const said = answer(readFileSync(0, "utf8"), given.text("rules") ?? "")
  if (said) say(said)
  return 0
}

// -- the MCP server's keys ---------------------------------------------------

/**
 * Here and not in the console: a key is a way in, and the console's command bar is one
 * already — drawing a second from it would be a door opening another.
 */
function withKeys(here: Here, act: (oauth: OAuth) => void): number {
  try {
    act(new OAuth(here.board()))
    return 0
  } catch (error) {
    if (error instanceof NoSuchClient) bad(error.message)
    else if (isDatabaseFailure(error)) bad(`the local database: ${(error as Error).message}`)
    else throw error
    return 1
  }
}

/** The address to paste, on this machine: the console's port, wherever it was moved. */
function mcpAddress(here: Here): { address: string; publicly: string } {
  let [port, url] = [8787, ""]
  try {
    ;({ port, url } = here.read().web)
  } catch {
    // A file that does not parse: the port nobody moved.
  }
  return { address: `http://127.0.0.1:${port}/mcp`, publicly: url }
}

export function mcpToken(here: Here, given: Values): number {
  const { address } = mcpAddress(here)
  return withKeys(here, (oauth) => {
    const name = given.text("name") || "Claude Code"
    const write = !given.flag("read_only")
    const { client, token } = oauth.local(name, write)
    ok(`token for ${name} (${write ? "read write" : "read"}) — client ${client}`)
    say(`\n  ${token}\n`)
    say("Shown once, and kept only as a digest — for a client that cannot sign in itself:")
    say(`  claude mcp add --transport http ponos ${address} --header "Authorization: Bearer ${token}"`)
    say(dim(`Claude Code needs none: claude mcp add --transport http ponos ${address}`))
    say(dim(`Take it back with: ponos mcp revoke ${client}`))
  })
}

export const mcpRevoke = (here: Here, given: Values): number =>
  withKeys(here, (oauth) => {
    const client = given.text("client") ?? ""
    ok(`${client}: ${oauth.revoke(client)} key(s) taken back`)
  })

export function mcpList(here: Here, given: Values): number {
  const { address, publicly } = mcpAddress(here)
  return withKeys(here, (oauth) => {
    const clients = oauth.clients()
    title("Connect")
    if (publicly) say(`  ${publicly}/mcp  ${dim("— claude.ai, Claude Desktop: paste it as a custom connector")}`)
    say(`  ${address}`)
    say(`  ${dim(`claude mcp add --transport http ponos ${address}  — then /mcp, Authenticate`)}`)
    title("Clients")
    if (clients.length === 0) say("  none yet — connect claude.ai, or: ponos mcp token")
    for (const { created_at, id, name, scope } of clients) {
      say(`  ${id.padEnd(26)} ${name.padEnd(24)} ${scope || dim("no live key")}  ${dim(created_at)}`)
    }
    title("Last writes")
    const calls = oauth.calls(given.number("number") ?? 20)
    if (calls.length === 0) say("  none yet")
    for (const { arguments: asked, at, client, name, outcome, tool } of calls) {
      const colour = outcome === "ok" ? GREEN : YELLOW
      say(`  ${at}  ${tool.padEnd(16)} ${colour}${outcome}${RESET}  ${dim(`${name} (${client})`)}`)
      say(`      ${dim(asked)}`)
    }
  })
}

// -- the machine and its desktop ---------------------------------------------

/** One of Ponos's own secrets: the console reads it again as soon as the vault changes. */
const SECOND_FACTOR = "PONOS_MACHINE_TOTP"

/** The Machine page's second factor, shown once and here: `--off` is how a lost phone is undone. */
export function totp(here: Here, given: Values): number {
  const secret = given.flag("off") ? null : newSecret()
  try {
    here.vault().keepOwn({ [SECOND_FACTOR]: secret })
  } catch (error) {
    if (!isVaultFault(error)) throw error
    complain(`${RED}the vault cannot be written: ${error.message}${RESET}`)
    return 1
  }
  if (secret === null) {
    say("  the Machine page opens without a second factor now")
    return 0
  }
  title("Second factor of the Machine page")
  say(`  secret: ${secret}`)
  say(`  ${factorAddress(secret, given.text("label") || userInfo().username)}`)
  say(
    `  ${dim(
      "add it to an authenticator app (the secret, or a QR code of the line above);" +
        ` kept in the vault as ${SECOND_FACTOR}, it is shown only now`,
    )}`,
  )
  return 0
}

export async function computer(here: Here, given: Values): Promise<number> {
  const action = given.text("action") ?? "status"
  if (action === "orca") return orca(given.text("setting") ?? "status")
  const { config } = here
  if (action === "status") {
    say(`cua-driver: ${await computerState()}`)
    return 0
  }
  refuseInstalledServices()
  const failed = await installComputer(config)
  if (failed) {
    bad(failed)
    return 1
  }
  ok(`${COMPUTER_SERVICE} enabled and started`)
  return 0
}

/** The screen reader, as it really is. */
async function orca(setting: string): Promise<number> {
  if (setting !== "status") {
    const failed = await chooseOrca(setting === "on")
    if (failed) {
      bad(failed)
      return 1
    }
  }
  const { service, startup, state } = await orcaDetails()
  if (state === "unavailable") {
    say("orca: unavailable (needs GNOME, gsettings and orca)")
    return setting === "status" ? 0 : 1
  }
  const driven = isDesktopLeased() ? " — a session is driving the desktop" : ""
  say(`orca: ${state} (service ${service}, start-up ${startup})${driven}`)
  return 0
}

/**
 * The console on the tailnet, the MCP endpoint through Funnel. `enable` is the decision to
 * publish `/mcp`, which is why nothing else turns it on.
 */
export async function tailnet(here: Here, given: Values): Promise<number> {
  const { port } = here.config.web
  const action = given.text("action") ?? "status"
  try {
    if (action === "watch") {
      refuseInstalledServices()
      await tailscale.watch(port, { interval: given.number("interval") ?? 30, say })
      return 0
    }
    if (action === "enable") {
      if (!which("systemctl")) {
        complain("systemd not available — `ponos tailscale watch` does the same in the foreground")
        return 1
      }
      refuseInstalledServices()
      if (!unitsWritten()) return 1
      const code = systemctl("enable", "--now", "ponos-tailscale.service")
      if (code === 0) {
        ok("ponos-tailscale.service enabled — it waits for the tailnet, then publishes")
        say(dim("  journalctl --user -u ponos-tailscale -f"))
      }
      return code
    }
    if (action === "disable") {
      refuseInstalledServices()
      if (which("systemctl")) systemctl("disable", "--now", "ponos-tailscale.service")
      await tailscale.withdraw()
      ok("both doors taken down")
      return 0
    }
    if (action === "apply") {
      refuseInstalledServices()
      await tailscale.apply(port)
    }
    const { name, state } = await tailscale.node()
    title("Tailnet")
    if (!tailscale.connected({ name, state })) {
      warn(`tailscale is ${state} — \`tailscale up\`, then again`)
      return 1
    }
    if (await tailscale.inPlace(port, name)) ok(`${name}: both doors are up`)
    else warn(`${name}: not published — \`ponos tailscale apply\``)
    say(`  console   https://${name}:${tailscale.PRIVATE_PORT}  ${dim("— tailnet only")}`)
    say(`  connector https://${name}/mcp  ${dim(`— public, behind the keys; set web.url = "https://${name}"`)}`)
    return 0
  } catch (error) {
    if (!(error instanceof tailscale.TailscaleError)) throw error
    bad(error.message)
    return 1
  }
}
