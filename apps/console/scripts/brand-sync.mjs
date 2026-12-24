/*
 * brand-sync : reprend dans un produit les items du registry Hermez qu'il a
 * choisis, et signale ses copies modifiées ou en retard. Distribué par le
 * registry lui-même (item `hermez-sync`), sans dépendance : Node 20 suffit.
 *
 *   node scripts/brand-sync.mjs sync [--force]
 *   node scripts/brand-sync.mjs check
 *
 * `brand-assets.json` (écrit par le projet) dit quoi reprendre et les écarts
 * assumés ; `brand-assets.lock.json` (écrit par `sync`) note la révision de
 * Brand Assets et l'empreinte de ce qui a été installé. `check` compare les
 * fichiers à ce verrou, donc sans réseau ; le registry n'est interrogé que pour
 * annoncer une nouvelle version, ce qui ne fait jamais échouer.
 *
 * Les chemins viennent de `components.json`. La CLI shadcn a besoin d'un projet
 * à elle pour que le CSS du produit ne soit pas fusionné : elle tourne dans un
 * projet jetable, et ce qu'elle y écrit est recopié.
 *
 * Source : hermez-agency/brand-assets, `site/scripts/brand-sync.mjs`. Ne pas
 * modifier la copie d'un produit.
 */
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, relative, resolve, sep } from "node:path"
import process from "node:process"
import console from "node:console"
import { Buffer } from "node:buffer"

/* global fetch, AbortSignal */

const CONFIG = "brand-assets.json"
const LOCK = "brand-assets.lock.json"
const DEFAULT_REGISTRY = "https://hermez.dev/brand-assets/r/{name}.json"
const RAW = process.env.BRAND_ASSETS_RAW ?? "https://raw.githubusercontent.com/hermez-agency/brand-assets"
// Le nom, dans le projet jetable, de la feuille où la CLI écrit le style.
const STYLE = "brand-style.css"
const SEED = '@import "tailwindcss";\n'

class Failure extends Error {}

const args = process.argv.slice(2)
const cwdFlag = args.indexOf("--cwd")
const root = resolve((cwdFlag !== -1 && args.splice(cwdFlag, 2)[1]) || ".")
const command = args.find((arg) => !arg.startsWith("-"))

try {
  if (command === "sync") await sync(args.includes("--force"))
  else if (command === "check") await check()
  else throw new Failure("Usage : brand-sync.mjs sync [--force] | check  [--cwd <dossier>]")
} catch (error) {
  console.error(error instanceof Failure ? error.message : error)
  process.exitCode = 1
}

// --- sync -------------------------------------------------------------------

