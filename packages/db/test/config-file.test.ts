/** What `test_config.py`, `test_conversion.py` and `test_web_server.py` say of a configuration that is written. */

import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { ConfigError } from "@ponos/core/agent"
import { expect, test } from "vitest"

import {
  ConfigFile,
  convertConfig,
  digest,
  isDigest,
  matchesPassword,
  Pages,
  ProjectSettings,
  RealStateRefused,
} from "../src/index.ts"
import { board, type Home, home, python, vault } from "./support.ts"

function configuration(text: string, at: Home = home()) {
  const path = join(at.config, "config.toml")
  writeFileSync(path, text)
  chmodSync(path, 0o640)
  const keys = vault(at)
  const machine = { environment: at.environment, home: at.environment["HOME"] ?? "" }
  return { at, path, vault: keys, file: new ConfigFile(keys, machine), read: () => readFileSync(path, "utf8") }
}

const change = (table: string, key: string, value: string | number | null) => ({ table, key, value })

test("a save keeps the comments, the permissions and yesterday's file", () => {
  const { path, file, read } = configuration("[runner]\n# at once\nmax_concurrent = 2\n")
  expect(file.edit([change("runner", "max_concurrent", 3), change("web", "port", 9000)])).toEqual([
    "runner.max_concurrent",
    "web.port",
  ])
  expect(read()).toBe("[runner]\n# at once\nmax_concurrent = 3\n\n[web]\nport = 9000\n")
  expect(statSync(path).mode & 0o777).toBe(0o640)
  expect(readFileSync(`${path}.bak`, "utf8")).toContain("max_concurrent = 2")
  expect(file.edit([change("web", "port", 9000)])).toEqual([])
  expect(file.edit([change("web", "port", null)])).toEqual(["web.port"])
})

test("a save that would not load moves nothing", () => {
  const { at, path, file, read } = configuration("[web]\nport = 8787\n")
  const saving = () => file.edit([change("claude", "api_key", "sk-ant-typed"), change("web", "port", "many")])
  expect(saving).toThrow(ConfigError)
  expect(saving).toThrow("that would leave the configuration unusable")
  expect(read()).toBe("[web]\nport = 8787\n")
  expect(file.keptSecrets()).toEqual({})
  expect(readdirSync(at.config).toSorted()).toEqual([".config.toml.lock", "config.toml"])
  expect(existsSync(`${path}.bak`)).toBe(false)
})

test("a secret typed in the console goes to the vault and never to the file", () => {
  const { path, vault: keys, file, read } = configuration('[claude]\nprovider = "api_key"\napi_key = "sk-old-one"\n')
  expect(file.edit([change("claude", "api_key", " sk-ant-typed ")])).toEqual(["claude.api_key"])
  expect(read()).not.toContain("api_key =")
  expect(readFileSync(`${path}.bak`, "utf8")).not.toContain("sk-old-one")
  expect(file.load().claude.api_key).toBe("sk-ant-typed")
  expect(keys.masking.mask("said sk-ant-typed")).toBe("said ••••")
  file.edit([change("web", "password", "hunter two")])
  expect(matchesPassword("hunter two", file.keptSecrets()["PONOS_WEB_PASSWORD"] ?? "")).toBe(true)
  file.edit([change("claude", "api_key", null)])
  expect(Object.keys(file.keptSecrets())).toEqual(["PONOS_WEB_PASSWORD"])
})

test("a vault that does not open refuses the save and leaves the rest", () => {
  const { at, vault: keys, file, read } = configuration("[web]\nport = 8787\n")
  keys.keepOwn({ PONOS_WEB_TOKEN: "tok_sealed" })
  rmSync(join(at.config, "vault.key"))
  const again = configuration(read(), at).file
  expect(again.load().web.token).toBe("")
  expect(() => again.edit([change("claude", "api_key", "sk-ant-typed")])).toThrow("could not be kept in Ponos's vault")
  expect(file.edit([change("web", "port", 9001)])).toEqual(["web.port"])
})

test("the secrets of config.toml and of secrets.env leave for the vault, once", () => {
  const text =
    '[web]\n# the console\ntoken = "tok_real"\nport = 8787\n' +
    '[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n[openrouter]\nkey = "sk-or-old"\n'
  const { at, path, vault: keys, file, read } = configuration(text)
  writeFileSync(`${path}.bak`, text)
  const legacy = join(at.config, "secrets.env")
  writeFileSync(legacy, "OPENROUTER_API_KEY=sk-or-new\nPONOS_WEB_PASSWORD=\"a typed password\"\nPONOS_SLACK_TOKEN=older\n")
  keys.keepOwn({ PONOS_SLACK_TOKEN: "xoxb-already" })

  expect(file.moveSecrets()).toEqual([
    "web.token",
    "notify.telegram.token",
    "openrouter.key",
    "OPENROUTER_API_KEY",
    "PONOS_WEB_PASSWORD",
  ])
  const { PONOS_WEB_PASSWORD: password = "", ...others } = file.keptSecrets()
  expect(matchesPassword("a typed password", password)).toBe(true)
  expect(others).toEqual({
    OPENROUTER_API_KEY: "sk-or-new",
    PONOS_SLACK_TOKEN: "xoxb-already",
    PONOS_TELEGRAM_TOKEN: "123:abc",
    PONOS_WEB_TOKEN: "tok_real",
  })
  expect(existsSync(legacy)).toBe(false)
  for (const left of [path, `${path}.bak`]) {
    expect(readFileSync(left, "utf8")).not.toMatch(/tok_real|123:abc|sk-or/)
    expect(readFileSync(left, "utf8")).toContain("# the console")
  }
  expect(statSync(path).mode & 0o777).toBe(0o640)
  expect(file.moveSecrets()).toEqual([])

  // Typed into the file again: taken out, and the vault's own kept.
  writeFileSync(path, read().replace("port = 8787", 'port = 8787\ntoken = "tok_stale"'))
  file.moveSecrets()
  expect(read()).not.toContain("tok_stale")
  expect(file.load().web.token).toBe("tok_real")
})

