/**
 * Creating a project, and what is checked before its page exists — `web/creation.py`.
 *
 * What is refused is refused before anything is written, and under the field it is about: a
 * name another project has, whatever its case; a repository that is not GitHub's, where the
 * pull requests go; a folder that is not a git repository of this machine. A repository
 * nobody has cloned here is not refused: the first ticket clones it.
 */

import { existsSync, statSync } from "node:fs"
import { isAbsolute, join } from "node:path"

import { bare, casefold, githubUrl, Invalid, isSite, trim, Voice } from "@ponos/core"
import { expanded } from "@ponos/core/agent"
import type { Page } from "@ponos/db"

import { text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { COLUMNS, orWithout, type ProjectColumn, projectRow, projectRows, spoken } from "./projects.ts"
import { touching } from "./touches.ts"

type Fields = Readonly<Record<string, unknown>>

const voiceOf = ({ config }: PonosConsole) => new Voice(config.runner.language)

/** The folder a path names, refused unless a git repository is there. */
function folderOf(console: PonosConsole, given: string): string {
  const [typed, voice] = [trim(given), voiceOf(console)]
  const folder = expanded(typed, console.machine.home)
  if (!isAbsolute(folder)) throw new Invalid(voice.say("project-path-relative"), "path")
  if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Invalid(voice.say("project-path-missing", { path: typed }), "path")
  if (!existsSync(join(folder, ".git"))) throw new Invalid(voice.say("project-path-not-git", { path: typed }), "path")
  return folder
}

/** What a repository and a folder turn out to be, as somebody types them: a refusal is said, not raised. */
export async function checkedProject(console: PonosConsole, given: { repository: string; path: string }) {
  const { daemon } = console
  const answer: Record<string, string> = {}
  const repository = trim(given.repository)
  if (repository) {
    const url = githubUrl(repository)
    if (url) {
      answer["repository"] = url
      answer["cloned"] = await orWithout("", () => daemon.locate({ github: url }))
    } else {
      answer["repository_error"] = voiceOf(console).say("project-github-invalid", { given: repository })
    }
  }
  if (trim(given.path)) {
    try {
      const folder = folderOf(console, given.path)
      const origin = await orWithout("", () => daemon.origin(folder))
      answer["path"] = folder
      answer["origin"] = githubUrl(origin) || origin
    } catch (error) {
      if (!(error instanceof Invalid)) throw error
      answer["path_error"] = error.message
    }
  }
  return answer
}

/** The name as it will be kept, refused when empty or another project's; `keep` is the page being renamed. */
export function freeName(console: PonosConsole, given: unknown, keep = ""): string {
  const [name, voice] = [spoken(given), voiceOf(console)]
  if (!name) throw new Invalid(voice.say("project-needs-name"), "name")
  const taken = projectRows(console).find((row) => row.id !== keep && casefold(trim(row.name)) === casefold(name))
  if (taken) throw new Invalid(voice.say("project-name-taken", { name: taken.name }), "name")
  return name
}

/** Where a code project's tickets are worked: refused with neither a repository nor a folder. */
async function placed(console: PonosConsole, given: Fields): Promise<{ repository: string; path: string }> {
  // A project of writing has neither, whatever the form still held when its type was changed.
  if (given["kind"] === "document") return { repository: "", path: "" }
  const voice = voiceOf(console)
  const said = trim(text(given["repository"]))
  const repository = githubUrl(said)
  if (said && !repository) throw new Invalid(voice.say("project-github-invalid", { given: said }), "repository")
  const typed = trim(text(given["path"]))
  if (!repository && !typed) throw new Invalid(voice.say("project-needs-repository"), "repository")
  if (!typed) return { repository, path: "" }
  const path = typed.replace(/\/+$/, "") || "/"
  const folder = folderOf(console, path)
  // The page names its repository as well as its folder: another machine has no such folder.
  return { repository: repository || githubUrl(await console.daemon.origin(folder)), path }
}

/** The column that holds it on this board: the one its pages fill in, else the usual name. */
function columnIn(pages: readonly Page[], column: ProjectColumn): string {
  const used = new Map(pages.flatMap(({ properties }) => {
    return Object.keys(properties).filter((name) => properties[name] !== "").map((name) => [name.toLowerCase(), name])
  }))
  const names = COLUMNS[column]
  return names.map((name) => used.get(name.toLowerCase())).find((name) => name !== undefined) ?? names[0]
}

/** Create one project's page, and hand it back as the list draws it. */
export function createProject(console: PonosConsole, given: Fields) {
  return touching(console, { kind: "project", action: "created", id: ({ id }) => id }, () => created(console, given))
}

async function created(console: PonosConsole, given: Fields) {
  const { hub, pages } = console
  const name = freeName(console, given["name"])
  const { repository, path } = await placed(console, given)
  const site = trim(text(given["site"]))
  if (site && !isSite(site)) throw new Invalid(voiceOf(console).say("project-site-invalid", { given: site }), "site")

  const all = pages.query("projects")
  const said = { description: spoken(given["description"]), repository, path, site }
  const filled = (Object.keys(said) as (keyof typeof said)[]).filter((column) => said[column])
  const id = pages.create("projects", name, Object.fromEntries(filled.map((column) => [columnIn(all, column), said[column]])))
  const brief = text(given["content"])
  if (trim(brief)) pages.append(id, brief)
  hub.publish("projects", { saved: bare(id) })
  return { ...projectRow(pages.page(id)), configured: "", source: "board" }
}