async function sync(force) {
  const config = loadConfig()
  const components = readJson("components.json")
  const registry = registryOf(components)
  const lock = existsSync(at(LOCK)) ? readJson(LOCK) : undefined

  if (lock && !force) {
    const drifted = driftOf(config, lock)
    if (drifted.length > 0) {
      throw new Failure(
        `Ces fichiers ont été modifiés depuis la dernière synchronisation, sync les écraserait :\n${list(drifted)}\n` +
          `Déclarez l'écart dans ${CONFIG}, ou relancez avec --force pour revenir à Brand Assets.`
      )
    }
  }

  const { revision } = await getJson(registry.replace("{name}", "revision"))
  const items = await resolveItems(registry, config.items)
  // `style` : une destination, ou plusieurs quand le projet a plusieurs sites.
  const stylePaths = [config.style ?? join(dirname(components.tailwind?.css || "src/styles.css"), "hermez.css")]
    .flat()
    .map(posix)

  // Tout est préparé en mémoire avant d'écrire quoi que ce soit dans le projet.
  const incoming = install(config, components, registry)
  const outputs = new Map()
  for (const [path, content] of incoming) {
    if (path === STYLE) {
      const style = Buffer.from(header(revision, config.items) + content)
      for (const target of stylePaths) outputs.set(target, style)
    } else for (const target of targetsOf(config, path)) outputs.set(target, content)
  }
  for (const file of config.visuals?.files ?? []) {
    const url = `${RAW}/${revision}/projects/${config.visuals.project}/${file}`
    outputs.set(posix(join(config.visuals.to ?? "public", file)), await getBytes(url))
  }

  const written = []
  const replaced = []
  const kept = []
  for (const [path, content] of outputs) {
    const exists = existsSync(at(path))
    if (exists && fileOverride(config, path)) {
      kept.push(path)
      continue
    }
    const next = path.endsWith(".css") && exists ? keepTokens(config, path, content.toString(), read(path)) : content
    if (exists && !lock?.files[path] && !readFileSync(at(path)).equals(Buffer.from(next))) replaced.push(path)
    mkdirSync(dirname(at(path)), { recursive: true })
    writeFileSync(at(path), next)
    written.push(path)
  }

  const targets = config.tokens ?? []
  const styleTokens = targets.length > 0 ? lastSelector(cssTokens(incoming.get(STYLE)?.toString() ?? "")) : new Map()
  if (targets.length > 0 && styleTokens.size === 0) throw new Failure("`tokens` demande l'item `hermez`, qui porte les tokens.")
  for (const path of targets) {
    writeFileSync(at(path), replaceTokens(read(path), (token) => {
      if (!/(^| )(:root|\.dark) --/.test(token.key) || tokenOverride(config, path, token.name)) return
      return styleTokens.get(shortKey(token.key))
    }))
  }

  format(config, [...written, ...targets])

  const next = { revision, chosen: config.items, items: {}, files: {}, tokens: {} }
  for (const [name, item] of items) next.items[name] = hash(JSON.stringify(item))
  for (const path of [...written, ...kept].sort()) {
    // Un fichier gardé n'a pas été écrit : le verrou retient la version de Brand Assets.
    const entry = fingerprint(path, kept.includes(path) ? outputs.get(path) : readFileSync(at(path)))
    // Un token en écart garde au verrou sa valeur de Brand Assets : retirer l'écart le signale.
    if (entry.tokens) restore(config, path, entry.tokens, new Map(cssTokens(outputs.get(path).toString()).map((t) => [t.key, t.value])))
    next.files[path] = entry
  }
  for (const path of targets) {
    next.tokens[path] = Object.fromEntries(
      cssTokens(read(path))
        .filter((token) => /(^| )(:root|\.dark) --/.test(token.key) && styleTokens.has(shortKey(token.key)))
        .map((token) => [token.key, token.value])
    )
    const upstream = Object.keys(next.tokens[path]).map((key) => [key, styleTokens.get(shortKey(key))])
    restore(config, path, next.tokens[path], new Map(upstream))
  }
  writeFileSync(at(LOCK), JSON.stringify(next, null, 2) + "\n")

  console.log(`\nSynchronisé avec Brand Assets ${short(revision)} : ${written.length} fichier(s) écrit(s), notés dans ${LOCK}.`)
  if (replaced.length > 0) console.log(`Déjà là et différents, remplacés (voir \`git diff\`) :\n${list(replaced)}`)
  if (kept.length > 0) console.log(`Gardés tels quels (écarts déclarés) :\n${list(kept)}`)
  const gone = Object.keys(lock?.files ?? {}).filter((path) => !(path in next.files))
  if (gone.length > 0) console.log(`Plus fournis par Brand Assets, à supprimer s'ils ne servent plus :\n${list(gone)}`)
  report(components, stylePaths[0], !config.style && outputs.has(stylePaths[0]), items)
}

