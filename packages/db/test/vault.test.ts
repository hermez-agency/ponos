/** `test_vault_store.py`, `test_vault.py`: what is sealed, what opens it, and what is masked. */

import { chmodSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect, test } from "vitest"

import {
  decodedKey,
  encodedKey,
  installedKeyring,
  NoSuchEntry,
  normalizedName,
  providers,
  readSecretsOf,
  Refused,
  secretTool,
  type Vault,
  VaultError,
  vaultProblem,
  whereIs,
} from "../src/index.ts"
import { fakeKeyring, folder, home, vault } from "./support.ts"

const SECRET = "tok-0123456789-abcdef"

function token(on: Vault, name = "NPM_TOKEN", projects: string[] = ["Leadz"], url = "") {
  return on.create({ name, kind: "token", values: { value: SECRET }, projects, url })
}

/** Change the file behind the vault's back. */
function byHand(on: Vault, statement: string): void {
  const client = new DatabaseSync(on.path)
  client.exec(statement)
  client.close()
}

/** The field and the words a write is refused with. */
function refusal(work: () => unknown): string {
  try {
    work()
  } catch (error) {
    if (error instanceof Refused) return `${error.field}: ${error.message}`
    throw error
  }
  return ""
}

test("no value is kept in clear, and one moved or edited by hand opens nothing", () => {
  const on = vault(home())
  const entry = token(on)
  expect(entry).toMatchObject({ print: "…cdef", variables: ["NPM_TOKEN"], url_variable: "" })
  expect(statSync(on.path).mode & 0o777).toBe(0o600)
  expect(readFileSync(on.path).includes(SECRET)).toBe(false)
  expect(on.value("NPM_TOKEN")).toBe(SECRET)
  for (const change of ["projects = '[\"Leadz\", \"Autre\"]'", "projects = '[\"*\"]'", "url = 'https://evil.dev'", "name = 'OTHER'"]) {
    const other = vault(home())
    token(other)
    byHand(other, `UPDATE entries SET ${change}`)
    const variable = change.startsWith("name") ? "OTHER" : "NPM_TOKEN"
    expect(() => other.value(variable), change).toThrow(/changed, or moved/)
    expect([other.values(), other.addresses("Leadz")]).toEqual([[], {}])
  }
})

test("a vault never used is not created by reading it", () => {
  const on = vault(home())
  expect([on.entries(), on.value("X"), on.own(), on.problem(), on.granted("Leadz"), on.keepOwn({ A: "" })]).toEqual(
    [[], "", {}, "", {}, []],
  )
  expect(existsSync(on.path)).toBe(false)
  expect(() => on.revoke("x")).toThrow(NoSuchEntry)
  expect(() => on.history("x")).toThrow(NoSuchEntry)
})

test("an entry is changed, given and revoked, each said in its journal and never with a value", () => {
  const on = vault(home())
  const { id } = on.create({ name: "Dokploy", kind: "login", values: { user: "admin", password: SECRET }, projects: [] }, "Zoé")
  on.change(id, { values: { user: "admin", password: `${SECRET}!` } })
  on.change(id, { projects: ["Ponos", "leadz", "Ponos"] }, "Zoé")
  on.change("DOKPLOY", { url: "dokploy.dev:3000" })
  on.change(id, { description: "Serveur" })
  on.used(["DOKPLOY_USER", "DOKPLOY_PASSWORD"], "PON-1", "Leadz")
  on.signedIn("DOKPLOY", "PON-1", "Leadz", "login")
  expect(on.value("DOKPLOY")).toBe(`${SECRET}!`)
  expect(on.entries()).toMatchObject([{ projects: ["leadz", "Ponos"], url: "https://dokploy.dev:3000", last_ticket: "PON-1" }])
  const moments = on.history(id)
  expect(moments.map((one) => one.action)).toEqual(["login", "read", "described", "url", "projects", "replaced", "created"])
  expect(JSON.stringify(moments)).not.toContain(SECRET)
  expect(on.logins("LEADZ")).toEqual({ DOKPLOY: "https://dokploy.dev:3000" })
  on.revoke(id)
  expect([on.entries(), on.value("DOKPLOY_PASSWORD")]).toEqual([[], ""])
  expect(() => on.history(id)).toThrow(NoSuchEntry)
  expect(on.events().map((one) => one.action)).toEqual(["revoked", "replaced", "created"])
})

