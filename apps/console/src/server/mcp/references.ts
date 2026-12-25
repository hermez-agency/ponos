/** The arguments several tools take, said to Claude in the same words. */

import type { Fields } from "./tool.ts"

export const TASK = {
  type: "string",
  description:
    "L'identifiant de la tâche : le public (PON-142, sans tenir compte de la casse), le long (32 caractères " +
    "hexadécimaux) ou le court (8 caractères) que renvoient list_tasks et get_task. Dans tes messages, désigne " +
    "une tâche par son identifiant public.",
} as const satisfies Fields[string]

export const PROJECT = {
  type: "string",
  description: "Le nom du projet (tel que list_projects le renvoie, sans tenir compte de la casse) ou son identifiant.",
} as const satisfies Fields[string]