/** Lance la CLI shadcn dans un projet jetable ; rend les fichiers qu'elle a écrits. */
function install(config, components, registry) {
  const work = mkdtempSync(join(tmpdir(), "brand-sync-"))
  try {
    writeFileSync(join(work, "package.json"), JSON.stringify({ name: "brand-sync", private: true, type: "module" }))
    writeFileSync(join(work, "tsconfig.json"), JSON.stringify({ compilerOptions: { baseUrl: ".", paths: pathsOf() } }))
    writeFileSync(
      join(work, "components.json"),
      JSON.stringify({
        ...components,
        tailwind: { ...components.tailwind, css: STYLE },
        registries: { "@hermez": registry },
      })
    )
    // La CLI veut une feuille où fusionner ; vide, elle échoue.
    writeFileSync(join(work, STYLE), SEED)

    const [bin, ...prefix] = shadcn()
    execFileSync(bin, [...prefix, "add", ...config.items.map((name) => `@hermez/${name}`), "--yes", "--overwrite"], {
      cwd: work,
      stdio: ["ignore", "inherit", "inherit"],
    })

    const ignored = new Set(["node_modules", "package.json", "package-lock.json", "tsconfig.json", "components.json"])
    const files = new Map()
    for (const entry of readdirSync(work, { recursive: true, withFileTypes: true })) {
      const path = posix(relative(work, join(entry.parentPath, entry.name)))
      if (!entry.isFile() || ignored.has(path.split("/")[0])) continue
      const content = readFileSync(join(work, path))
      if (path !== STYLE) files.set(path, content)
      // Tailwind est déjà importé par la feuille du produit.
      else if (content.toString() !== SEED) files.set(path, Buffer.from(content.toString().replace(SEED, "")))
    }
    return files
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** La CLI du projet si elle est installée, sinon celle que le gestionnaire télécharge. */
function shadcn() {
  for (const dir of ancestors()) {
    const bin = join(dir, "node_modules", ".bin", "shadcn")
    if (existsSync(bin)) return [bin]
  }
  return packageManager() === "pnpm" ? ["pnpm", "dlx", "shadcn@latest"] : ["npx", "--yes", "shadcn@latest"]
}

function format(config, written) {
  // Le code seulement : un formateur refuse les images et les SVG.
  const paths = written.filter((path) => /\.(css|[cm]?[jt]sx?|json)$/.test(path))
  if (!config.format || paths.length === 0) return
  const bins = ancestors().map((dir) => join(dir, "node_modules", ".bin"))
  const quoted = paths.map((path) => `'${path.replaceAll("'", "'\\''")}'`).join(" ")
  const result = spawnSync(`${config.format} ${quoted}`, {
    cwd: root,
    shell: true,
    stdio: "inherit",
    env: { ...process.env, PATH: [...bins, process.env.PATH].join(delimiter) },
  })
  if (result.status !== 0) throw new Failure(`La commande \`format\` a échoué ; ${LOCK} n'est pas mis à jour.`)
}

/** Ce qui reste à faire à la main : importer le style, installer les paquets. */
function report(components, stylePath, styled, items) {
  const css = components.tailwind?.css
  const name = stylePath.split("/").pop()
  if (styled && css && existsSync(at(css)) && !read(css).includes(name)) {
    console.log(`\nImportez le style dans ${css} : @import "./${posix(relative(dirname(css), stylePath))}";`)
  }

  const manifest = ancestors().map((dir) => join(dir, "package.json")).find(existsSync)
  if (!manifest) return
  const pkg = JSON.parse(readFileSync(manifest, "utf8"))
  const have = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies }
  const missing = new Set()
  for (const item of items.values()) {
    for (const dependency of item.dependencies ?? []) {
      if (!have[dependency.replace(/(?!^)@.*$/, "")]) missing.add(dependency)
    }
  }
  if (missing.size > 0) {
    const add = { npm: "npm install", pnpm: "pnpm add", yarn: "yarn add", bun: "bun add" }[packageManager()]
    console.log(`\nPaquets manquants : ${add} ${[...missing].join(" ")}`)
  }
}

// --- check ------------------------------------------------------------------

async function check() {
  const config = loadConfig()
  if (!existsSync(at(LOCK))) throw new Failure(`Pas de ${LOCK} : lancez d'abord \`brand-sync.mjs sync\`, puis versionnez-le.`)
  const lock = readJson(LOCK)
  const problems = []

  const unsynced = config.items.filter((name) => !lock.chosen.includes(name))
  if (unsynced.length > 0) problems.push(`Items choisis mais pas encore synchronisés : ${unsynced.join(", ")}`)
  const unmanaged = (config.tokens ?? []).filter((path) => !(path in lock.tokens))
  if (unmanaged.length > 0) problems.push(`Feuilles de tokens pas encore synchronisées : ${unmanaged.join(", ")}`)

  const drifted = driftOf(config, lock)
  if (drifted.length > 0) problems.push(`Ont dérivé de Brand Assets ${short(lock.revision)} :\n${list(drifted)}`)

  const overrides = config.overrides ?? []
  if (overrides.length > 0) {
    console.log("Écarts déclarés :")
    console.log(list(overrides.map((entry) => `${[entry.file, ...(entry.tokens ?? [])].filter(Boolean).join(" ") || "(projet)"} : ${entry.reason}`)))
  }

  await announce(config, lock)

  if (problems.length > 0) {
    throw new Failure(
      `\n${problems.join("\n")}\nRevenez à Brand Assets (\`sync --force\`) ou déclarez l'écart, avec sa raison, dans ${CONFIG}.`
    )
  }
  console.log(`Conforme à Brand Assets ${short(lock.revision)}.`)
}

/** Les fichiers, et les tokens, qui ne sont plus ceux du verrou. */
function driftOf(config, lock) {
  const drifted = []

  for (const [path, expected] of Object.entries(lock.files)) {
    if (fileOverride(config, path)) continue
    if (!existsSync(at(path))) {
      drifted.push(`${path} (supprimé)`)
      continue
    }
    const actual = fingerprint(path, readFileSync(at(path)))
    if (actual.hash !== expected.hash) drifted.push(path)
    else drifted.push(...tokenDrift(config, path, expected.tokens ?? {}, actual.tokens ?? {}))
  }

  for (const [path, expected] of Object.entries(lock.tokens)) {
    if (!config.tokens?.includes(path) || fileOverride(config, path)) continue
    if (!existsSync(at(path))) drifted.push(`${path} (supprimé)`)
    else drifted.push(...tokenDrift(config, path, expected, Object.fromEntries(cssTokens(read(path)).map((t) => [t.key, t.value]))))
  }

  return drifted
}

function tokenDrift(config, path, expected, actual) {
  return Object.entries(expected)
    .filter(([key, value]) => actual[key] !== value && !tokenOverride(config, path, key.split(" ").pop()))
    .map(([key, value]) => `${path} : ${key} vaut ${actual[key] ?? "(absent)"} au lieu de ${value}`)
}

/** Signale une version plus récente. N'échoue jamais : la CI d'un produit n'en dépend pas. */
async function announce(config, lock) {
  try {
    const registry = registryOf(existsSync(at("components.json")) ? readJson("components.json") : {})
    const { revision } = await getJson(registry.replace("{name}", "revision"))
    if (revision === lock.revision) return
    const items = await resolveItems(registry, config.items)
    const changed = [...items].filter(([name, item]) => lock.items[name] !== hash(JSON.stringify(item))).map(([name]) => name)
    const versions = `${short(lock.revision)} → ${short(revision)}`
    if (changed.length === 0) {
      console.log(`Brand Assets a avancé (${versions}), sans toucher à vos items.`)
      return
    }
    const message = `Nouvelle version de Brand Assets (${versions}) : ${changed.join(", ")}. Reprenez-la avec \`brand-sync.mjs sync\`.`
    console.log(process.env.GITHUB_ACTIONS ? `::notice title=Brand Assets::${message}` : message)
  } catch (error) {
    console.log(`Nouvelle version non vérifiée, registry injoignable (${error.message}).`)
  }
}

// --- registry ---------------------------------------------------------------

function registryOf(components) {
  return process.env.BRAND_ASSETS_REGISTRY ?? components.registries?.["@hermez"] ?? DEFAULT_REGISTRY
}

/** Les items choisis et ceux dont ils dépendent. */
async function resolveItems(registry, names) {
  const found = new Map()
  const queue = names.map((name) => registry.replace("{name}", name))
  for (const url of queue) {
    const item = await getJson(url)
    found.set(item.name, item)
    for (const dependency of item.registryDependencies ?? []) {
      if (dependency.startsWith("http") && !queue.includes(dependency)) queue.push(dependency)
    }
  }
  return new Map([...found].sort(([a], [b]) => a.localeCompare(b)))
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Failure(`${url} a répondu ${response.status}`)
  return response
}
async function getJson(url) {
  return (await get(url)).json()
}
async function getBytes(url) {
  return Buffer.from(await (await get(url)).arrayBuffer())
}

// --- configuration du projet ------------------------------------------------

function loadConfig() {
  if (!existsSync(at(CONFIG))) {
    throw new Failure(`Pas de ${CONFIG} dans ${root}. Exemple :\n{ "items": ["hermez", "button", "hermez-sync"] }`)
  }
  const config = readJson(CONFIG)
  if (!Array.isArray(config.items) || config.items.length === 0) throw new Failure(`${CONFIG} : \`items\` est vide.`)
  for (const entry of config.overrides ?? []) {
    if (!entry.reason?.trim()) throw new Failure(`${CONFIG} : un écart sans raison (${JSON.stringify(entry)}).`)
  }
  return config
}

function fileOverride(config, path) {
  return (config.overrides ?? []).some((entry) => !entry.tokens && entry.file && posix(entry.file) === path)
}

function tokenOverride(config, path, name) {
  return (config.overrides ?? []).some(
    (entry) => entry.tokens?.includes(name) && (!entry.file || posix(entry.file) === path)
  )
}

/** Où recopier un fichier : `paths` remplace un fichier ou un dossier par un ou plusieurs autres. */
function targetsOf(config, path) {
  const match = Object.keys(config.paths ?? {})
    .filter((from) => path === from || path.startsWith(`${from}/`))
    .sort((a, b) => b.length - a.length)[0]
  if (!match) return [path]
  return [config.paths[match]].flat().map((to) => posix(to) + path.slice(match.length))
}

/** Les alias d'import du projet (`@/*`), que la CLI suit pour placer les fichiers. */
function pathsOf() {
  for (const name of ["tsconfig.json", "tsconfig.app.json", "jsconfig.json"]) {
    if (!existsSync(at(name))) continue
    const options = parseJsonc(read(name), name).compilerOptions
    if (!options?.paths) continue
    const base = options.baseUrl ?? "."
    return Object.fromEntries(
      Object.entries(options.paths).map(([alias, targets]) => [
        alias,
        targets.map((target) => `./${posix(join(base, target))}`),
      ])
    )
  }
  return { "@/*": [existsSync(at("src")) ? "./src/*" : "./*"] }
}

function parseJsonc(text, name) {
  // Les chaînes passent telles quelles (`"@/*"` n'ouvre pas un commentaire).
  const clean = text
    .replace(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[\s\S]*?\*\//g, (_, string) => string ?? "")
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, string) => string ?? "")
  try {
    return JSON.parse(clean)
  } catch (error) {
    throw new Failure(`${name} illisible : ${error.message}`)
  }
}

