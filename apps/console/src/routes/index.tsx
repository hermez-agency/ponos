import { createFileRoute } from "@tanstack/react-router"

/** The console: which of its pages is in the query string — see `lib/router.tsx`. Drawn by the root. */
export const Route = createFileRoute("/")({ ssr: false })
