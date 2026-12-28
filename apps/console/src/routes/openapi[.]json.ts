import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../server/answers.ts"

/** What the API answers, for who writes against it: behind the same door as the API. */
export const Route = createFileRoute("/openapi.json")({
  server: {
    handlers: answered({
      GET: async ({ console }) => {
        // Three hundred shapes nothing else here needs: made when somebody asks.
        const { openapi } = await import("../server/openapi.ts")
        return Response.json(openapi(console.version.version))
      },
    }),
  },
})
