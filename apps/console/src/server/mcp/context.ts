/** What the sessions are given besides their task: the memories, the library, the skills. */

import { MEMORY_KINDS } from "@ponos/core"
import { Memories, MEMORY_STATUSES } from "@ponos/db"

import { skillsView } from "../skills.ts"
import { libraryFileView, libraryView, memoriesView } from "../views.ts"
import { LISTED_MOST, projectIdOf } from "./lookups.ts"
import { PROJECT } from "./references.ts"
import { tool, ToolError } from "./tool.ts"

/** Where something holds: its projects, or the word for all of them. */
const within = (projects: readonly string[], everywhere: string) => (projects.length > 0 ? projects : everywhere)

function fileShown({ id, name, description, tags, project_names, type, size, updated, path }: ReturnType<typeof libraryFileView>) {
  return { id, name, description, tags, scope: within(project_names, "tous"), type, size, updated, path }
}

export const listMemories = tool({
  name: "list_memories",
  title: "Mémoire",
  scope: "read",
  description:
    "Liste ce que Ponos retient d'une session à l'autre : des faits courts, avec leur type (person, preference, " +
    "project, reference), leur portée (« global » ou un projet), leur source et leur statut (accepted : les " +
    "sessions le lisent ; proposed : il attend d'être accepté dans la console ; refused). À lire avant de " +
    "proposer un souvenir, pour ne pas répéter un fait connu.",
  properties: {
    project: PROJECT,
    kind: { type: "string", enum: MEMORY_KINDS },
    status: { type: "string", enum: MEMORY_STATUSES },
    search: { type: "string", description: "Un mot du souvenir." },
  },
  run: ({ console }, { project = "", ...filter }) => {
    const { memories } = memoriesView(console, { ...filter, scope: projectIdOf(console, project) })
    return {
      memories: memories.slice(0, LISTED_MOST).map(({ id, text, kind, scope_name, source, status }) => {
        return { id, text, kind, scope: scope_name || "global", source, status }
      }),
    }
  },
})

export const proposeMemory = tool({
  name: "propose_memory",
  title: "Proposer un souvenir",
  scope: "write",
  description:
    "Propose un fait durable à retenir : une préférence ou une consigne, une décision, une contrainte d'un " +
    "projet, un fait sur la personne, une référence. Il reste proposé — aucune session ne le lit — tant qu'une " +
    "personne ne l'a pas accepté dans la console (Contexte › Mémoire), sauf si le réglage d'acceptation " +
    "automatique est activé. Un fait déjà connu ou déjà refusé n'est pas reproposé. Une phrase, sans secret.",
  properties: {
    text: { type: "string", description: "Le fait, en une phrase de 300 caractères au plus." },
    kind: {
      type: "string",
      enum: MEMORY_KINDS,
      description:
        "person : qui est la personne ; preference : une préférence ou une consigne (par défaut) ; project : un " +
        "fait ou une décision d'un projet ; reference : où trouver quelque chose.",
    },
    project: PROJECT,
  },
  required: ["text"],
  run: ({ console }, { text, kind = "preference", project = "" }) => {
    const scope = projectIdOf(console, project)
    const made = new Memories(console.board).propose({ text, kind, scope, source: "chat" })
    if (!made) throw new ToolError("Ce souvenir est vide, déjà connu ou a déjà été refusé : rien n'est proposé.")
    console.hub.publish("memory", { id: made.id })
    return { id: made.id, status: made.status, text: made.text }
  },
})

export const listLibrary = tool({
  name: "list_library",
  title: "Bibliothèque",
  scope: "read",
  description:
    "Liste les fichiers de référence que Ponos garde (charte, contrat, cahier des charges, captures…) : nom, " +
    "description, étiquettes, portée (« tous » ou des projets), type, taille et chemin sur cette machine. Avec « " +
    "project », seuls les fichiers que les sessions de ce projet reçoivent. Le contenu n'est pas renvoyé : lisez " +
    "le fichier à son chemin.",
  properties: {
    project: PROJECT,
    tag: { type: "string", description: "Une étiquette." },
    search: { type: "string", description: "Un mot du nom, de la description ou des étiquettes." },
  },
  run: ({ console }, { project = "", ...filter }) => {
    const { files } = libraryView(console, { ...filter, project: projectIdOf(console, project) })
    return { files: files.slice(0, LISTED_MOST).map(fileShown) }
  },
})

export const getLibraryFile = tool({
  name: "get_library_file",
  title: "Un fichier de la bibliothèque",
  scope: "read",
  description:
    "Les métadonnées d'un fichier de la bibliothèque (id donné par list_library) : nom, description, étiquettes, " +
    "portée, type, taille, dates, chemin.",
  properties: {
    id: { type: "integer" },
  },
  required: ["id"],
  run: ({ console }, { id }) => fileShown(libraryFileView(console, console.library.get(id))),
})

export const listSkills = tool({
  name: "list_skills",
  title: "Skills",
  scope: "read",
  description:
    "Liste les skills Claude Code que Ponos donne à ses sessions (Contexte › Skills) : leur nom, leur " +
    "description, leur portée (« global » ou des projets) et leur état (actif ou non), puis, en lecture seule, " +
    "celles que les dépôts des projets fournissent déjà. Une skill de Ponos du même nom qu'une skill du dépôt " +
    "n'est pas posée : celle du dépôt gagne.",
  properties: {
    project: PROJECT,
  },
  run: async ({ console }, { project = "" }) => {
    const wanted = projectIdOf(console, project)
    const { skills, repositories } = await skillsView(console)
    const kept = skills.filter(({ scope }) => !wanted || scope.length === 0 || scope.includes(wanted))
    return {
      skills: kept.slice(0, LISTED_MOST).map(({ name, description, scope_names, enabled, conflicts }) => {
        const clashes = conflicts.map(({ project_name }) => project_name)
        return { name, description, scope: within(scope_names, "global"), enabled, conflicts: clashes }
      }),
      repositories: repositories
        .filter((one) => !wanted || one.project === wanted)
        .slice(0, LISTED_MOST)
        .map(({ name, description, project_name }) => ({ name, description, project: project_name })),
    }
  },
})
