/**
 * The projects: listed, created, changed — through the console's own form.
 *
 * A repository nobody has cloned here is cloned first, and a clone made for a write that is
 * then refused goes with the refusal: nothing half made is left.
 */

import { rmSync } from "node:fs"

import { githubUrl, isSite, length, trim, trimEnd, Voice } from "@ponos/core"

import { Refusal } from "../answers.ts"
import type { PonosConsole } from "../console.ts"
import { setPicture } from "../pictures.ts"
import { checkedProject, createProject as made, freeName } from "../project-new.ts"
import { type ProjectRow, projectRows, projectView, saveProject } from "../projects.ts"
import { projectOf } from "./lookups.ts"
import { PROJECT } from "./references.ts"
import { type Fields, tool, ToolError } from "./tool.ts"

const PROJECT_FIELDS = {
  icon: { type: "string", description: "L'icône : un emoji, ou l'adresse https d'une image." },
  description: { type: "string", description: "Ce que fait le projet, en une phrase." },
  site: { type: "string", description: "L'adresse publique du projet (https://…)." },
  brief: {
    type: "string",
    description:
      "Le brief du projet, en Markdown : les consignes que reçoit chacune de ses tâches (public, ton, " +
      "conventions, interdits).",
  },
} as const satisfies Fields

const NOT_BOTH = "Donnez un chemin ou un dépôt GitHub, pas les deux."
const NO_ICON = "Une icône est un emoji ou l'adresse https d'une image."
const LONGEST_EMOJI = 16

const voiceOf = ({ config }: PonosConsole) => new Voice(config.runner.language)

function iconShown({ icon }: ProjectRow): string {
  return (icon.kind === "emoji" ? icon.emoji : icon.url) ?? ""
}

/** An icon as the console's picture route reads it: an address, or an emoji. */
function pictureOf(icon: string): { url: string } | { emoji: string } {
  const text = trim(icon)
  if (!text) throw new ToolError(NO_ICON)
  if (/^https?:\/\//.test(text)) {
    if (!isSite(text)) throw new ToolError(`« ${text} » n'est pas une adresse d'image valide.`)
    return { url: text }
  }
  if (length(text) > LONGEST_EMOJI || /[A-Za-z0-9\s]/.test(text)) throw new ToolError(NO_ICON)
  return { emoji: text }
}

function checkSite(console: PonosConsole, given: string): void {
  const site = trim(given)
  if (site && !isSite(site)) throw new ToolError(voiceOf(console).say("project-site-invalid", { given: site }))
}

/** Write a project with the address of that repository, once its clone is here. */
async function withClone<T>(console: PonosConsole, given: string, write: (repository: string) => Promise<T>): Promise<T> {
  const url = githubUrl(given)
  if (!url) throw new ToolError(voiceOf(console).say("project-github-invalid", { given: trim(given) }))
  const { path, made: cloned } = await console.daemon.bring(url.replace("https://github.com/", "")).catch((error: unknown) => {
    throw error instanceof Refusal ? new ToolError(`Dépôt inaccessible ou clonage échoué : ${error.message}`) : error
  })
  try {
    return await write(url)
  } catch (error) {
    if (cloned) rmSync(path, { recursive: true, force: true })
    throw error
  }
}

async function projectShown(console: PonosConsole, id: string) {
  const { name, kind, repository, path, located, shelved = false } = await projectView(console, id)
  return { id, name, kind, repository, path: located || path, archived: shelved }
}

export const listProjects = tool({
  name: "list_projects",
  title: "Projets",
  scope: "read",
  description:
    "Liste les projets de Ponos : nom, identifiant, icône (emoji ou adresse d'image), dépôt git (« " +
    "propriétaire/nom »), genre (« code » quand le projet a un dépôt, « document » sinon) et « archived » (rangé " +
    ": la console le cache, aucune idée ni récurrence ne tourne pour lui, ses tâches restent). À appeler pour " +
    "connaître le nom exact d'un projet avant list_tasks, create_task ou create_idea.",
  properties: {},
  run: ({ console }) => ({
    projects: projectRows(console).map((row) => {
      const { id, name, repository, kind, shelved = false } = row
      return { id, name, icon: iconShown(row), repository, kind, archived: shelved }
    }),
  }),
})

