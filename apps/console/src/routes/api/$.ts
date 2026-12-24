import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** Under `/api/`, an address no route serves is said in JSON, and never drawn. */
export const Route = createFileRoute("/api/$")({ server: { handlers: answered({}) } })
