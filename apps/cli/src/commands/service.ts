/** `ponos service`: the daemon and the console, under systemd or in the foreground — `commands/service.py`. */

import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { Sessions } from "@ponos/console/alone/sessions.js"
import { consoleToken, tokenOutOfReach } from "@ponos/console/alone/way-in.js"
import { trim } from "@ponos/core"
import { isInstalled, which } from "@ponos/core/agent"
import { leftAlone, writeUnits } from "@ponos/daemon/installed/files.js"
import { installed } from "@ponos/daemon/installed/version.js"
import { OAuth } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, Exit, ok, refused, say, title, warn } from "../terminal.ts"
import { readOr, services } from "./status.ts"

/** A systemctl that says what it does on this terminal; its code. */
export function systemctl(...words: string[]): number {
  return spawnSync("systemctl", ["--user", ...words], { stdio: "inherit" }).status ?? 1
}

/**
 * The units of an account start its installed Ponos: stopping them from a checkout would stop a
 * runner it is not. Refused as `stateDir` refuses its state.
 */
export function refuseInstalledServices(): void {
  if (isInstalled()) return
  const units = join(trim(process.env["XDG_CONFIG_HOME"] ?? "") || join(homedir(), ".config"), "systemd", "user")
  const service = join(units, "ponos.service")
  if (existsSync(service)) throw new Exit(2, `ponos: ${service} belongs to the installed Ponos: use its own \`ponos\``)
}

export async function status(here: Here): Promise<number> {
  const config = readOr(here)
  if (!config) return 2
  title("Services")
  await services(here, config)
  return 0
}

/** The sessions in flight are not stopped: they finish on their own, and the next daemon takes them back. */
export function off(): number {
  if (!which("systemctl")) return withoutSystemd()
  refuseInstalledServices()
  const code = systemctl("disable", "--now", "ponos.service")
  systemctl("disable", "--now", "ponos-web.service")
  // The public door goes with the console it opens onto.
  spawnSync("systemctl", ["--user", "disable", "--now", "ponos-tailscale.service"], { stdio: ["inherit", "inherit", "ignore"] })
  return code
}

/** The units written again, so that what is started is this installation; whether they were. */
export function unitsWritten(): boolean {
  const own = installed()
  if (own && writeUnits(own.app)) return systemctl("daemon-reload") === 0
  for (const line of own ? leftAlone(own.app) : ["this Ponos was not installed by install.sh: it has no units"]) bad(line)
  return false
}

export function on(here: Here): number {
  if (!which("systemctl")) return withoutSystemd()
  refuseInstalledServices()
  const { runner, web } = here.config
  if (!unitsWritten()) return 1
  // Restarted rather than `--now`, which leaves a daemon already running on its old unit. It costs
  // no session: they are not the daemon's children, and the one that comes up takes them back.
  const code = systemctl("enable", "ponos.service") || systemctl("restart", "ponos.service")
  if (code === 0) ok(`daemon enabled — ${runner.max_concurrent} place(s), ${runner.max_concurrent_per_project} per project`)
  if (systemctl("enable", "--now", "ponos-web.service") === 0) ok(`console enabled — http://${web.host}:${web.port}`)
  else warn("the console's unit refused to start — journalctl --user -u ponos-web")
  return code
}

function withoutSystemd(): 1 {
  complain("systemd not available")
  return 1
}

/** The web console in the foreground: the board, this command line and a chat, in one page. */
export function run(here: Here, given: Values): number {
  // Before the configuration: what is signed out is the state's, not the file's.
  if (given.flag("sign_out_everywhere")) return signOut(here)
  const { config, state } = here
  if (given.flag("print_token")) {
    if (tokenOutOfReach(config, state)) {
      return refused(
        "the console runs on a configured token (PONOS_WEB_TOKEN) that is not readable here — a session is " +
          "not given it. Read it where it is set.",
      )
    }
    say(consoleToken(config, state))
    return 0
  }
  const [host, port] = [given.text("host"), given.number("port")]
  const server = fileURLToPath(new URL("../../server.js", import.meta.resolve("@ponos/console/alone/console.js")))
  const command = [process.execPath, server, ...(host ? ["--host", host] : []), ...(port ? ["--port", String(port)] : [])]
  // In this process: its service stops the console itself, not a parent of it.
  process.chdir(dirname(server))
  process.execve?.(process.execPath, command, process.env)
  return 1
}

function signOut(here: Here): number {
  new Sessions(here.state).revoke()
  ok("every browser signed in to the console is signed out — the token still opens it")
  const oauth = new OAuth(here.board())
  ok(`every connector signed in over OAuth is signed out — ${oauth.revokeConnectors()} key(s) taken back`)
  for (const { id, name, scope } of oauth.clients()) {
    if (!id.startsWith("local-") || !scope) continue
    say(`  ${dim("still good, drawn with ponos mcp token:")} ${id} ${name}  ${dim(`— ponos mcp revoke ${id}`)}`)
  }
  return 0
}