export const createProject = tool({
  name: "create_project",
  title: "Créer un projet",
  scope: "write",
  description:
    "Crée un projet, par le même circuit que la console (Projets › Nouveau) : mêmes validations, mêmes règles. " +
    "Un nom (obligatoire, pas déjà pris), une icône si l'on veut, puis soit « path » : un dossier déjà présent " +
    "sur cette machine, chemin complet, dépôt git dont le dépôt GitHub propriétaire/nom est lu dans son origin ; " +
    "soit « repository » : un dépôt GitHub propriétaire/nom (ou son adresse), que Ponos clone dans le dossier " +
    "des projets avec ses accès GitHub (il refuse si un dossier du même nom a une autre origin, et ne laisse " +
    "rien derrière lui si le clonage échoue) ; sans l'un ni l'autre, un projet document. Description, site et " +
    "brief sont facultatifs. Renvoie l'identifiant, le chemin, le genre (code ou document) et le dépôt. Aucun " +
    "outil ne supprime un projet : c'est la personne, depuis la console.",
  properties: {
    name: { type: "string", description: "Le nom du projet." },
    path: { type: "string", description: "Le chemin complet d'un dépôt git déjà présent sur le disque." },
    repository: { type: "string", description: "Un dépôt GitHub : propriétaire/nom, ou son adresse github.com." },
    ...PROJECT_FIELDS,
  },
  required: ["name"],
  run: async ({ console }, given) => {
    const { path = "", repository = "", icon = "", description = "", site = "", brief = "" } = given
    const name = freeName(console, given.name)
    if (trim(path) && trim(repository)) throw new ToolError(NOT_BOTH)
    checkSite(console, site)
    const picture = trim(icon) ? pictureOf(icon) : null
    const values = { name, description, site, content: brief }
    const create = (where: { path?: string; repository?: string }) => made(console, { ...values, ...where, kind: "code" })
    const { id } = trim(path)
      ? await create({ path })
      : trim(repository)
        ? await withClone(console, repository, (url) => create({ repository: url }))
        : await made(console, { ...values, kind: "document" })
    if (picture) {
      try {
        setPicture(console, id, "icon", picture)
      } catch (error) {
        // The project exists: say what is missing.
        const why = error instanceof Error ? error.message : String(error)
        throw new ToolError(`Projet créé (id ${id}), mais l'icône n'a pas pu être posée : ${why}`)
      }
    }
    return projectShown(console, id)
  },
})

export const updateProject = tool({
  name: "update_project",
  title: "Modifier un projet",
  scope: "write",
  description:
    "Modifie un projet (identifiant ou nom donné par list_projects), par le même circuit que la console : seuls " +
    "les champs donnés changent. Un nouveau dépôt GitHub est cloné s'il n'est pas déjà sur cette machine, comme " +
    "pour create_project. « archived » le range (true) ou le ressort (false) : rien n'est supprimé. Le supprimer " +
    "n'est pas permis.",
  properties: {
    project: PROJECT,
    name: { type: "string", description: "Le nouveau nom." },
    path: { type: "string", description: "Le chemin complet d'un dépôt git présent sur le disque." },
    repository: { type: "string", description: "Un dépôt GitHub : propriétaire/nom, ou son adresse github.com." },
    ...PROJECT_FIELDS,
    archived: {
      type: "boolean",
      description:
        "true l'archive (caché par défaut, plus d'idées ni de récurrences, ses tâches gardées), false le " +
        "désarchive.",
    },
  },
  required: ["project"],
  run: async ({ console }, { project, ...fields }) => {
    const { id } = projectOf(console, project)
    if (Object.keys(fields).length === 0) throw new ToolError("Rien à modifier : donnez au moins un champ.")
    const { name, description, site, brief, archived, path, repository, icon } = fields
    const values: Record<string, unknown> = {
      ...(name !== undefined && { name: freeName(console, name, id) }),
      ...(description !== undefined && { description }),
      ...(site !== undefined && { site }),
      ...(brief !== undefined && { content: brief }),
      ...(archived !== undefined && { shelved: archived }),
    }
    checkSite(console, site ?? "")
    if (path !== undefined && repository !== undefined) throw new ToolError(NOT_BOTH)
    for (const [key, value] of Object.entries({ path, repository })) {
      if (value !== undefined && !trim(value)) throw new ToolError(`Le ${key} ne s'efface pas : donnez-en un nouveau.`)
    }
    const picture = icon === undefined ? null : pictureOf(icon)
    const save = (where: { path?: string; repository?: string }) => saveProject(console, id, { ...values, ...where })
    if (path !== undefined) {
      const { path_error: refused, origin = "" } = await checkedProject(console, { repository: "", path })
      if (refused) throw new ToolError(refused)
      // The page names its repository as well as its folder: another machine has no such folder.
      const found = githubUrl(origin)
      await save({ path: trimEnd(trim(path), "/") || "/", ...(found && { repository: found }) })
    } else if (repository !== undefined) {
      await withClone(console, repository, (url) => save({ repository: url }))
    } else if (Object.keys(values).length > 0) {
      await save({})
    }
    if (picture) setPicture(console, id, "icon", picture)
    return projectShown(console, id)
  },
})