test("an entry is refused in its own words, under the field it is about", () => {
  const on = vault(home())
  const names = { "umami login": "UMAMI_LOGIN", Umämi: "UMAMI", "  api.key -- v2  ": "API_KEY_V2", a__b: "A_B", "2fa": "_2FA", "---": "" }
  for (const [typed, made] of Object.entries(names)) expect(normalizedName(typed)).toBe(made)
  token(on, "umami login")
  const refused = (given: Partial<Parameters<Vault["create"]>[0]>) =>
    refusal(() => on.create({ name: "FINE", kind: "token", values: { value: SECRET }, projects: [], ...given }))
  expect(refused({ name: " -- " })).toBe("name: Give the entry a name, in letters or digits: UMAMI, say.")
  expect(refused({ name: "anthropic-api-key" })).toContain("ANTHROPIC_API_KEY is Ponos's own")
  expect(refused({ name: "PONOS_ANYTHING" })).toContain("is Ponos's own")
  expect(refused({ name: "Umami-Login" })).toBe("name: This name is already given by the entry UMAMI_LOGIN: choose another one.")
  expect(refused({ kind: "secret" })).toContain("kind: An entry is one of token, login, note.")
  expect(refused({ values: { value: "abc" } })).toContain("value: The value needs at least 6 characters")
  expect(refused({ kind: "login", values: { user: "admin", password: "abc" } })).toContain("password: The password needs")
  expect(refused({ kind: "login", values: { user: " ", password: SECRET } })).toBe("user: Type the user name.")
  for (const wrong of ["soon", "2026-02-30"]) expect(refused({ expires: wrong })).toContain("expires: ")
  for (const wrong of ["javascript:alert(1)", "ftp://a.dev", "https://", "https:///a", "a b.dev", "https://a.dev:99999"]) {
    expect(refused({ url: wrong }), wrong).toContain("is not the address of a site")
  }
  // An address's variable is no other entry's.
  token(on, "SITE", [], "site.dev")
  expect(refused({ name: "SITE_URL" })).toContain("already given by the entry SITE")
})

test("a key reaches the project it is granted to, or every one, and no other", () => {
  const on = vault(home())
  token(on, "LEADZ_KEY", ["Leadz"], "leadz.dev")
  token(on, "ALL_KEY", ["*", "Leadz"])
  token(on, "NOBODY_KEY", [])
  expect(on.granted("leadz")).toEqual({ ALL_KEY: "ponos:ALL_KEY", LEADZ_KEY: "ponos:LEADZ_KEY" })
  expect(on.granted("Sans projet")).toEqual({ ALL_KEY: "ponos:ALL_KEY" })
  expect(on.granted("")).toEqual({})
  expect([on.addresses("Leadz"), on.addresses("Autre")]).toEqual([{ LEADZ_KEY_URL: "https://leadz.dev" }, {}])
})

test("the key is in the keyring, or the environment, or a file, and a rotation replaces it there", () => {
  const keyring = fakeKeyring()
  const first = vault(home(), keyring)
  token(first)
  expect([first.keys.whereabouts().source, existsSync(first.keys.path)]).toEqual(["keyring", false])
  const before = keyring.held.get("master")
  expect(first.rotate().entries).toBe(1)
  expect([...keyring.held.keys()]).toEqual(["master"])
  expect(keyring.held.get("master")).not.toBe(before)
  expect(first.value("NPM_TOKEN")).toBe(SECRET)

  const at = home()
  const given = vault({ ...at, environment: { ...at.environment, PONOS_VAULT_KEY: encodedKey(Buffer.alloc(32, 7)) } })
  token(given)
  const { key } = given.rotate()
  expect([key.source, existsSync(given.keys.path)]).toEqual(["env", false])
  expect(given.problem()).toContain("does not open this vault")
  const withKey = (text: string) => vault({ ...at, environment: { ...at.environment, PONOS_VAULT_KEY: text } })
  expect(withKey(encodedKey(key.raw)).value("NPM_TOKEN")).toBe(SECRET)
  expect(withKey(key.raw.toString("hex")).value("NPM_TOKEN")).toBe(SECRET)
  expect(withKey("not a key").problem()).toContain("32 bytes")
  // Never a new key for an old vault.
  expect(vault(at).problem()).toContain("key is missing")
  expect(() => token(vault(at), "OTHER")).toThrow(VaultError)

  const filed = vault(home())
  token(filed)
  filed.rotate()
  expect(statSync(filed.keys.path).mode & 0o777).toBe(0o600)
  expect([filed.value("NPM_TOKEN"), existsSync(`${filed.keys.path}.pending`)]).toEqual([SECRET, false])
})

