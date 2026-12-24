import { createFileRoute } from "@tanstack/react-router"

import { answered, html } from "../server/answers.ts"
import { invitePage } from "../server/pages.ts"

/** What an invitation's link opens: the form that makes its account, or why not. */
export const Route = createFileRoute("/invite")({
  server: {
    handlers: answered({
      GET: (call) => html(invitePage(call.asking.language(), call.console.accounts.invited(call.query("code")))),
    }),
  },
})
