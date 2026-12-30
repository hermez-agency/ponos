/** The schedules: listed, created, changed. None is turned on, launched or deleted from here. */

import { bare, CADENCES, cadenceOf, EFFORTS, KINDS, localStamp, nextOccurrence, trim } from "@ponos/core"
import { toReview } from "@ponos/db"

import type { PonosConsole } from "../console.ts"
import type { Schedules } from "../schedules.ts"
import { goalIdOf, projectIdOf, workflowIdOf } from "./lookups.ts"
import { PROJECT } from "./references.ts"
import { type Fields, type Given, tool, ToolError } from "./tool.ts"

const SCHEDULE_FIELDS = {
  cadence: {
    type: "string",
    enum: CADENCES,
    description:
      "Hourly (toutes les heures), Daily (chaque jour à l'heure dite), Weekly (chaque semaine, le jour dit) ou " +
      "Monthly (chaque mois, le jour du mois dit).",
  },
  at: { type: "string", description: "L'heure, « 09:00 » (vide : minuit)." },
  day: {
    type: "string",
    description: "Pour Weekly, le jour en anglais (Monday…Sunday) ; pour Monthly, le jour du mois (1 à 31).",
  },
  project: PROJECT,
  goal: {
    type: "string",
    description:
      "L'objectif que servent les tickets nés de la récurrence : son nom (tel que list_goals le renvoie) ou son " +
      "identifiant. Une chaîne vide retire l'objectif.",
  },
  workflow: {
    type: "string",
    description:
      "Le workflow que la récurrence lance à chaque occurrence, au lieu de créer un ticket : son identifiant (tel que " +
      "list_workflows le renvoie) ou son nom. Les tickets naissent alors des étapes du workflow, dans son projet : la " +
      "mission et les réglages de ticket de la récurrence restent écrits, sans servir. Une chaîne vide revient à une " +
      "récurrence qui crée un ticket.",
  },
  description: { type: "string", description: "La mission, en Markdown : le brief copié sous chaque ticket né." },
  type: { type: "string", enum: KINDS, description: "Le type des tickets (voir create_task). Vide : Ponos le déduit." },
  model: { type: "string", description: "Le modèle des tickets. Vide : celui du runner." },
  effort: {
    type: "string",
    enum: ["", ...EFFORTS],
    description:
      "L'effort de réflexion des sessions (voir create_task). Vide : le défaut de Claude Code. `max` est écrit " +
      "`xhigh`.",
  },
  priority: { type: "integer", minimum: 0, maximum: 100, description: "De 0 à 100, comme create_task. 50 par défaut." },
  on: {
    type: "string",
    description: "Le prompt « On » recopié tel quel sur chaque ticket né (voir create_task). Vide : aucun.",
  },
} as const satisfies Fields

function line(row: ReturnType<Schedules["rows"]>[number]) {
  const { id, name, project, goal, goal_lost, cadence, day, at, next, last, active, review, type } = row
  const { model, effort, priority, on, problem } = row
  return {
    id,
    name,
    project,
    // Empty for none; the tickets are born without it once that goal is gone or over.
    goal,
    goal_lost,
    cadence,
    day,
    at,
    next,
    last,
    active,
    to_review: review,
    type,
    model,
    effort,
    priority,
    on,
    // The engine makes every ticket in the ready column, whatever the schedule.
    tickets_born: "ready",
    problem,
    // One that makes no ticket of its own: it launches this workflow.
    ...(row.workflow && { launches_workflow: row.workflow_name, launches_workflow_id: row.workflow }),
  }
}

/** What the console's form would send: the project, the goal and the workflow by their ids, the rest as given. */
function valuesOf(console: PonosConsole, { description, project, goal, workflow, ...said }: Given<typeof SCHEDULE_FIELDS>) {
  return {
    ...said,
    ...(description !== undefined && { body: description }),
    ...(project !== undefined && { project: projectIdOf(console, project) }),
    ...(goal !== undefined && { goal: goalIdOf(console, goal) }),
    ...(workflow !== undefined && { workflow: workflowIdOf(console, workflow) }),
  }
}

export const listSchedules = tool({
  name: "list_schedules",
  title: "Récurrences",
  scope: "read",
  description:
    "Liste les récurrences de Ponos (les tickets qui reviennent seuls) : nom, identifiant, projet, objectif " +
    "servi, cadence, jour et heure, prochaine et dernière occurrence, état (activée ou non), mission (le brief " +
    "de chaque ticket), type, modèle, priorité, et si les tickets naissent en brouillon ou prêts (toujours « " +
    "ready » : ils partent au démon dès leur naissance). Celle qui lance un workflow au lieu de créer un ticket porte " +
    "son nom et son identifiant (launches_workflow, launches_workflow_id). Une récurrence « à relire » a été écrite par un client " +
    "MCP et attend qu'une personne l'active.",
  properties: {
    project: PROJECT,
  },
  run: ({ console }, { project = "" }) => {
    const wanted = projectIdOf(console, project)
    const rows = console.schedules.rows().filter((row) => !wanted || row.project_id === wanted)
    return { schedules: rows.map((row) => ({ ...line(row), description: console.pages.text(row.id) })) }
  },
})

/** Turned off, whatever is asked: a person reads it, then turns it on. */
export const createSchedule = tool({
  name: "create_schedule",
  title: "Créer une récurrence",
  scope: "write",
  description:
    "Crée une récurrence, par le même circuit que la console (mêmes règles). Elle est TOUJOURS créée désactivée " +
    ": une personne la relit puis l'active depuis la console — aucun outil ne l'active. Le nom devient le titre " +
    "des tickets (suivi de la date de l'occurrence) ; ils naissent prêts (ready). Renvoie l'identifiant et la " +
    "date de la première occurrence une fois la récurrence activée.",
  properties: {
    name: { type: "string", description: "Le nom, et le titre des tickets." },
    ...SCHEDULE_FIELDS,
  },
  required: ["name", "cadence"],
  run: ({ console }, { name, ...fields }) => {
    if (!trim(name)) throw new ToolError("Une récurrence a besoin d'un nom.")
    const { schedules, board } = console
    const created = schedules.create({ ...valuesOf(console, fields), name })
    toReview(board, created.id)
    const { cadence, at, day, problem } = schedules.one(created.id)
    const first = nextOccurrence({ cadence: cadenceOf(cadence), at, day }, new Date())
    return {
      id: created.id,
      name: created.name,
      active: false,
      first_occurrence_once_active: first ? localStamp(first, "minutes") : "",
      problem,
    }
  },
})

export const updateSchedule = tool({
  name: "update_schedule",
  title: "Modifier une récurrence",
  scope: "write",
  description:
    "Modifie une récurrence (identifiant donné par list_schedules ou create_schedule), par le même circuit que " +
    "la console : seuls les champs donnés changent. Ne l'active pas, ne la lance pas, ne la supprime pas : c'est " +
    "la personne, depuis la console.",
  properties: {
    schedule: { type: "string", description: "L'identifiant de la récurrence." },
    name: { type: "string", description: "Le nom, et le titre des tickets." },
    ...SCHEDULE_FIELDS,
  },
  required: ["schedule"],
  run: ({ console }, { schedule, ...fields }) => {
    const { schedules } = console
    const { id } = schedules.one(bare(trim(schedule)))
    if (Object.keys(fields).length === 0) throw new ToolError("Rien à modifier : donnez au moins un champ.")
    const { name, ...said } = fields
    schedules.save(id, { ...valuesOf(console, said), ...(name !== undefined && { name }) })
    return line(schedules.one(id))
  },
})
