/** Whose console it is, what the runner does and has spent, and its pause. */

import { localStamp, rounded } from "@ponos/core"
import { currentPause, isDatabaseFailure, lastPlaces, scheduler, spentByProject, Spending, StoreError } from "@ponos/db"

import type { Card } from "../board.ts"
import type { PonosConsole } from "../console.ts"
import * as halting from "../halting.ts"
import { projectRows } from "../projects.ts"
import { taskShown } from "./lookups.ts"
import { tool } from "./tool.ts"

/** The cards, null while the board does not read: who you are, and what runs, is said all the same. */
function cardsOrNone(console: PonosConsole): readonly Card[] | null {
  try {
    return console.drawing.read().tickets
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    return null
  }
}

/** What the sessions ended since then cost, project by project; none when it cannot be read. */
function spentSince({ board }: PonosConsole, since: Date) {
  try {
    return spentByProject(board, since)
  } catch (error) {
    if (!isDatabaseFailure(error)) throw error
    return []
  }
}

interface Waiting {
  ticket?: string
  title?: string
  why?: string
}

/** The places as the daemon last wrote them; the configured ones, all free, when none runs. */
function placesNow({ board, config, state }: PonosConsole) {
  const written = (scheduler(state) && lastPlaces(board)) ?? {}
  const { width, free, queue } = written as { width?: number; free?: number; queue?: Waiting[] }
  const { max_concurrent: places } = config.runner
  return {
    width: width ?? places,
    free: free ?? places,
    queue: (queue ?? []).map(({ ticket = "", title = "", why = "" }) => ({ task: ticket, title, why })),
  }
}

export const whoami = tool({
  name: "whoami",
  title: "Mon compte",
  scope: "read",
  description:
    "Le compte Ponos au nom duquel vous agissez : l'adresse de la console, l'email de la personne qui s'y " +
    "connecte, le client connecté (claude.ai, Claude Code…) et son accès (lecture seule, ou lecture et " +
    "écriture), où vit le tableau (ponos.db), le nombre de projets et de tâches qui vous attendent. À appeler en " +
    "premier pour vérifier que le connecteur marche, ou quand on demande « qui suis-je ? ».",
  properties: {},
  run: ({ console, grant, address }) => {
    const writes = grant.scopes.includes("write")
    const cards = cardsOrNone(console)
    return {
      console: address,
      email: console.config.web.email.trim(),
      client: grant.name,
      access: writes ? "lecture et écriture" : "lecture seule",
      scope: `Toutes les tâches, tous les projets et toutes les idées de cette console${writes ? "" : " — en lecture seulement"}.`,
      board: "ponos.db",
      projects: cards && projectRows(console).length,
      waiting_for_you: cards && cards.filter(({ column }) => column === "blocked").length,
      version: console.version.version,
    }
  },
})

export const runnerStatus = tool({
  name: "runner_status",
  title: "Runner et dépenses",
  scope: "read",
  description:
    "Renvoie l'état du runner : le démon (en marche ou non), la pause de Ponos s'il est en pause (depuis quand, " +
    "par qui, jusqu'à quand, mode), ses places (libres, prises) et sa file d'attente avec la raison de chaque " +
    "attente, les sessions en cours et leur tâche, les tâches au statut running, et les dépenses — aujourd'hui, " +
    "sur la période demandée et par projet sur cette période, avec la limite quotidienne si elle est réglée. À " +
    "appeler pour « que fait Ponos ? » ou « combien j'ai dépensé ? ».",
  properties: {
    days: {
      type: "integer",
      minimum: 1,
      maximum: 366,
      description: "La période des dépenses, en jours jusqu'à aujourd'hui inclus (30 par défaut).",
    },
  },
  run: ({ console }, { days = 30 }) => {
    const { board, config, state } = console
    const cards = cardsOrNone(console) ?? []
    const titles = new Map(cards.map(({ short, title }) => [short, title]))
    const today = new Date()
    const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1)
    const projects = spentSince(console, since)
    return {
      daemon: scheduler(state) ? "running" : "stopped",
      pause: currentPause(state),
      interval_seconds: config.runner.interval_seconds,
      places: placesNow(console),
      sessions: console.sessionsNow().map(({ source }) => ({ task: source, title: titles.get(source) ?? "" })),
      running_tasks: cards.filter(({ column }) => column === "running").map(taskShown),
      spend: {
        today_usd: rounded(new Spending(board, state, (said) => console.journal(said)).today(), 2),
        daily_limit_usd: config.budget.daily_usd || null,
        period_days: days,
        since: localStamp(since).slice(0, 10),
        period_usd: rounded(projects.reduce((sum, { cost }) => sum + cost, 0), 2),
        by_project: projects.map(({ project, sessions, cost }) => {
          return { project: project || "(sans projet)", sessions, cost_usd: rounded(cost, 2) }
        }),
      },
    }
  },
})

/** As the console's Pause button pauses it, signed with the client's name. */
export const pauseRunner = tool({
  name: "pause_runner",
  title: "Mettre Ponos en pause",
  scope: "write",
  asksYes: true,
  description:
    "Met Ponos en pause tout entier, comme le bouton Pause de la console et `ponos pause` : plus aucune session " +
    "ne démarre (tâches prêtes, « On », réponses aux commentaires, idées), rien n'est fusionné ni publié ; les " +
    "récurrences créent encore leurs tâches, qui attendent la reprise. mode « drain » (défaut) : les sessions en " +
    "cours vont au bout. mode « now » : elles sont mises en pause aussi, leur travail sauvegardé, et reviennent " +
    "en ready à la reprise — l'annoncer à la personne et attendre son accord avant. `until` : reprise " +
    "automatique à ce moment. Sur un Ponos déjà en pause, change son mode et sa fin. La console et la " +
    "conversation restent disponibles.",
  properties: {
    mode: {
      type: "string",
      enum: ["drain", "now"],
      description: "drain (défaut) : les sessions en cours finissent ; now : elles sont mises en pause aussi.",
    },
    until: {
      type: "string",
      description:
        "Optionnel : reprise automatique à ce moment — ISO 8601, « +1h », « demain 9h », « lundi 9h ». Absent : " +
        "jusqu'à resume_runner.",
    },
  },
  run: ({ console, grant }, { mode = "drain", until = "" }) => halting.pauseRunner(console, { mode, until, by: grant.name || grant.client }),
})

export const resumeRunner = tool({
  name: "resume_runner",
  title: "Reprendre le travail de Ponos",
  scope: "write",
  asksYes: true,
  description:
    "Met fin à la pause de Ponos (pause_runner, le bouton Pause de la console, `ponos pause`) : les tâches que " +
    "la pause avait arrêtées repassent en ready, et le démon reprend la file aussitôt. Sans effet si Ponos n'est " +
    "pas en pause.",
  properties: {},
  run: ({ console }) => halting.resumeRunner(console),
})