test("a password kept in clear becomes its digest, and stays one", () => {
  const { vault: keys, file } = configuration("")
  expect(file.hashPassword()).toBe(false)
  keys.keepOwn({ PONOS_WEB_PASSWORD: "in clear" })
  expect(file.hashPassword()).toBe(true)
  expect(matchesPassword("in clear", keys.own()["PONOS_WEB_PASSWORD"] ?? "")).toBe(true)
  expect(file.hashPassword()).toBe(false)
})

test("a digest is one for both programs, and a broken one is no way in", () => {
  const at = home()
  const mine = digest("mot de passe é")
  expect(isDigest(mine)).toBe(true)
  expect(python(at, "matches", "mot de passe é", mine)).toBe(true)
  expect(matchesPassword("mot de passe é", String(python(at, "digest", "mot de passe é")))).toBe(true)
  expect(matchesPassword("another", mine)).toBe(false)
  expect([matchesPassword("é", "é"), matchesPassword("e", "é"), matchesPassword("", "")]).toEqual([true, false, false])
  for (const broken of ["scrypt:32768:8:1:c2FsdA:", "scrypt:3:8:1:c2FsdA:AAAA", "scrypt:0:0:0::AAAA"]) {
    expect(matchesPassword("", broken)).toBe(false)
    expect(python(at, "matches", "", broken)).toBe(false)
  }
})

test("a secret saved by either program is read by the other", () => {
  const { at, path, file } = configuration('[claude]\nprovider = "api_key"\n')
  file.edit([change("web", "token", "tok_from-here")])
  expect(python(at, "config-token", path)).toBe("tok_from-here")
  expect(python(at, "config-edit", path, "sk-from-python")).toEqual(["claude.api_key"])
  expect(file.load()).toMatchObject({ claude: { api_key: "sk-from-python" }, web: { token: "tok_from-here" } })
})

test("the installed configuration is refused, and so is a vault that would keep its key there", () => {
  const at = home()
  const machine = { environment: {}, home: homedir() }
  expect(() => new ConfigFile(vault(at), machine)).toThrow(RealStateRefused)
  expect(() => vault({ ...at, config: join(homedir(), ".config", "ponos") })).toThrow(RealStateRefused)
})

const OLD = `# ponos — configuration

[runner]
language = "fr"
max_load_per_core = 2
force_validated_code = true

# Projects whose repository cannot be guessed.
[projects]
"Site vitrine" = "~/workspace/site"
Ghost = "~/workspace/ghost"

[web]
token = "a-token-of-the-console"
port = 8787

[vault]
provider = "env"

[vault.projects]
"Site vitrine" = ["NPM_TOKEN", "OTHER_KEY", "PONOS_WEB_TOKEN"]
`

test("an old file is converted, its projects' tables going to their settings", () => {
  const { at, path, file, read } = configuration(OLD)
  const on = board(at.state)
  const site = new Pages(on, (text) => text).create("projects", "Site vitrine")
  const own = new ProjectSettings(on)
  own.setVault(site, "Site vitrine", { NPM_TOKEN: "hermez/npm" })

  const done = convertConfig(file, on)
  expect(read()).toBe(
    '# ponos — configuration\n\n[runner]\nforce_validated = ["code"]\nlanguage = "fr"\n\n' +
      '[web]\nport = 8787\n\n[vault]\nprovider = "env"\n',
  )
  expect(statSync(path).mode & 0o777).toBe(0o640)
  expect(done.backup).toBe(`${path}.old.bak`)
  const kept = readFileSync(`${path}.old.bak`, "utf8")
  expect(kept).toContain("max_load_per_core")
  expect(kept).not.toContain("a-token-of-the-console")
  expect(own.path(site)).toBe("~/workspace/site")
  expect(own.vault(site)).toEqual({ NPM_TOKEN: "hermez/npm", OTHER_KEY: "OTHER_KEY" })
  expect(done.moved).toEqual(
    expect.arrayContaining(["web.token → Ponos's vault", 'projects."Site vitrine" → the Settings tab of Site vitrine']),
  )
  expect(done.removed).toContain("runner.max_load_per_core")
  expect(done.notes.join("\n")).toContain('projects."Ghost": no project of that name')
  expect(done.notes.join("\n")).toContain("PONOS_WEB_TOKEN is the runner's own")
  expect(file.load().web.token).toBe("a-token-of-the-console")

  expect(convertConfig(file, on)).toEqual({ moved: [], removed: [], notes: [], backup: null })
})
