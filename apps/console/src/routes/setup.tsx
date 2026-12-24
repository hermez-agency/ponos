import { createFileRoute } from "@tanstack/react-router"

/** The steps of the first connection, for somebody already in: the guard marks the page so. Drawn by the root. */
export const Route = createFileRoute("/setup")({ ssr: false })
