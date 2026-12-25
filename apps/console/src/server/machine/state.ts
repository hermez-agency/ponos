/** What the Machine page is drawn from, and the desktop app's icon — `machine.state`, `web/desktop.py`. */

import { inContainer, systemd, which } from "@ponos/core/agent"
import { openings, scheduler } from "@ponos/db"

import type { Asking } from "../asking.ts"
import type { PonosConsole } from "../console.ts"
import type { BoardTicket } from "../watch.ts"
import { desktopAddress } from "./desktop.ts"

export async function machineState(console: PonosConsole, asking: Asking) {
  await console.windows.expire()
  const { board, config, holds } = console
  const held = holds.all()
  return {
    desktop: desktopAddress(config.machine.desktop) !== null,
    terminal: true,
    second_factor: config.machine.second_factor !== "",
    profiles: Object.values(config.browsers.profiles).map(({ identity, name }) => {
      const { holder = "", since = "", ticket = "", who = "" } = held.get(name) ?? {}
      return { name, identity, holder, ticket, who, since }
    }),
    openings: openings(board),
    reachable: asking.isPrivate(),
    address: asking.address(),
  }
}

/**
 * Running while a scheduler holds the places: without systemd, that is all there is to read;
 * under it, why it is not otherwise.
 */
export async function daemonLabel({ machine, state }: PonosConsole): Promise<string> {
  if (scheduler(state)) return "running"
  if (inContainer(machine) || !which("systemctl", machine.environment["PATH"])) return "stopped"
  return systemd.label(await systemd.read(true))
}

interface Label {
  en?: string
  fr?: string
}

const column = ({ column: held }: BoardTicket) => held
const text = (value: unknown): string => (typeof value === "string" ? value : "")

/**
 * What the icon by the clock says, in one answer: it asks every few seconds, for as long as
 * the session lasts, and handing it the board would be handing it every card for four words.
 *
 * One state, the most pressing first. A daemon that is not running says nothing about the
 * board that can be trusted; a blocked ticket waits for a person, the one thing the icon is
 * there to say. The blocked ones are listed in every state: the menu still opens them.
 */
export function iconState(tickets: readonly BoardTicket[], daemon: string) {
  const blocked = tickets.filter((ticket) => column(ticket) === "blocked").map(blockedShown)
  const running = tickets.filter((ticket) => column(ticket) === "running").length
  const pressing = blocked.length > 0 ? "blocked" : running > 0 ? "working" : "idle"
  return { state: daemon === "running" ? pressing : "stopped", daemon, running, blocked }
}

/** In both languages: the icon speaks the desktop's, not the console's. */
function blockedShown(ticket: BoardTicket) {
  const { label } = (ticket["block"] ?? {}) as { label?: Label }
  return {
    id: text(ticket.id),
    public_id: text(ticket["public_id"]),
    title: text(ticket["title"]),
    why: { en: label?.en ?? "", fr: label?.fr ?? "" },
  }
}
