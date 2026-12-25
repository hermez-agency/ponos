/**
 * What only an installation of Ponos reads: its paths, its `config.toml` and what the
 * environment adds. Needs Node, and is never imported by a page nor by Ponos Chat.
 */

export { type Conversion, converted, RETIRED, RETIRED_TABLES } from "./conversion.ts"
export { load, type Loading, readGithubAccess, readRaw } from "./load.ts"
export { network } from "./networks.ts"
export {
  cacheDir,
  claudeDir,
  configDir,
  configPath,
  type Environment,
  expanded,
  inContainer,
  type Installation,
  installation,
  profilesRoot,
} from "./paths.ts"
export { type File, FILE, IGNORED_TABLES, readFile } from "./schema.ts"
export {
  exposed,
  readSecrets,
  RESERVED_VARIABLES,
  scrubbed,
  type SecretKey,
  SECRETS,
  type Stored,
  VAULT_KEY_VARIABLE,
} from "./secrets.ts"
export * from "./settings.ts"
export { hostOf, sameSite } from "./sites.ts"
export * as systemd from "./systemd.ts"
export * as tailscale from "./tailscale.ts"
export { ConfigError, lineOf, type Parsed, parsed, section, type Writable, writeLine } from "./toml.ts"
export { which } from "./which.ts"
