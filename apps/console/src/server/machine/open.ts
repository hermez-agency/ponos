/** A door of the machine, confirmed: the locks of `machine_open` in `web/app.py`, in their order. */

import { recordOpening } from "@ponos/db"

import { Refusal } from "../answers.ts"
import type { Asking } from "../asking.ts"
import type { PonosConsole } from "../console.ts"
import { desktopAddress } from "./desktop.ts"
import { type Door, DOORS } from "./passes.ts"

export interface Confirmed {
  door: string
  code: string
  profile: string
}

/** The pass its WebSocket will carry. Throws the refusal the page reads. */
export async function openDoor(console: PonosConsole, asking: Asking, given: Confirmed): Promise<string> {
  const door = DOORS.find((one) => one === given.door.trim())
  const profile = given.profile.trim().toLowerCase()
  if (!door || (profile && door !== "desktop")) throw new Refusal(400, "say which door: desktop or terminal")
  if (!asking.isPrivate()) {
    throw new Refusal(403, `the machine opens from this machine or the tailnet only, not from ${asking.address()}`)
  }
  const { attempts, config, factor, passes, windows } = console
  const { desktop, second_factor: secret } = config.machine
  if (door === "desktop" && !desktopAddress(desktop)) throw new Refusal(409, "there is no desktop here")
  if (secret && !factor.check(secret, given.code)) {
    attempts.failed(asking.knocker())
    throw new Refusal(403, "the code is wrong, or already used")
  }
  const who = asking.who()
  const refused = profile ? await windows.open(profile, who) : ""
  if (refused) throw new Refusal(409, refused)
  writeDown(console, { door, who, address: asking.address(), profile })
  return passes.issue(door)
}

/** In the log and in `ponos.db`: a board that cannot be written does not hide the opening. */
function writeDown(console: PonosConsole, opening: { door: Door; who: string; address: string; profile: string }): void {
  const { address, door, profile, who } = opening
  console.journal(`machine: ${door} opened by ${who} from ${address}${profile && ` (${profile})`}`)
  try {
    recordOpening(console.board, opening)
  } catch (error) {
    console.journal("machine: the opening could not be written down", error instanceof Error ? error : undefined)
  }
}
