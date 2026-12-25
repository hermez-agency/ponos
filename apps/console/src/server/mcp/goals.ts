/** The goals: listed with how far each has gone, created, changed. None is deleted from here. */

import { isDay, trim } from "@ponos/core"

import { ACTIVE_GOAL } from "../board.ts"
import type { PonosConsole } from "../console.ts"
import { goalOf, goalsNow, projectOf } from "./lookups.ts"
import { type Fields, type Given, tool, ToolError } from "./tool.ts"

const GOAL_FIELDS = {
  description: { type: "string", description: "La description de l'objectif." },
  criterion: { type: "string", description: "Le critère d'atteinte : à quoi l'on voit que l'objectif est atteint." },
  due: { type: "string", description: "L'échéance, au format AAAA-MM-JJ (vide pour l'effacer)." },
  priority: { type: "integer", minimum: 0, maximum: 100, description: "De 0 à 100, comme create_task." },
  projects: {
    type: "array",
    items: { type: "string" },
    description:
      "Les projets concernés, par leur nom ou leur identifiant (tels que list_projects les renvoie) ; remplace " +
      "la liste actuelle.",
  },
  active: { type: "boolean", description: "Actif (travaillé) ou non (atteint, abandonné, en pause)." },
} as const satisfies Fields

const NO_NAME = "Un objectif a besoin d'un nom."

/** Counted as the console's Goals page counts it: done, out of every ticket but those given up. */
function goalRows(console: PonosConsole) {
  return goalsNow(console).goals.map((goal) => {
    const { id, name, description, criterion, status, active, due, priority, projects, tickets } = goal
    const counted = Object.entries(tickets).filter(([column]) => column !== "cancelled")
    const total = counted.reduce((sum, [, count]) => sum + count, 0)
    const progress = { done: tickets["done"] ?? 0, total, by_status: tickets }
    return { id, name, description, criterion, status, active, due, priority, projects, progress }
  })
}

const pursued = (status: string) => ACTIVE_GOAL.includes(trim(status).toLowerCase())

/** What the console's form would send: the projects by their pages, the state as a status. */
function valuesOf(console: PonosConsole, { due, active, projects, ...said }: Given<typeof GOAL_FIELDS>) {
  const day = trim(due ?? "")
  if (day && !isDay(day)) throw new ToolError(`Échéance « ${day} » invalide : le format est AAAA-MM-JJ.`)
  const status = () => {
    const offered = console.goals.all().statuses.filter((one) => trim(one))
    return active ? (offered.find(pursued) ?? "Actif") : (offered.find((one) => !pursued(one)) ?? "Inactif")
  }
  return {
    ...said,
    ...(due !== undefined && { due: day }),
    ...(projects && { projects: projects.map((one) => projectOf(console, one).id) }),
    ...(active !== undefined && { status: status() }),
  }
}

export const listGoals = tool({
  name: "list_goals",
  title: "Objectifs",
  scope: "read",
  description:
    "Liste les objectifs de Ponos — ce pour quoi les tâches sont faites : identifiant, nom, description, critère " +
    "d'atteinte, statut (actif ou non), échéance, priorité, projets concernés et avancement (tâches terminées " +
    "sur le total, les tâches abandonnées mises à part, et le nombre de tâches par statut). À appeler pour " +
    "connaître le nom exact d'un objectif avant create_task, ou pour « où en est l'objectif X ? ».",
  properties: {},
  run: ({ console }) => ({ configured: true, goals: goalRows(console) }),
})

export const createGoal = tool({
  name: "create_goal",
  title: "Créer un objectif",
  scope: "write",
  description:
    "Crée un objectif, par le même circuit que la console (mêmes règles) : un nom, et si l'on veut une " +
    "description, un critère d'atteinte, une échéance, une priorité (0 à 100), les projets concernés et l'état " +
    "(actif par défaut). Renvoie l'identifiant. Pour y rattacher une tâche, create_task prend son nom. Aucun " +
    "outil ne supprime un objectif : c'est la personne, depuis la console.",
  properties: {
    name: { type: "string", description: "Le nom de l'objectif." },
    ...GOAL_FIELDS,
  },
  required: ["name"],
  run: ({ console }, { name, ...fields }) => {
    if (!trim(name)) throw new ToolError(NO_NAME)
    const created = console.goals.create({ ...valuesOf(console, fields), name })
    return { id: created.id, name: created.name, active: fields.active ?? true }
  },
})

export const updateGoal = tool({
  name: "update_goal",
  title: "Modifier un objectif",
  scope: "write",
  description:
    "Modifie un objectif (identifiant ou nom donné par list_goals), par le même circuit que la console : seuls " +
    "les champs donnés changent. Le désactiver est permis (active=false) ; le supprimer ne l'est pas.",
  properties: {
    goal: { type: "string", description: "L'identifiant ou le nom de l'objectif." },
    name: { type: "string", description: "Le nouveau nom." },
    ...GOAL_FIELDS,
  },
  required: ["goal"],
  run: ({ console }, { goal, name, ...fields }) => {
    const { id } = goalOf(console, goal)
    if (name === undefined && Object.keys(fields).length === 0) {
      throw new ToolError("Rien à modifier : donnez au moins un champ.")
    }
    if (name !== undefined && !trim(name)) throw new ToolError(NO_NAME)
    console.goals.save(id, { ...valuesOf(console, fields), ...(name !== undefined && { name }) })
    return goalRows(console).find((one) => one.id === id) ?? {}
  },
})
