import { z } from "zod"

export const Account = z.object({
  id: z.int().describe("0 for the console's own sign-in, which is no row of the table."),
  email: z.string(),
  name: z.string(),
  role: z.enum(["reader", "member", "admin"]),
  created: z.string(),
  owner: z.boolean(),
})

export const Invitation = z.object({
  id: z.int(),
  role: z.enum(["reader", "member", "admin"]),
  by: z.string().describe("The name of who drew it."),
  created: z.string(),
  expires: z.string(),
}).describe("An invitation nobody has taken yet — never its link, which is seen once.")

export const Accounts = z.object({
  accounts: z.array(Account),
  invitations: z.array(Invitation),
})

export const AuditEntry = z.object({
  at: z.string(),
  who: z.string().describe("The name, as it was then; empty for the token."),
  email: z.string(),
  action: z.enum(["created", "moved", "told", "decided", "priority", "scheduled", "after", "model", "effort", "on", "goal", "launched", "workflow", "result", "revise", "forked"]),
  detail: z.string().describe("The column moved to, the choice made, the priority set, the date set (\"now\" when removed)."),
})

export const Audit = z.object({
  entries: z.array(AuditEntry),
}).describe("What was done to one ticket from the console, by whom, newest first.")

export const Invited = z.object({
  link: z.string(),
  invitation: Invitation,
}).describe("An invitation drawn: the link to copy, the only time it is given.")

export const Me = z.object({
  email: z.string().describe("Empty for the token, which is the machine rather than somebody."),
  name: z.string(),
  role: z.enum(["reader", "member", "admin"]),
  owner: z.boolean().describe("The console's own sign-in, or the token: the first admin, never deleted."),
  shared: z.boolean().describe("Somebody besides the console's own sign-in has an account."),
}).describe("Who this browser is signed in as, and what it may do — see `web/accounts.py`.")

export const Ok = z.object({
  ok: z.boolean(),
})
