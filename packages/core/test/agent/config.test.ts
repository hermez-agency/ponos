import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, expect, test } from "vitest"

import {
  type Config,
  ConfigError,
  configPath,
  consoleUrl,
  converted,
  type Environment,
  exposed,
  FILE,
  forcesValidation,
  IGNORED_TABLES,
  installation,
  interfaceLanguage,
  lineOf,
  load,
  modelGrid,
  PERMISSIONS,
  readFile,
  readGithubAccess,
  readRaw,
  readSecrets,
  RESERVED_VARIABLES,
  resolvesConflicts,
  RETIRED,
  RETIRED_TABLES,
  scrubbed,
  SECRETS,
  type Stored,
  subtypeShiftName,
  writeLine,
} from "../../src/agent/index.ts"

const EXAMPLE = readFileSync(new URL("../../../../config.example.toml", import.meta.url), "utf8")

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "ponos-config-"))
})
afterEach(() => rmSync(folder, { recursive: true }))

interface Around {
  environment?: Environment
  secrets?: Stored
  remember?: (value: string) => void
}

function config(text: string, { environment = {}, secrets = {}, remember = () => {} }: Around = {}): Config {
  const path = join(folder, "config.toml")
  writeFileSync(path, text)
  return load({ path, secrets, remember, machine: installation({ HOME: "/home/me", ...environment }) })
}

/** What `load` says of that file, one line each — it must not load. */
function refused(text: string): string[] {
  try {
    config(text)
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return error.message.split("\n").map((line) => line.trim().replace(`${folder}/config.toml, `, ""))
  }
  throw new Error(`loaded: ${text}`)
}

const OLDER = "ponos config converts a file an older version wrote"

// -- tests/test_schema.py

/** Every key of the file as a path; a table whose keys are its own to choose counts as one. */
function keys(parts: object, prefix: string[] = []): string[] {
  return Object.entries(parts).flatMap(([name, part]: [string, object]) =>
    "parts" in part ? keys(part.parts as object, [...prefix, name]) : [[...prefix, name].join(".")],
  )
}

