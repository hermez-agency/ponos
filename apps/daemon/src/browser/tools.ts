/** The tools a session drives Ponos's browser with, and what each does — `browser_server.py`. */

import { mkdirSync, statSync } from "node:fs"
import { basename, join } from "node:path"

import { hostOf } from "@ponos/core/agent"
import type { Locator } from "playwright-core"

import { absolute } from "../shell.ts"
import { type Engine, Refused } from "./engine.ts"
import { signIn } from "./sign-in.ts"

/** What a page's text or tree is cut to: a session pays for every character it reads. */
const LONGEST = 30_000

export type Arguments = Readonly<Record<string, unknown>>
type Work = (engine: Engine, given: Arguments) => Promise<string | Buffer>

interface Tool {
  description: string
  inputSchema: object
  run: Work
}

const words = (given: Arguments, name: string): string => {
  const value = given[name]
  return typeof value === "string" || typeof value === "number" ? String(value) : ""
}

const schema = (properties: object, required: string[] = []) => ({ type: "object", properties, required })
const text = (description?: string) => ({ type: "string", ...(description && { description }) })

const target = (more: object = {}, required: string[] = []) =>
  schema(
    {
      role: text("ARIA role, e.g. button, link, textbox"),
      name: text("accessible name, with role"),
      label: text("the label of a form field"),
      text: text("visible text of the element"),
      selector: text("a CSS selector, when nothing else names it"),
      ...more,
    },
    required,
  )

async function located(engine: Engine, given: Arguments): Promise<Locator> {
  const [label, name, role, selector, said] = ["label", "name", "role", "selector", "text"].map((one) => words(given, one))
  if (!selector && !role && !label && !said) {
    throw new Refused("say which element: role and name, label, text or selector")
  }
  const page = await engine.page()
  if (selector) return page.locator(selector).first()
  // A role that is none finds nothing, and says so when it is acted on.
  if (role) return page.getByRole(role as Parameters<typeof page.getByRole>[0], name ? { name } : {}).first()
  return label ? page.getByLabel(label).first() : page.getByText(said ?? "").first()
}

async function navigate(engine: Engine, given: Arguments): Promise<string> {
  const url = words(given, "url").trim()
  if (!hostOf(url)) throw new Refused("say which address to open")
  await (await engine.page()).goto(url.includes("://") ? url : `https://${url}`, { waitUntil: "domcontentloaded" })
  await engine.settle()
  return `Opened: ${await engine.where()}`
}

async function read(engine: Engine, given: Arguments): Promise<string> {
  const body = (await engine.page()).locator("body")
  const content = await engine.masked(given["what"] === "text" ? await body.innerText() : await body.ariaSnapshot())
  const cut = content.length > LONGEST ? `${content.slice(0, LONGEST)}\n… (cut at ${LONGEST} characters)` : content
  return `${await engine.where()}\n\n${cut}`
}

async function type(engine: Engine, given: Arguments): Promise<string> {
  const value = words(given, "value")
  const bare = value.trim()
  for (const secret of [...engine.secrets(), ...engine.held()]) {
    if (!value.includes(secret) && !(bare && bare === secret.trim())) continue
    throw new Refused(
      "refused: that is a value of the vault. Sign in with browser_login and the entry's name; the browser fills it itself.",
    )
  }
  const field = await located(engine, given)
  await field.fill(value)
  if (given["submit"] === true) {
    await field.press("Enter")
    await engine.settle()
  }
  return `Typed. Now on: ${await engine.where()}`
}

async function download(engine: Engine, given: Arguments): Promise<string> {
  const asked = await located(engine, given)
  const [file] = await Promise.all([(await engine.page()).waitForEvent("download"), asked.click()])
  const { downloads } = engine.told
  mkdirSync(downloads, { recursive: true })
  // The site names it: a name, and never a path.
  const kept = join(downloads, basename(file.suggestedFilename()))
  await file.saveAs(kept)
  return `Downloaded: ${kept}`
}

async function upload(engine: Engine, given: Arguments): Promise<string> {
  const source = absolute(words(given, "path"), engine.told.downloads)
  if (!statSync(source, { throwIfNoEntry: false })?.isFile()) throw new Refused(`no such file: ${source}`)
  await (await located(engine, given)).setInputFiles(source)
  await engine.settle()
  return `Given ${basename(source)}. Now on: ${await engine.where()}`
}

async function login(engine: Engine, given: Arguments): Promise<string> {
  const entry = words(given, "entry").trim()
  const { result, said } = await signIn(engine, entry, words(given, "url").trim())
  const { project, ticket } = engine.told
  try {
    engine.vault.signedIn(entry, ticket, project, result)
  } catch (error) {
    // The journal never undoes a sign-in.
    console.error(`the vault's journal: ${String(error)}`)
  }
  return said
}

export const TOOLS: Readonly<Record<string, Tool>> = {
  browser_navigate: {
    description: "Open an address in Ponos's browser.",
    inputSchema: schema({ url: text() }, ["url"]),
    run: navigate,
  },
  browser_read: {
    description:
      "Read the page: its accessibility tree (what = tree, the default: roles and names to target with the other " +
      "tools) or its visible text (what = text). Password fields and the vault's values are masked.",
    inputSchema: schema({ what: { type: "string", enum: ["tree", "text"] } }),
    run: read,
  },
  browser_click: {
    description: "Click an element, named by role and name, label, text or selector.",
    inputSchema: target(),
    run: async (engine, given) => {
      await (await located(engine, given)).click()
      await engine.settle()
      return `Clicked. Now on: ${await engine.where()}`
    },
  },
  browser_type: {
    description:
      "Type text into a field (it replaces what the field held), then press Enter if submit is true. Never a " +
      "password: sign in with browser_login.",
    inputSchema: target({ value: text(), submit: { type: "boolean" } }, ["value"]),
    run: type,
  },
  browser_press: {
    description: "Press a key on the page, e.g. Enter, Escape, Tab, ArrowDown.",
    inputSchema: schema({ key: text() }, ["key"]),
    run: async (engine, given) => {
      await (await engine.page()).keyboard.press(words(given, "key") || "Enter")
      await engine.settle()
      return `Pressed. Now on: ${await engine.where()}`
    },
  },
  browser_screenshot: {
    description: "A screenshot of the page as it is, password fields masked.",
    inputSchema: schema({ full_page: { type: "boolean" } }),
    run: (engine, given) => engine.screenshot(given["full_page"] === true),
  },
  browser_download: {
    description: "Click what starts a download, and keep the file in the working directory.",
    inputSchema: target(),
    run: download,
  },
  browser_upload: {
    description: "Give a file of the working directory to a file field.",
    inputSchema: target({ path: text() }, ["path"]),
    run: upload,
  },
  browser_login: {
    description:
      "Sign in with a login entry of the vault, by its name: the browser opens the entry's site, fills the form and " +
      "submits it itself — you never see the password. Answers connected, failed (with why) or second factor " +
      "requested. `url` opens another sign-in page of the same site.",
    inputSchema: schema({ entry: text(), url: text() }, ["entry"]),
    run: login,
  },
}

/** Run a tool: what it says as MCP carries it, and nothing of the vault in it. */
export async function called(engine: Engine, name: string, given: Arguments): Promise<object[]> {
  const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined
  if (!tool) throw new Refused(`no tool ${name}`)
  const said = await tool.run(engine, given)
  await engine.publish({ force: true })
  await engine.keep()
  if (Buffer.isBuffer(said)) return [{ type: "image", data: said.toString("base64"), mimeType: "image/png" }]
  return [{ type: "text", text: await engine.masked(said) }]
}
