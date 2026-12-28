/**
 * What only an installation of Ponos reads: its paths, its `config.toml` and what the
 * environment adds. Needs Node, and is never imported by a page nor by Ponos Chat.
 */

export { chrome } from "./chrome.ts"
export { type Conversion, converted, RETIRED, RETIRED_TABLES } from "./conversion.ts"
export { type Address, desktopAddress } from "./desktop.ts"
export { type Docker, docker } from "./docker.ts"
export { combined, type GuardsTable, guardsTable } from "./guard-rules.ts"
export {
  check,
  type CheckDetails,
  daemonCheck,
  type Fix,
  type FixAction,
  type HealthCheck,
  noDaemon,
  problemsIn,
  serviceCheck,
} from "./health.ts"
export { Answer, type Fetch, Http, type HttpOptions, type Sending, Unanswered, USER_AGENT } from "./http.ts"
export { load, type Loading, readGithubAccess, readRaw } from "./load.ts"
export { answered, ChannelError, type Json, object, objects, request, TELEGRAM_API, telegramChats, type Wire, word } from "./messaging.ts"
export { claudeDefault, type TicketModel, ticketModel } from "./model.ts"
export { network } from "./networks.ts"
export * from "./openrouter.ts"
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
export { FOLLOW_FILE, isInPlace, isInstalled, program, type Release, release, RELEASE_FILE, releaseIn, type Running, running, TRIAL_VARIABLE, VERSION_PREFIX, versionsDir } from "./release.ts"
export { type File, FILE, IGNORED_TABLES, readFile } from "./schema.ts"
export {
  exposed,
  readSecrets,
  RESERVED_VARIABLES,
  scrubbed,
  secret,
  type SecretKey,
  SECRETS,
  type Stored,
  VAULT_KEY_VARIABLE,
  withoutSecrets,
} from "./secrets.ts"
export * from "./settings.ts"
export { hostOf, sameSite } from "./sites.ts"
export * as systemd from "./systemd.ts"
export * as tailscale from "./tailscale.ts"
export { ConfigError, lineOf, type Parsed, parsed, section, type Writable, writeLine } from "./toml.ts"
export { cutBefore, isFiled, projectsDir, resumedModel, transcriptPath } from "./transcripts.ts"
export { which } from "./which.ts"