/** Every key the example names, commented out or not. */
function documented(): string[] {
  const found = new Set<string>()
  let table = ""
  for (const line of EXAMPLE.split("\n")) {
    const header = /^(?:#\s?)?\[([A-Za-z0-9_.\-" ]+)\]\s*$/.exec(line)?.[1]
    const key = /^(?:#\s?)?("[^"]*"|[A-Za-z0-9_-]+)\s*=\s*(?:"|'|\[|true\b|false\b|-?\d)/.exec(line)?.[1]
    if (header) table = header.replaceAll('"', "")
    const free = ["browsers", "github"].find((name) => table === name || table.startsWith(`${name}.`))
    if (free && (header || key)) found.add(free)
    else if (key) found.add(`${table}.${key}`)
  }
  return [...found]
}

test("every key the example documents is one the schema reads, and back", () => {
  const modelled = keys(FILE.parts)
  expect(documented().toSorted()).toEqual(modelled.toSorted())
  expect(modelled.length).toBeLessThanOrEqual(70)
})

test("a retired key still in a file is refused and named", () => {
  for (const [table, retired] of Object.entries(RETIRED)) {
    for (const key of retired) {
      const [said = "", ...more] = refused(`[${table}]\n${key} = 999\n`)
      expect(said.startsWith(`line 2: ${table}.${key} is not a key of config.toml`), said).toBe(true)
      expect(said.endsWith(OLDER)).toBe(true)
      expect(more).toEqual([])
    }
  }
  for (const table of RETIRED_TABLES) {
    if (table === "notion" || IGNORED_TABLES.includes(table)) continue
    expect(refused(`[${table}]\nanything = 1\n`)[0]).toMatch(`line 1: [${table}] is not a table of config.toml`)
  }
})

test("an old voice configuration still loads", () => {
  const loaded = config(
    '[speech]\nenabled = false\nvoice_en = "x"\n\n[install]\nextras = ["voice"]\n\n[runner]\nmax_concurrent = 4\n',
  )
  expect(loaded.runner.max_concurrent).toBe(4)
  expect(loaded.install.extras).toEqual(["voice"])
  expect(refused("[speech]\nspeed = 100\n\n[runner]\nnonsense = 1\n")[0]).toMatch(
    "line 5: runner.nonsense is not a key",
  )
})

test("a Notion table is refused in its own words", () => {
  const [said] = refused('# mine\n[notion]\ntoken = "x"\n[notion.pages]\ncontext = "Soul"\n')
  expect(said).toMatch("line 2: [notion] — Ponos no longer works with Notion")
  expect(said).toMatch("Remove this table")
  expect(said).toMatch("ponos config does")
})

test("the example reads, and gives the defaults", () => {
  const nothing = config("")
  const example = config(EXAMPLE)
  // The channels hold what the file writes, blanks included.
  expect({ ...example, notify: nothing.notify }).toEqual(nothing)
  expect(example.runner.workspace_root).toBe("/home/me/workspace")
})

test("the tolerances of the old loader are kept", () => {
  const { runner } = config(
    '[runner]\nupdate_channel = "mian"\ninterval_seconds = 0\nmerge_method = "Squash "\n' +
      'timeout_minutes = 12.9\nideas_scope = "nonsense"\nideas_day = "friday"\nunblock = "yes"\n',
  )
  expect(runner).toMatchObject({
    update_channel: "release",
    interval_seconds: 1,
    merge_method: "squash",
    timeout_minutes: 12,
    ideas_scope: "all",
    ideas_day: "Friday",
    unblock: true,
  })
  const loaded = config(
    '[budget]\ndaily_usd = ""\nper_ticket_usd = -3\n[claude]\nprovider = "anthropic"\n' +
      '[notify]\nevents = ["blocked", "never"]\n[notify.telegram]\nchat = -100123\nallowed_users = [1, 2]\n',
  )
  expect(loaded.budget).toMatchObject({ daily_usd: 0, per_ticket_usd: 0 })
  expect(loaded.claude.provider).toBe("")
  expect(loaded.notify.events).toEqual(["blocked"])
  expect(loaded.notify.telegram).toEqual({ chat: "-100123", allowed_users: "1,2" })
})

test("a value no rule reads names its key and its line", () => {
  const said = refused(
    '[runner]\n# how often\ninterval_seconds = 60\nunblock = "perhaps"\n\n[web]\nport = "eighty"\n\n' +
      '[notify]\nreplies = true\nevents = "blocked"\nnot_a_key = "yes"\n',
  )
  expect(said).toEqual([
    "line 4: runner.unblock = 'perhaps' — Input should be a valid boolean, unable to interpret input",
    "line 7: web.port = 'eighty' — Input should be a valid integer, unable to parse string as an integer",
    `line 10: notify.replies is not a key of config.toml — ${OLDER}`,
    "line 11: notify.events = 'blocked' — Input should be a valid tuple",
    `line 12: notify.not_a_key is not a key of config.toml — ${OLDER}`,
  ])
})

test("a key or a table nobody reads is refused with its line and what it was meant to be", () => {
  expect(
    refused(
      "[runner]\nmax_concurent = 4\ninterval_seconds = 30\n\n[runer]\ninterval_seconds = 60\n\n" +
        '[notify.telegram]\nchatt = 42\n\n[projects]\nAnything = "~/anything"\n\n[web]\nnothing_like_it = 1\n',
    ),
  ).toEqual([
    `line 2: runner.max_concurent is not a key of config.toml (did you mean runner.max_concurrent?) — ${OLDER}`,
    `line 5: [runer] is not a table of config.toml (did you mean runner?) — ${OLDER}`,
    `line 9: notify.telegram.chatt is not a key of config.toml (did you mean notify.telegram.chat?) — ${OLDER}`,
    `line 11: [projects] is not a table of config.toml — ${OLDER}`,
    `line 15: web.nothing_like_it is not a key of config.toml — ${OLDER}`,
  ])
})

test("a table written as a value is named by its line", () => {
  const text = 'web = "loopback"\n[runner]\n'
  expect(lineOf(text, ["web"])).toBe(1)
  expect(lineOf(text, ["runner", "interval_seconds"])).toBe(2)
  expect(lineOf('[notify.telegram]\n"chat" = 1\n', ["notify", "telegram", "chat"])).toBe(2)
  expect(lineOf("[runner]\n", ["web", "port"])).toBe(0)
})

test("a file that is no TOML, or is not there, is said", () => {
  expect(refused("[web\n")[0]).toMatch(/config\.toml is not valid TOML: .+ \(at line 1, column \d+\)/)
  expect(() => load({ path: join(folder, "none.toml"), secrets: {} })).toThrow("configuration not found")
  expect(readRaw(join(folder, "none.toml"))).toEqual({})
  const [text, path] = ["[web]\nport = []\n", "c.toml"]
  expect(() => readFile({ web: { port: [] } }, text, path)).toThrow("c.toml, line 2: web.port = [] — ")
})

// -- tests/test_config.py

function method(written: string): string {
  return config(`[runner]\nmerge_method = "${written}"\n`).runner.merge_method
}

test("a merge method gh would refuse never reaches it", () => {
  expect(["rebase", "MERGE", "fast-forward"].map(method)).toEqual(["rebase", "merge", "squash"])
})

test("nothing is validated unread until the file names its type", () => {
  const kinds = ["code", "writing", "external", "publication", "diagnostic", ""] as const
  const forced = (text: string) => {
    const { runner } = config(text)
    return kinds.filter((kind) => forcesValidation(runner, kind))
  }
  expect(forced("")).toEqual([])
  expect(forced('[runner]\nforce_validated = ["code", "Publication", "nonsense"]\n')).toEqual(["code", "publication"])
  expect(refused("[runner]\nforce_validated_code = true\n")[0]).toMatch("line 2: runner.force_validated_code is not")
})

test("what is no key of the file is the constant it was", () => {
  const { runner, web } = config("[runner]\nauto_update = false\ninterval_seconds = 10\n")
  expect(runner).toMatchObject({
    auto_update: false,
    interval_seconds: 10,
    update_interval_seconds: 3600,
    credit_reserve_percent: 5,
    max_concurrent_per_project: 2,
    push: true,
    unblock_interval_seconds: 21_600,
  })
  expect(web).toMatchObject({ port: 8787, chat_max_turns: 3 })
  expect(subtypeShiftName(runner, "docs")).toBe("lower")
  expect(subtypeShiftName(runner, "security")).toBe("higher")
  expect(modelGrid(runner).models).toEqual({ light: "haiku", standard: "sonnet", heavy: "opus", heaviest: "opus" })
  expect(resolvesConflicts({ ...runner, resolve_conflicts_except: "Site, Été" }, " été ")).toBe(false)
  expect(resolvesConflicts(runner, "Site")).toBe(true)
})

function language(text: string, environment: Environment = {}): string {
  return interfaceLanguage(config(text, { environment }).runner)
}

test("the console opens in its own language, else in the reports', else the deployment's", () => {
  expect(language('[runner]\nlanguage = "fr"\napp_language = "en"\n')).toBe("en")
  expect(language('[runner]\nlanguage = "fr"\n', { PONOS_LANGUAGE: "en" })).toBe("fr")
  expect(language("", { PONOS_LANGUAGE: "fr" })).toBe("fr")
  expect(language("")).toBe("")
})

test("the console's sign-in may live in the environment rather than the file", () => {
  const text = '[web]\nemail = "file@example.com"\n'
  const secrets = { PONOS_WEB_PASSWORD: "typed" }
  expect(config(text, { secrets }).web).toMatchObject({ email: "file@example.com", password: "typed" })
  const environment = { PONOS_WEB_EMAIL: "unit@example.com", PONOS_WEB_PASSWORD: "from the unit\n" }
  expect(config(text, { secrets, environment }).web).toMatchObject({
    email: "unit@example.com",
    password: "from the unit",
  })
})

test("the console's trusted proxies come from the environment", () => {
  expect(config("").web.trusted_proxies).toEqual(["127.0.0.1", "::1"])
  const environment = { PONOS_WEB_TRUSTED_PROXIES: " 10.0.1.5, ,10.0.2.0/24 " }
  expect(config("", { environment }).web.trusted_proxies).toEqual(["10.0.1.5", "10.0.2.0/24"])
})

const LEAKED =
  '[web]\ntoken = "tok"\npassword = "pw"\n[claude]\napi_key = "sk-ant-x"\n' +
  '[openrouter]\nkey = "sk-or-x"\n[github_access]\ntoken = "github_pat_x"\n' +
  '[notify.telegram]\ntoken = "123:abc"\nchat = "42"\n[notify.slack]\ntoken = "xoxb-1"\n' +
  '[machine]\nsecond_factor = "JBSWY3DPEHPK3PXP"\n'

test("a secret left in config.toml is never read, and is said to be there", () => {
  const loaded = config(LEAKED)
  expect([loaded.web.token, loaded.web.password, loaded.claude.api_key]).toEqual(["", "", ""])
  expect([loaded.openrouter.key, loaded.github_access.token, loaded.machine.second_factor]).toEqual(["", "", ""])
  expect(loaded.notify).toMatchObject({ telegram: { chat: "42" }, slack: {} })
  expect(loaded.exposed.toSorted()).toEqual(Object.keys(SECRETS).toSorted())
  expect(config('[web]\ntoken = ""\n').exposed).toEqual([])

  writeFileSync(join(folder, "config.toml"), LEAKED)
  expect(scrubbed(LEAKED, exposed(readRaw(join(folder, "config.toml"))))).toBe(
    '[web]\n[claude]\n[openrouter]\n[github_access]\n[notify.telegram]\nchat = "42"\n[notify.slack]\n[machine]\n',
  )
})

test("a typed key wins over the environment, and the environment over a password", () => {
  const remembered: string[] = []
  const loaded = config("", {
    secrets: { ANTHROPIC_API_KEY: "typed", PONOS_WEB_PASSWORD: "typed too" },
    environment: {
      ANTHROPIC_API_KEY: "composed",
      PONOS_WEB_PASSWORD: "from the unit",
      PONOS_SLACK_TOKEN: "xoxb-env",
    },
    remember: (value) => remembered.push(value),
  })
  expect(loaded.claude.api_key).toBe("typed")
  expect(loaded.web.password).toBe("from the unit")
  expect(loaded.notify.slack).toEqual({ token: "xoxb-env" })
  // The one that loses is no less a secret: every value read is masked.
  expect(remembered.toSorted()).toEqual(["composed", "from the unit", "typed", "typed too", "xoxb-env"])
  expect(RESERVED_VARIABLES).toContain("PONOS_VAULT_KEY")
})

test("an old secrets.env is read the way a shell read it", () => {
  expect(
    readSecrets(
      "# mine\nexport OTHER='kept'\n" +
        'PONOS_WEB_PASSWORD="a \\"quoted\\" pass \\$HOME \\`x\\` \\\\ end"\nPONOS_WEB_TOKEN=t0k\n',
    ),
  ).toEqual({ OTHER: "kept", PONOS_WEB_PASSWORD: 'a "quoted" pass $HOME `x` \\ end', PONOS_WEB_TOKEN: "t0k" })
})

test("the permissions of a file that says nothing are the defaults, and an empty list is an answer", () => {
  expect(config("").permissions).toEqual(PERMISSIONS)
  expect(config('[permissions]\nallowed = [" relancer une CI ", ""]\nask = []\n').permissions).toEqual({
    allowed: ["relancer une CI"],
    ask: [],
  })
})

// -- what only a container, or this machine, says

test("a container brings its screen and its browser profiles, and the file's come first", () => {
  const environment = {
    PONOS_CONTAINER: "1",
    DISPLAY: ":7.0",
    PONOS_BROWSER_PROFILES: "Perso Work a/b",
    PONOS_PROFILES: "/profiles",
  }
  const text = '[browsers.Perso]\nfolder = "~/chrome/"\nidentity = "moi"\n'
  const loaded = config(text, { environment })
  expect(loaded.machine.desktop).toBe("127.0.0.1:5907")
  expect(loaded.browsers.profiles).toEqual({
    perso: { name: "perso", folder: "/home/me/chrome", identity: "moi" },
    work: { name: "work", folder: "/profiles/Work", identity: "" },
  })
  const machine = config(text)
  expect(machine.machine.desktop).toBe("")
  expect(Object.keys(machine.browsers.profiles)).toEqual(["perso"])
  expect(refused('[browsers."a b"]\n')[0]).toMatch("'a b' is no profile name: letters, digits, - and _ only")
})

function networks(written: string): readonly string[] {
  return config(`[machine]\nnetworks = ${written}\n`).machine.networks
}

test("a network is read as what it covers, and a typo is refused", () => {
  expect(networks('["10.0.0.7/24", "1.2.3.4/255.255.0.0", "2001:DB8:0:0::5/64", "::1"]')).toEqual([
    "10.0.0.0/24",
    "1.2.0.0/16",
    "2001:db8::/64",
    "::1/128",
  ])
  expect(networks('"192.168.1.9"')).toEqual(["192.168.1.9/32"])
  expect(refused('[machine]\nnetworks = ["10.0.0/8"]\n')[0]).toMatch("'10.0.0/8' is no address nor network")
})

test("the links Ponos writes go where the console is reached", () => {
  expect(consoleUrl(config('[web]\nurl = "https://ponos.example/"\n'))).toBe("https://ponos.example")
  expect(consoleUrl(config('[web]\nhost = "0.0.0.0"\nport = 9000\n'))).toBe("http://127.0.0.1:9000")
})

test("GitHub's access is read again leniently, and an unknown vault is said", () => {
  const secrets = { PONOS_GITHUB_TOKEN: "pat" }
  expect(readGithubAccess({ github_access: { mode: "TOKEN" } }, { secrets })).toEqual({
    mode: "token",
    token: "pat",
    token_item: "",
  })
  expect(readGithubAccess({ github_access: { mode: "app", nope: 1 } }, { secrets }).mode).toBe("")
  expect(config('[vault]\nprovider = "lastpass"\n').vault.problems[0]).toBe(
    "vault.provider = 'lastpass' is none of env, keyring, pass, bitwarden, ponos",
  )
})

test("the file is where the installation, or PONOS_CONFIG, says", () => {
  expect(configPath(installation({ HOME: "/home/me" }))).toBe("/home/me/.config/ponos/config.toml")
  expect(configPath(installation({ HOME: "/home/me", XDG_CONFIG_HOME: "/etc/x" }))).toBe("/etc/x/ponos/config.toml")
  expect(configPath(installation({ HOME: "/home/me", PONOS_CONFIG: "/tmp/c.toml" }))).toBe("/tmp/c.toml")
})

// -- one line of the file, written

test("a line is edited where it is, added under its table, or removed with nothing around it", () => {
  const text = '# mine\n[web]\n# the door\nport = 1 # here\n\n[runner]\nmodel = "x"\n'
  expect(writeLine(text, "web", "port", 2)).toBe(text.replace("port = 1 # here", "port = 2"))
  expect(writeLine(text, "web", "port", null)).toBe(text.replace("port = 1 # here\n", ""))
  expect(writeLine(text, "web", "host", 'a"b\n')).toContain('[web]\nhost = "a\\"b\\n"\n# the door')
  expect(writeLine(text, "notify.slack", "channel", "infra")).toBe(`${text}\n[notify.slack]\nchannel = "infra"\n`)
  expect(writeLine(text, "nope", "port", null)).toBe(text)
})

// -- tests/test_conversion.py

const OLD = `# ponos — configuration

[runner]
language = "fr"
max_load_per_core = 2
worktree_exclude = [
  "node_modules",
  "dist",
]
force_validated_code = true
force_validated_writing = false
model = ""

# Projects whose repository cannot be guessed.
[projects]
"Site vitrine" = "~/workspace/site"
Ghost = "~/workspace/ghost"

# Slack, for the questions.
[notify.slack]
channel = "infra"
default_project = "Ponos"

[web]
token = "a-token-of-the-console"
poll_seconds = 5
port = 8787

[openrouter]
base_url = "https://openrouter.ai/api/v1"

[notion]
workspace = "x"

[notion.pages]
tickets = "y"

[vault]
provider = "env"

[vault.projects]
"Site vitrine" = ["NPM_TOKEN", "PONOS_STOLEN"]
`

const CONVERTED = `# ponos — configuration

[runner]
force_validated = ["code"]
language = "fr"
model = ""

# Slack, for the questions.
[notify.slack]
channel = "infra"

[web]
port = 8787

[vault]
provider = "env"
`

test("an old file is refused until it is converted, then reads", () => {
  expect(refused(OLD)[0]).toMatch("line 32: [notion]")
  expect(refused(OLD.split("[notion]")[0] ?? "")[0]).toMatch("line 5: runner.max_load_per_core is not a key")
  const done = converted(scrubbed(OLD, ["web.token"]), "config.toml")
  expect(done.text).toBe(CONVERTED)
  expect(done.projects).toEqual({ "Site vitrine": "~/workspace/site", Ghost: "~/workspace/ghost" })
  expect(done.vaultProjects).toEqual({ "Site vitrine": ["NPM_TOKEN", "PONOS_STOLEN"] })
  expect(done.moved).toEqual(['runner.force_validated_<type> → runner.force_validated = ["code"]'])
  expect(done.removed).toEqual(
    expect.arrayContaining(["runner.max_load_per_core", "runner.worktree_exclude", "[notion]"]),
  )
  const loaded = config(done.text)
  expect(forcesValidation(loaded.runner, "code") && !forcesValidation(loaded.runner, "writing")).toBe(true)
  expect(loaded.notify.slack["channel"]).toBe("infra")
})

test("a file already in today's format is left as it is", () => {
  expect(converted(CONVERTED, "c")).toEqual({
    text: CONVERTED,
    moved: [],
    removed: [],
    projects: {},
    vaultProjects: {},
  })
})

test("an empty projects table goes with its comment, and is said", () => {
  const done = converted('[runner]\nmodel = ""\n\n# Projects, by name.\n[projects]\n# "A" = "~/a"\n', "c")
  expect(done.removed).toEqual(["[projects], empty"])
  expect(done.text).toBe('[runner]\nmodel = ""\n')
})

test("a key nobody ever read is left for the person to correct", () => {
  const done = converted("[runner]\nmax_concurent = 4\nfetch = true\n", "c")
  expect(done.removed).toEqual(["runner.fetch"])
  expect(done.text).toBe("[runner]\nmax_concurent = 4\n")
  expect(refused(done.text)[0]).toMatch("line 2: runner.max_concurent is not a key")
})
