import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { spendingCsv } from "../../server/statistics.ts"

export const Route = createFileRoute("/api/spending.csv")({
  server: {
    handlers: answered({
      GET: (call) => {
        const month = call.query("month")
        const text = spendingCsv(call.console, {
          from: call.query("from"),
          to: call.query("to"),
          project: call.query("project"),
          month,
        })
        const headers = {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="spending-${month || "period"}.csv"`,
        }
        // The byte-order mark is what makes a spreadsheet read the accents as UTF-8.
        return new Response(`\uFEFF${text}`, { headers })
      },
    }),
  },
})
