/**
 * Who may write to the vault: whoever typed the console's password a moment ago — `_unproven`
 * of `web/routes.py`.
 *
 * On top of what the guard asks of every write, the vault asks that this browser unlocked it
 * and used it since. The proof is kept here, never in the page, and each write carries it
 * further. A script may say the password with its write instead (`confirm`).
 */

import { trim } from "@ponos/core"
import { sameSecret } from "@ponos/db"
import type { z } from "zod"

import { type Call, optionalText, refused, textField, tooMany, violation } from "./answers.ts"
import { UNLOCKED_FOR } from "./sessions.ts"
import { opens } from "./way-in.ts"

/** The password of whoever sent this; the token, for the token. */
function passwordIs({ asking, console }: Call, typed: string): boolean {
  const who = asking.account
  if (!who) return sameSecret(typed, console.token)
  if (who.id === 0) return console.entry !== null && opens(console.entry, console.entry.email, typed)
  return console.accounts.signingIn(who.email, typed) !== null
}

/** Why this write to the vault is refused before it is read — or null, and it goes on. */
export function unproven(call: Call, typed: string): Response | null {
  const { asking, console } = call
  const { sessions, attempts, vaultWrites } = console
  if (!asking.sameOrigin()) return refused(403, "this request did not come from the console")
  const knocker = asking.knocker()
  const crowded = vaultWrites.take(knocker)
  if (crowded) return tooMany(crowded)
  const { offered } = asking.presented()
  if (!typed) {
    if (offered && sessions.proven(offered)) {
      sessions.prove(offered)
      return null
    }
    const error = "the vault is locked: unlock it with the console's password"
    const violations = [violation("confirm", "the password, again")]
    return call.json({ error, locked: true, reauthenticate: true, violations }, 403)
  }
  const wait = attempts.admit(knocker)
  if (wait) return tooMany(wait)
  if (!passwordIs(call, typed)) {
    const error = "wrong password"
    return call.json({ error, reauthenticate: true, violations: [violation("confirm", error)] }, 403)
  }
  attempts.forgive(knocker)
  if (offered) sessions.prove(offered)
  return null
}

/** Whether this browser's vault is open now, and how long it stays so unused. */
export function unlocked({ asking, console }: Call) {
  const { offered } = asking.presented()
  return { proven: offered !== "" && console.sessions.proven(offered), relocks_after: UNLOCKED_FOR }
}

/** What a write to the vault carries of secret, and the password when a script says it. */
export const SECRETS = {
  value: optionalText(),
  user: optionalText(),
  password: optionalText(),
  confirm: textField(""),
}
type Secrets = z.output<z.ZodObject<typeof SECRETS>>

/** The values given, masked from now on wherever this process writes: a failure's trace included. */
export function valuesOf({ console }: Call, { value, user, password }: Secrets): Record<string, string> {
  const given = Object.entries({ value, user, password }).flatMap(([field, held]) => (held ? [[field, held] as const] : []))
  for (const [, held] of given) console.vault.masking.remember(trim(held))
  return Object.fromEntries(given)
}

/** Who the vault's journal names. */
export function by({ asking }: Call): string {
  return asking.account?.name ?? "token"
}