function ancestors() {
  const dirs = [root]
  while (dirname(dirs.at(-1)) !== dirs.at(-1)) {
    // Ne pas sortir du dépôt du produit.
    if (existsSync(join(dirs.at(-1), ".git"))) break
    dirs.push(dirname(dirs.at(-1)))
  }
  return dirs
}

function packageManager() {
  const locks = { "pnpm-lock.yaml": "pnpm", "package-lock.json": "npm", "yarn.lock": "yarn", "bun.lock": "bun" }
  for (const dir of ancestors()) {
    const found = Object.keys(locks).find((file) => existsSync(join(dir, file)))
    if (found) return locks[found]
  }
  return "npm"
}

// --- CSS et empreintes ------------------------------------------------------

/**
 * Les déclarations de variables d'une feuille : sélecteurs englobants et nom
 * (`@layer base > :root --primary`), valeur, et position de la valeur.
 */
function cssTokens(css) {
  // Les commentaires deviennent des blancs : les positions restent celles d'origine.
  const source = css.replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\/\*[\s\S]*?\*\//g, (match, string) =>
    string ?? match.replace(/[^\n]/g, " ")
  )
  const tokens = []
  const stack = []
  const parts = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|[{};]/g
  let start = 0
  for (let match; (match = parts.exec(source)); ) {
    const char = match[0]
    if (char.length > 1) continue
    const chunk = source.slice(start, match.index)
    const declaration = chunk.match(/^(\s*(--[\w-]+)\s*:\s*)([\s\S]*?)\s*$/)
    if (char === "{") stack.push(chunk.trim().replace(/\s+/g, " "))
    else if (declaration) {
      const [, before, name, value] = declaration
      const from = start + before.length
      tokens.push({
        key: `${stack.join(" > ")} ${name}`,
        name,
        value: value.replace(/\s+/g, " "),
        from,
        to: from + value.length,
      })
    }
    if (char === "}") stack.pop()
    start = match.index + 1
  }
  return tokens
}

