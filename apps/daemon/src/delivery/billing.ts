/**
 * The merges an account's GitHub billing holds — the billing half of `delivery.py`.
 *
 * GitHub refuses to start any job of an account whose payment failed: every repository of it
 * says the same sentence, and nothing done on a ticket changes it. So no ticket is blocked:
 * they wait in validated with the cause on their card, and the account is said out loud once.
 */

import {
  billingProbed,
  forgetBillingWait,
  heldAccount,
  holdBilling,
  liftBilling,
  type TicketRecord,
  waitForBilling,
  waitingForBilling,
} from "@ponos/db"

import { isBilling } from "../ci.ts"
import { ownerOf, referenceParts } from "../git/repository.ts"
import { rerunFailedChecks, unstartedChecks } from "../github/checks.ts"
import type { DeliveryDesk } from "./desk.ts"

/** In seconds: how often a held account is asked whether its jobs start again. */
export const PROBE_SECONDS = 3600

/** In seconds: how long a wait just written is trusted over a reading of the column. */
export const SETTLING_SECONDS = 600

/** Hold the ticket for its account's billing; what the ticket says of it. */
export function billingHeld(desk: DeliveryDesk, ticket: TicketRecord, url: string, reason: string): string {
  const account = ownerOf(url)
  const name = referenceParts(url)[1] || account
  waitForBilling(desk.board, ticket.id, account)
  hold(desk, account, name, reason)
  desk.set(ticket, { block: "ci.billing" })
  return desk.voice.say("checks-billing", { account: name })
}

function hold({ board, voice, say, announce }: DeliveryDesk, account: string, name: string, reason: string): void {
  if (!holdBilling(board, account, name, reason)) return
  say(`  ⏸ GitHub Actions is blocked by the billing of ${name} — its merges wait`)
  announce(voice.say("billing-held", { account: name }), voice.say("billing-held-detail"))
}

/**
 * Is that validated ticket still waiting on its account's billing? GitHub does not start a
 * refused job again by itself once the bill is paid: the runner asks it to, once an hour for
 * the whole account, on the pull request whose turn it is.
 */
export async function waitsForBilling(desk: DeliveryDesk, ticket: TicketRecord, url: string): Promise<boolean> {
  const { board, github, voice } = desk
  const account = waitingForBilling(board, ticket.id)
  if (!account) return false
  const held = heldAccount(board, account)
  const now = Date.now() / 1000
  const name = held?.name ?? account
  if (held && now - held.probed < PROBE_SECONDS) {
    desk.say(`  · ${ticket.title} — GitHub Actions still blocked on ${name}, waits`)
    return true
  }
  if (held) billingProbed(board, account, now)
  await rerunFailedChecks(github, url)
  const reason = await unstartedChecks(github, url)
  if (isBilling(reason)) {
    desk.say(`  · ${ticket.title} — GitHub Actions still refuses its jobs, waits`)
    hold(desk, account, name, reason)
    return true
  }
  liftBilling(board, account)
  forgetBillingWait(board, ticket.id)
  if (ticket.block) desk.set(ticket, { block: "" })
  desk.comment(ticket, voice.say("billing-settled", { account: name }))
  return false
}
