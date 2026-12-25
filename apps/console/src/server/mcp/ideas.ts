/** The ideas: listed, written, sorted. */

import { IDEA_CATEGORIES, IDEA_KINDS, IDEA_STATUSES, shownIdea } from "@ponos/core"
import { listIdeas as ideasIn } from "@ponos/db"

import { projectIdOf } from "./lookups.ts"
import { PROJECT } from "./references.ts"
import { tool } from "./tool.ts"

function ideaShown(idea: ReturnType<typeof shownIdea>) {
  const { id, title, description, kind, category, score, score_reason, status, ticket, created_at, decided_at } = idea
  return { id, title, description, kind, category, score, score_reason, status, task: ticket, created_at, decided_at }
}

export const listIdeas = tool({
  name: "list_ideas",
  title: "Idées",
  scope: "read",
  description:
    "Liste les idées que Ponos a proposées (ou qu'on lui a données) pour un projet, ou pour l'espace de travail " +
    "entier quand aucun projet n'est donné. Chaque idée a un identifiant numérique, un titre, une description, " +
    "un genre (« ticket » : une tâche à faire ; « project » : un nouveau projet), un état : proposed (en attente " +
    "d'une décision), kept (gardée pour plus tard), ticket (devenue une tâche en brouillon), discarded (jetée) — " +
    "et un score de pertinence de 0 à 100 avec la ligne qui le justifie (null : pas encore notée ; 70 et plus : " +
    "vert, de 40 à 69 : orange, moins de 40 : rouge).",
  properties: {
    project: PROJECT,
    status: {
      type: "string",
      enum: IDEA_STATUSES,
      description: "Ne garder que les idées dans cet état (proposed par défaut).",
    },
  },
  run: ({ console }, { project = "", status = "proposed" }) => {
    const scope = projectIdOf(console, project)
    const ideas = ideasIn(console.board, scope, [status]).map((idea) => ideaShown(shownIdea(idea)))
    return { scope: scope ? "project" : "workspace", ideas }
  },
})

export const createIdea = tool({
  name: "create_idea",
  title: "Proposer une idée",
  scope: "write",
  description:
    "Ajoute une idée aux idées proposées, pour un projet ou pour l'espace de travail entier : elle n'est pas " +
    "encore une tâche, elle attend d'être gardée ou jetée (set_idea_state). Ponos lui donne ensuite son score de " +
    "pertinence, en arrière-plan. Pour une tâche à faire tout de suite, utiliser create_task.",
  properties: {
    title: { type: "string", description: "Ce qu'il faudrait faire, en une ligne." },
    description: { type: "string", description: "Pourquoi cela vaut la peine, en trois lignes au plus." },
    project: PROJECT,
    kind: {
      type: "string",
      enum: IDEA_KINDS,
      description: "ticket (par défaut) : une tâche ; project : un nouveau projet — seulement sans projet donné.",
    },
    category: {
      type: "string",
      enum: IDEA_CATEGORIES,
      description:
        "ux : l'interface et l'expérience ; feature : une nouvelle fonctionnalité ; security : une faille ou un " +
        "risque ; technical : refacto, performance, dette technique.",
    },
  },
  required: ["title"],
  run: async ({ console }, { project = "", ...said }) => {
    return ideaShown(await console.ideas.create({ ...said, project: projectIdOf(console, project) }))
  },
})

export const setIdeaState = tool({
  name: "set_idea_state",
  title: "Garder ou jeter une idée",
  scope: "write",
  description:
    "Décide d'une idée : keep (la garder pour plus tard, sans rien créer), ticket (la transformer en tâche en " +
    "brouillon, ou en nouveau projet et sa première tâche), discard (la jeter — elle reste connue et ne sera " +
    "plus proposée), new (la remettre parmi les idées proposées ; ce qu'une idée devenue tâche a créé reste sur " +
    "le tableau). Rien n'est supprimé.",
  properties: {
    idea: { type: "integer", description: "L'identifiant de l'idée (list_ideas)." },
    state: { type: "string", enum: ["keep", "ticket", "discard", "new"] },
  },
  required: ["idea", "state"],
  run: ({ console: { ideas } }, { idea, state }) => {
    if (state === "ticket") return ideaShown(ideas.ticket(idea))
    if (state === "new") return ideaShown(ideas.reopen(idea))
    return ideaShown(ideas.mark(idea, state === "keep" ? "kept" : "discarded"))
  },
})