/** Réécrit les valeurs pour lesquelles `value(token)` en rend une. */
function replaceTokens(css, value) {
  let result = css
  for (const token of cssTokens(css).reverse()) {
    const next = value(token)
    if (next !== undefined) result = result.slice(0, token.from) + next + result.slice(token.to)
  }
  return result
}

function restore(config, path, tokens, upstream) {
  for (const key of Object.keys(tokens)) {
    if (tokenOverride(config, path, key.split(" ").pop()) && upstream.has(key)) tokens[key] = upstream.get(key)
  }
}

/** La nouvelle feuille, avec les valeurs locales des tokens en écart. */
function keepTokens(config, path, incoming, local) {
  const values = new Map(cssTokens(local).map((token) => [token.key, token.value]))
  return replaceTokens(incoming, (token) => (tokenOverride(config, path, token.name) ? values.get(token.key) : undefined))
}

function shortKey(key) {
  return key.split(" > ").pop()
}

function lastSelector(tokens) {
  return new Map(tokens.map((token) => [shortKey(token.key), token.value]))
}

/**
 * L'empreinte d'un fichier. Pour une feuille de style, les valeurs des tokens
 * sont notées à part : un écart sur l'un n'en masque pas un autre.
 */
function fingerprint(path, content) {
  if (!/\.(css|[cm]?[jt]sx?|json|svg)$/.test(path)) return { hash: hash(content) }
  const text = content.toString().replace(/\r\n/g, "\n")
  if (!path.endsWith(".css")) return { hash: hash(text) }
  const structure = replaceTokens(text, () => "_")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .trim()
  return { hash: hash(structure), tokens: Object.fromEntries(cssTokens(text).map((t) => [t.key, t.value])) }
}

// --- petits outils ----------------------------------------------------------

function header(revision, items) {
  return `/*
 * Le style Hermez, tel que le registry de Brand Assets l'installe
 * (${items.join(", ")}, hermez-agency/brand-assets@${short(revision)}).
 * Écrit par brand-sync : ne pas modifier, voir ${CONFIG}.
 */
`
}

function at(path) {
  return resolve(root, path)
}
function read(path) {
  return readFileSync(at(path), "utf8")
}
function readJson(path) {
  if (!existsSync(at(path))) throw new Failure(`Pas de ${path} dans ${root}.`)
  return JSON.parse(read(path))
}
function posix(path) {
  return join(path).split(sep).join("/")
}
function hash(content) {
  return createHash("sha256").update(content).digest("hex").slice(0, 16)
}
function short(revision) {
  return revision.slice(0, 7)
}
function list(lines) {
  return lines.map((line) => `  - ${line}`).join("\n")
}
