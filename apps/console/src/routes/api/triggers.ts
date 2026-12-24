import { HOOK_PER_HOUR, listTriggers, TRIGGER_PRESETS } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { byName } from "../../server/folder.ts"

/** The incoming triggers, the presets a new one starts from, and the projects it may name. */
export const Route = createFileRoute("/api/triggers")({
  server: {
    handlers: answered({
      GET: (call) => {
        const projects = call.console.projects().toSorted((one, other) => byName(one.name, other.name))
        const names = new Map(projects.map(({ id, name }) => [id, name]))
        return call.json({
          hooks: listTriggers(call.console.board).map((hook) => ({ ...hook, project_name: names.get(hook.project) ?? "" })),
          presets: TRIGGER_PRESETS.map(({ event: _event, ...preset }) => preset),
          projects,
          per_hour: HOOK_PER_HOUR,
        })
      },
    }),
  },
})
