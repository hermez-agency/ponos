/**
 * One browser, one context, one page: a session's, or a person's — the `Browser` of
 * `browser_server.py`.
 *
 * Chromium starts with the first tool that needs it, from what the project's profile holds
 * (`BrowserProfiles`), and what it holds afterwards is merged back after every tool.
 *
 * **The model never holds a value of the vault.** The values are read here, from the session's
 * environment when the runner gave them and from the vault otherwise, and every word sent
 * back goes through `masked`; a screenshot hides the password fields, those it filled, and
 * any element that shows a value.
 */

import { readFileSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"

import {
  BrowserProfiles,
  type BrowserAction,
  cookieKey,
  type LiveBrowser,
  liveDir,
  liveId,
  localMoment,
  privateDir,
  type Vault,
  SHORTEST,
  VAULT_MASK,
  writeAtomic,
} from "@ponos/db"
import type { Browser, BrowserContext, Page } from "playwright-core"

import { isTable } from "../guards/decision.ts"
import { missingChromium, playwright } from "./chromium.ts"
import { PASSWORDS } from "./page-scripts.ts"

/** How long a page is given to load, and a click to settle, in milliseconds. */
const LOADING = 30_000
const SETTLING = 3000
/** How often a browser nobody watches still writes its screen, and how long a look lasts, in seconds. */
const QUIET_SCREEN = 10
const LOOKED = 15

/** A tool the server will not run, said to the model as it is. */
export class Refused extends Error {}

/** What the browser is told by its environment: never a value of the vault. */
export interface Told {
  project: string
  ticket: string
  identifier: string
  headless: boolean
  downloads: string
  /** The logins the project was granted, by name, with the address of their site. */
  logins: Readonly<Record<string, string>>
  person: boolean
}

function granted(written: string): Record<string, string> {
  try {
    const said: unknown = JSON.parse(written || "{}")
    return isTable(said) ? Object.fromEntries(Object.entries(said).map(([name, site]) => [name, String(site)])) : {}
  } catch {
    return {}
  }
}

export function toldBy(environment: NodeJS.ProcessEnv, person = false): Told {
  const said = (name: string) => environment[`PONOS_BROWSER_${name}`] ?? ""
  return {
    project: said("PROJECT"),
    ticket: said("TICKET"),
    identifier: liveId(said("SESSION") || `session-${process.pid}`),
    headless: said("HEADLESS") !== "0",
    downloads: said("DOWNLOADS") || process.cwd(),
    logins: granted(said("LOGINS")),
    person,
  }
}

export interface EngineOptions {
  told: Told
  state: string
  vault: Pick<Vault, "value" | "signedIn" | "masking">
  environment?: NodeJS.ProcessEnv
  warn?: (line: string) => void
}

const why = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export class Engine {
  readonly told: Told
  readonly vault: EngineOptions["vault"]
  /** The second factor a sign-in stopped at, "" for none: the live view shows it. */
  waiting = ""

  readonly #state: string
  readonly #environment: NodeJS.ProcessEnv
  readonly #warn: (line: string) => void
  readonly #profiles: BrowserProfiles
  readonly #values = new Map<string, string>()
  #started: { browser: Browser; context: BrowserContext; page: Page } | null = null
  #cookies = new Set<string>()
  #screenAt = 0
  #played = 0

  constructor({ environment = process.env, state, told, vault, warn = (line) => console.error(line) }: EngineOptions) {
    this.told = told
    this.vault = vault
    this.#state = state
    this.#environment = environment
    this.#warn = warn
    this.#profiles = new BrowserProfiles(state)
  }

  // -- the vault's values ---------------------------------------------------------------

  /** The session's environment first, the vault itself next; "" when neither gives it. */
  value(variable: string): string {
    const known = this.#values.get(variable)
    if (known !== undefined) return known
    let found = this.#environment[variable] ?? ""
    if (!found) {
      try {
        found = this.vault.value(variable)
      } catch (error) {
        this.#warn(`the vault cannot be read: ${why(error)}`)
      }
    }
    this.#values.set(variable, found)
    this.vault.masking.remember(found)
    return found
  }

  /**
   * Every value of the logins this session may use that is long enough to hide: masking each
   * `admin` would blank the page's words, and refuse to type them.
   */
  secrets(): string[] {
    const variables = Object.keys(this.told.logins).flatMap((name) => [`${name}_USER`, `${name}_PASSWORD`])
    return variables.map((variable) => this.value(variable)).filter((value) => value.length >= SHORTEST)
  }

  /** The values of every login the environment holds, granted here or not. */
  held(): string[] {
    return Object.entries(this.#environment).flatMap(([name, value = ""]) =>
      /_(?:PASSWORD|USER)$/.test(name) && value.length >= SHORTEST ? [value] : [],
    )
  }

  /** `text` without a value of the vault, nor what a password field of the page holds. */
  async masked(text: string): Promise<string> {
    const typed: string[] = await this.#started?.page.evaluate<string[]>(PASSWORDS).catch(() => []) ?? []
    return this.#hidden(text, [...this.secrets(), ...typed.map(String)])
  }

  /** The same for an error, which may come of a browser that is gone. */
  maskedError(text: string): string {
    return this.#hidden(text, [...this.#values.values()].filter((value) => value.length >= SHORTEST))
  }

  #hidden(text: string, values: readonly string[]): string {
    const longest = [...values].toSorted((one, other) => other.length - one.length)
    return this.vault.masking.mask(longest.reduce((said, value) => said.replaceAll(value, VAULT_MASK), text))
  }

  // -- the browser ----------------------------------------------------------------------

  get isStarted(): boolean {
    return this.#started !== null
  }

  /** Its page, Chromium started now if it was not. */
  async page(): Promise<Page> {
    this.#started ??= await this.#start()
    return this.#started.page
  }

  async #start() {
    const lacking = missingChromium()
    if (lacking) throw new Refused(`Ponos's browser is not installed here: ${lacking}`)
    const { headless, project } = this.told
    const browser = await playwright().chromium.launch({ headless })
    const kept = project ? this.#profiles.load(project) : null
    this.#cookies = new Set(kept?.cookies.map(cookieKey))
    const context = await browser.newContext({
      // Playwright's own, written by `keep`: whatever else it holds came from Playwright too.
      ...(kept && { storageState: kept as Awaited<ReturnType<BrowserContext["storageState"]>> }),
      acceptDownloads: true,
      viewport: { width: 1280, height: 800 },
    })
    context.setDefaultTimeout(LOADING)
    return { browser, context, page: await context.newPage() }
  }

  /** What the context holds now, merged into the project's profile. */
  async keep(): Promise<void> {
    const { project } = this.told
    if (!this.#started || !project) return
    try {
      const held = await this.#started.context.storageState()
      const now = new Set(held.cookies.map(cookieKey))
      this.#profiles.save(project, held, new Set([...this.#cookies].filter((one) => !now.has(one))))
      this.#cookies = now
    } catch (error) {
      this.#warn(`the browser's state could not be kept: ${why(error)}`)
    }
  }

  async close(): Promise<void> {
    await this.keep()
    await this.#started?.browser.close().catch(() => {})
    this.#started = null
    for (const ending of ["json", "png", "in", "watch"]) rmSync(this.#live(ending), { force: true })
  }

  /** Let what an action started load, without waiting long for a page that never rests. */
  async settle(): Promise<void> {
    await (await this.page()).waitForLoadState("networkidle", { timeout: SETTLING }).catch(() => {})
  }

  /** The page as it is said to the model: its title and its address. */
  async where(): Promise<string> {
    const page = await this.page()
    return this.masked(`${await page.title()} — ${page.url()}`)
  }

  async screenshot(fullPage = false): Promise<Buffer> {
    const page = await this.page()
    const mask = [
      page.locator("input[type=password]"),
      page.locator("[data-ponos-login]"),
      ...this.secrets().map((value) => page.getByText(value, { exact: false })),
    ]
    return page.screenshot({ fullPage, mask, animations: "disabled" })
  }

  // -- the live view --------------------------------------------------------------------

  #live(ending: string): string {
    return join(liveDir(this.#state), `${this.told.identifier}.${ending}`)
  }

  /** Write the screen for the console: when it is watched, or now and then. */
  async publish({ force = false } = {}): Promise<void> {
    if (!this.#started) return
    const now = Date.now() / 1000
    const looked = statSync(this.#live("watch"), { throwIfNoEntry: false })?.mtimeMs ?? 0
    if (!force && now - looked / 1000 >= LOOKED && now - this.#screenAt <= QUIET_SCREEN) return
    this.#screenAt = now
    const { page } = this.#started
    try {
      const shot = await this.screenshot()
      const { person, project, ticket } = this.told
      const said: LiveBrowser = {
        project,
        ticket,
        url: await this.masked(page.url()),
        title: await this.masked(await page.title()),
        at: localMoment(new Date()),
        pid: process.pid,
        person,
        waiting: this.waiting,
      }
      privateDir(liveDir(this.#state))
      writeAtomic(this.#live("png"), shot)
      writeAtomic(this.#live("json"), JSON.stringify(said))
    } catch (error) {
      // A screen is never worth a tool's answer.
      this.#warn(`the live screen could not be taken: ${why(error)}`)
    }
  }

  /** Play what the console sent since the last time: whether it sent anything, and asked to close. */
  async consoleActions(): Promise<{ played: number; closing: boolean }> {
    let lines: string[]
    try {
      lines = readFileSync(this.#live("in"), "utf8").split("\n").slice(0, -1)
    } catch {
      return { played: 0, closing: false }
    }
    const fresh = lines.slice(this.#played)
    this.#played = lines.length
    let closing = false
    for (const line of fresh) {
      const action = actionIn(line)
      if (action?.action === "close") closing = true
      else if (action) await this.#play(action)
    }
    if (fresh.length > 0) {
      await this.publish({ force: true })
      await this.keep()
    }
    return { played: fresh.length, closing }
  }

  async #play({ action, key = "Enter", text = "", url = "", x = 0, y }: BrowserAction): Promise<void> {
    const page = await this.page()
    try {
      if (action === "click") await page.mouse.click(Number(x), Number(y ?? 0))
      else if (action === "type") await page.keyboard.type(String(text))
      else if (action === "press") await page.keyboard.press(String(key))
      else if (action === "scroll") await page.mouse.wheel(0, Number(y ?? 400))
      else if (action === "goto") await page.goto(String(url), { waitUntil: "domcontentloaded" })
    } catch (error) {
      this.#warn(`a console action failed: ${why(error)}`)
    }
    await this.settle()
  }
}

function actionIn(line: string): BrowserAction | null {
  try {
    const said: unknown = JSON.parse(line)
    return isTable(said) ? (said as unknown as BrowserAction) : null
  } catch {
    return null
  }
}