test("a rotation cut short leaves a key that opens the vault", () => {
  const on = vault(home())
  token(on)
  const old = readFileSync(on.keys.path)
  const { key } = on.rotate()
  // As if it had stopped after the vault was rewritten and before the key was kept.
  writeFileSync(`${on.keys.path}.pending`, encodedKey(key.raw))
  writeFileSync(on.keys.path, old)
  expect(on.value("NPM_TOKEN")).toBe(SECRET)
  expect(decodedKey(readFileSync(on.keys.path, "utf8")).equals(key.raw)).toBe(true)
})

test("a key brought from another machine is kept where this one keeps its own", () => {
  const raw = Buffer.alloc(32, 3)
  const on = vault(home())
  expect(on.keys.adopt(raw, { apply: false })).toBe(on.keys.path)
  expect(existsSync(on.keys.path)).toBe(false)
  on.keys.adopt(raw)
  expect(on.keys.found()?.raw.equals(raw)).toBe(true)
  const at = home()
  const given = vault({ ...at, environment: { ...at.environment, PONOS_VAULT_KEY: encodedKey(Buffer.alloc(32, 7)) } })
  expect(() => given.keys.adopt(raw)).toThrow(/PONOS_VAULT_KEY is set here/)
})

test("the machine's own keyring is read and never written", () => {
  const at = home()
  const held = join(folder(), "held")
  const tool = join(at.environment["PATH"] ?? "", "secret-tool")
  writeFileSync(tool, `#!/bin/sh\necho "$@" >> ${held}\ncase "$1" in lookup) exit 1;; esac\n`)
  chmodSync(tool, 0o755)
  const environment = { ...at.environment, PATH: `${at.environment["PATH"]}:/usr/bin:/bin` }
  const on = vault({ ...at, environment }, installedKeyring(environment))
  token(on)
  on.rotate()
  expect(on.keys.whereabouts().source).toBe("file")
  expect(readFileSync(held, "utf8")).not.toMatch(/store|clear/)
  // What PON-882 turns on: the same, written.
  expect(secretTool(environment).write("pending", "x")).toBe(true)
  expect(readFileSync(held, "utf8")).toContain("store --label=Ponos vault key (pending) service ponos-vault key pending")
})

test("Ponos's own secrets are no entry, and are read again only when the file changes", () => {
  const on = vault(home())
  expect(on.keepOwn({ B_TOKEN: " b-secret ", A_TOKEN: "a-secret" })).toEqual(["B_TOKEN", "A_TOKEN"])
  expect(on.keepOwn({ B_TOKEN: "b-secret", A_TOKEN: null })).toEqual(["A_TOKEN"])
  expect([on.own(), on.ownNames(), on.entries(), on.granted("Leadz")]).toEqual([{ B_TOKEN: "b-secret" }, ["B_TOKEN"], [], {}])
  expect(on.masking.mask("b-secret")).toBe("••••")
  rmSync(on.keys.path)
  expect(on.own()).toEqual({ B_TOKEN: "b-secret" })
  byHand(on, "UPDATE own SET updated = 'later on'")
  expect(() => on.own()).toThrow(/key is missing/)
})

test("what expires is said, before and after", () => {
  const on = vault(home())
  const dated = (name: string, expires: string) =>
    on.create({ name, kind: "token", values: { value: SECRET }, projects: [], expires })
  for (const [name, day] of [["PAST", "2026-01-09"], ["TODAY", "2026-01-10"], ["SOON", "2026-01-23"], ["LATER", "2026-01-24"]] as const) {
    dated(name, day)
  }
  expect(on.expiring(new Date(2026, 0, 10, 23))).toEqual({ past: ["PAST"], soon: ["SOON", "TODAY"] })
})

// -- masking -----------------------------------------------------------------

