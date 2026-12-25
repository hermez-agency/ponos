/** The secrets `config.toml` and `secrets.env` still hold, moved into the vault at a launch. */

import { existsSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { exposed, readRaw, SECRETS } from "@ponos/core/agent"

import { isVaultFault } from "./commands/vault.ts"
import type { Here } from "./here.ts"
import { complain } from "./terminal.ts"

function attempt(what: string, act: () => void): void {
  try {
    act()
  } catch (error) {
    if (!isVaultFault(error)) throw error
    complain(`ponos: could not ${what}: ${error.message}`)
  }
}

/**
 * Said once, by the launch that moves them. A move that cannot be made is said at every
 * launch, with the names to set: neither file is read for a secret, and all anybody would see
 * otherwise is a missing token.
 */
export function secretsOutOfConfig(here: Here): void {
  const file = here.file()
  const { path } = file
  const legacy = join(dirname(path), "secrets.env")
  attempt("move the secrets into Ponos's vault", () => {
    const moved = file.moveSecrets()
    if (moved.length === 0) return
    const files = `neither ${basename(path)} nor ${basename(legacy)} holds a secret any more`
    complain(`ponos: moved ${moved.join(", ")} into Ponos's vault — ${files}`)
  })
  attempt("replace the console's password by its digest", () => {
    if (!file.hashPassword()) return
    complain("ponos: the console's password in Ponos's vault is kept as a scrypt digest now — the same password signs in")
  })
  const left = exposed(readRaw(path))
  if (left.length > 0) {
    const names = left.map((key) => `${key} → ${SECRETS[key]}`).join(", ")
    complain(
      `ponos: ${path} still holds secrets, and they are ignored — set them in the console (Settings) or in the ` +
        `environment instead: ${names}`,
    )
  }
  if (existsSync(legacy)) complain(`ponos: ${legacy} still holds secrets in clear, and they are ignored`)
}
