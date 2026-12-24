/**
 * What a run writes down: on the ticket, on the board, on your phone — `reports.py`.
 *
 * A session does the work; `reports/` is everything said *about* it. `Voice` decides the
 * words, this what is worth saying at all, and where. Here is what the other chapters are
 * handed of it: the half of `DeliveryDesk` a run no longer has to write.
 */

import type { DeliveryDesk } from "./delivery/desk.ts"
import type { Allowance } from "./reports/allowance.ts"
import { sessionValue, setColumns } from "./reports/columns.ts"
import { comment, discussionOf } from "./reports/comments.ts"
import { networkRetry, outOfCredit, requeue } from "./reports/credits.ts"
import type { CreditDesk } from "./reports/desk.ts"
import { fail, filed, whyStopped } from "./reports/endings.ts"
import { guarded } from "./reports/guarded.ts"
import { announce, tell } from "./reports/tell.ts"

export type Reporting = Pick<
  DeliveryDesk,
  | "set"
  | "comment"
  | "fail"
  | "announce"
  | "underReserve"
  | "discussionOf"
  | "sessionValue"
  | "outOfCredit"
  | "requeue"
  | "networkRetry"
  | "filed"
  | "whyStopped"
  | "tell"
  | "guarded"
>

/** Those of one run, bound to it. */
export function reporting(desk: CreditDesk, allowance: Pick<Allowance, "underReserve">): Reporting {
  return {
    set: (ticket, values) => setColumns(desk, ticket, values),
    comment: (ticket, text) => comment(desk, ticket, text),
    fail: (ticket, stop) => fail(desk, ticket, stop),
    announce: (title, body) => announce(desk, title, body),
    underReserve: async () => (await allowance.underReserve()) > 0,
    discussionOf: (ticket) => discussionOf(desk, ticket),
    sessionValue: (session, home) => sessionValue(desk, session, home),
    outOfCredit: (outcome) => outOfCredit(desk, outcome),
    requeue: (ticket, status, outcome) => requeue(desk, ticket, status, outcome),
    networkRetry: (ticket, status, outcome, home) => networkRetry(desk, ticket, status, outcome, home),
    filed: (job, outcome, ...rest) => filed(desk, job, outcome, ...rest),
    whyStopped: (outcome, code) => whyStopped(desk, outcome, code),
    tell: (ticket, told) => tell(desk, ticket, told),
    guarded: (ticket, work) => guarded(desk, ticket, work),
  }
}