test("a secret is masked wherever it would be written, however it is spelled, whoever read it", () => {
  const at = home()
  const on = vault(at)
  const { masking } = on
  masking.remember("abc")
  masking.remember('tok"en\\é')
  expect(masking.mask("abc")).toBe("abc")
  expect(masking.mask(JSON.stringify({ x: 'tok"en\\é' }))).toBe('{"x":"••••"}')
  expect(masking.mask(String.raw`{"x": "tok\"en\\\u00e9"}`)).toBe('{"x": "••••"}')
  // Written by another process: the file says it changed.
  vault(at).create({ name: "UMAMI", kind: "login", values: { user: "administrator", password: SECRET }, projects: [] })
  expect(masking.masked({ a: [`x ${SECRET}!`, 3], b: { c: "administrator" } })).toEqual({
    a: ["x ••••!", 3],
    b: { c: "administrator" },
  })
  expect(masking.forms()).toContain(SECRET)
  const path = join(folder(), "x.err")
  writeFileSync(path, `auth failed for ${SECRET}\n`)
  masking.scrub(path)
  expect(readFileSync(path, "utf8")).toBe("auth failed for ••••\n")
  // A vault that cannot be opened any more masks what it masked.
  rmSync(on.keys.path)
  byHand(on, "UPDATE entries SET description = 'changed'")
  expect(masking.mask(SECRET)).toBe("••••")
})

// -- the providers -----------------------------------------------------------

test("each provider reads a secret, and tells a missing one from a locked vault", () => {
  const at = home()
  const on = vault(at)
  on.create({ name: "UMAMI", kind: "login", values: { user: "bob", password: SECRET }, projects: ["*"] })
  const bin = at.environment["PATH"] ?? ""
  const tool = (name: string, script: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${script}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  tool("secret-tool", `[ "$*" = "lookup service ponos username NPM" ] && printf 'from-keyring\\n' || { [ "$3" = "b=c" ] && printf 'by-attribute' || exit 1; }`)
  tool("pass", `[ "$2" = "hermez/npm" ] && printf 'from-pass\\nuser: x\\n' || { echo "$2 is not in the password store." >&2; exit 1; }`)
  tool("bw", `[ "$BW_SESSION" = "open" ] || exit 3; [ "$3" = "npm" ] && echo from-bitwarden || { echo "Not found." >&2; exit 1; }`)
  const from = providers(on, { ...at.environment, SHORT_USER: "abc", KEY: "from-env" }, { STORED: "from-stored" })
  expect(["KEY", "STORED", "NONE"].map(from.env.read)).toEqual(["from-env", "from-stored", ""])
  expect(["NPM", "a=b=c", "NONE"].map(from.keyring.read)).toEqual(["from-keyring", "by-attribute", ""])
  expect(["hermez/npm", "none"].map(from.pass.read)).toEqual(["from-pass", ""])
  expect(() => from.bitwarden.read("npm")).toThrow("bw is locked")
  const unlocked = providers(on, at.environment, { BW_SESSION: "open" })
  expect(["npm", "none"].map(unlocked.bitwarden.read)).toEqual(["from-bitwarden", ""])
  expect(from.pass.unavailable()).toBe("")
  rmSync(join(bin, "pass"))
  expect(from.pass.unavailable()).toBe("pass is not installed")

  const heard: string[] = []
  const granted = {
    ...on.granted("Leadz"),
    A: "KEY",
    B: "pass:x",
    C: "SHORT_USER",
    D: "NONE",
  }
  expect(readSecretsOf(granted, "env", from, (value) => heard.push(value))).toEqual({
    values: { UMAMI_USER: "bob", UMAMI_PASSWORD: SECRET, A: "from-env" },
    missing: ["B (pass: pass is not installed)", "C (env: too short to be masked)", "D (env: no such item)"],
  })
  expect(heard).toEqual(["bob", SECRET, "from-env"])
})

test("an entry of [vault] names its provider, or not, and never a variable of the runner's", () => {
  expect(whereIs("pass:hermez/npm", "env")).toEqual({ provider: "pass", item: "hermez/npm" })
  expect(whereIs("xdg:schema x", "keyring")).toEqual({ provider: "keyring", item: "xdg:schema x" })
  expect(vaultProblem("NPM_TOKEN", "x")).toBe("")
  expect(vaultProblem("NPM-TOKEN", "x")).toContain("is not an environment variable name")
  expect(vaultProblem("ANTHROPIC_API_KEY", "x")).toContain("is the runner's own")
  expect(vaultProblem("NPM_TOKEN", " ")).toContain("names no item")
})
