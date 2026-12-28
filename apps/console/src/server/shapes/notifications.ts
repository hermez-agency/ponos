import { z } from "zod"

export const Notification = z.object({
  id: z.int(),
  kind: z.enum(["question", "review", "ci", "failed", "blocked"]),
  ticket: z.string(),
  title: z.string(),
  at: z.string(),
  read: z.boolean(),
  count: z.int().describe("How many times the ticket rang for this kind: one line says them all."),
})

export const Bell = z.object({
  items: z.array(Notification).describe("One per ticket, by what it rang for last."),
  unread: z.int().describe("Tickets waiting, not notifications."),
}).describe("The bell as the stream says it — a state, replayed to every tab that connects.")

export const Orca = z.object({
  state: z.enum(["on", "off", "unavailable"]).describe("`unavailable` without GNOME, `gsettings` or `orca`: the page hides its switch."),
  service: z.string().describe("`systemctl --user is-active orca.service`; \"\" where unavailable."),
  startup: z.string().describe("`systemctl --user is-enabled orca.service`; \"\" where unavailable."),
  leased: z.boolean().describe("Whether a session that drives the desktop is running: Orca is given back when it ends."),
}).describe("The GNOME screen reader as it really is — see `orca.py`.")

export const PushDevice = z.object({
  endpoint: z.string(),
  label: z.string().describe("What the browser said it was when it subscribed: \"Android\", \"iPhone\"…"),
  who: z.string().describe("The account that subscribed it, \"\" for the console's own sign-in."),
  created: z.string(),
}).describe("A browser the bell is pushed to — see `push.py`.")

export const Push = z.object({
  available: z.boolean().describe("Whether this installation can send a push at all: `cryptography` is installed."),
  key: z.string().describe("The console's public key, the browser's `applicationServerKey` — \"\" when not available."),
  devices: z.array(PushDevice),
}).describe("What a browser needs to subscribe to the bell, and who already did.")

export const PushSent = z.object({
  status: z.int().describe("What the push service answered: 201 when it took the message, 0 when it did not answer."),
})
