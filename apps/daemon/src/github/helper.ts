/**
 * The process a session's `git` and `gh` ask for a token. The vault and the App are loaded
 * only when the session's own token is about to lapse: every `gh` of a session starts here.
 */

import { text } from "node:stream/consumers"

import { credential } from "./credential.ts"

async function renew(owner: string): Promise<string> {
  const { configDir, installation } = await import("@ponos/core/agent")
  const { installedKeyring, stateDir, Vault } = await import("@ponos/db")
  const { GitHubApps } = await import("./app.ts")
  const environment = process.env
  const vault = new Vault({
    state: stateDir(),
    config: configDir(installation()),
    environment,
    keyring: installedKeyring(environment),
  })
  return new GitHubApps({ vault }).forOwner(owner)
}

const { out, code } = await credential({
  action: process.argv[2] ?? "",
  read: () => text(process.stdin),
  environment: process.env,
  renew,
})
process.stdout.write(out)
process.exitCode = code
