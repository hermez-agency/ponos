import { z } from "zod"

export const MachineOpening = z.object({
  at: z.string(),
  who: z.string(),
  door: z.enum(["desktop", "terminal"]),
  address: z.string(),
  profile: z.string(),
}).describe("One door opened: who, when, from where.")

export const MachinePass = z.object({
  pass: z.string(),
}).describe("What a confirmed door gets: the pass its WebSocket carries, good once, for a minute.")

export const MachineProfile = z.object({
  name: z.string(),
  identity: z.string(),
  holder: z.enum(["", "session", "person"]).describe("\"\" when nobody holds it."),
  ticket: z.string().describe("The ticket whose session holds it."),
  who: z.string().describe("The person who holds it."),
  since: z.string(),
}).describe("A browser profile of `[browsers]`, and who holds it.")

export const MachineState = z.object({
  desktop: z.boolean().describe("Whether there is a desktop to show: the container's screen, or `[machine] desktop`."),
  terminal: z.boolean(),
  second_factor: z.boolean().describe("Whether a TOTP code is asked before a door opens."),
  reachable: z.boolean().describe("Whether this request comes from this machine or the tailnet, where the doors open."),
  address: z.string().describe("The address this request comes from, as the console reads it."),
  profiles: z.array(MachineProfile),
  openings: z.array(MachineOpening).describe("The latest openings, newest first."),
}).describe("What the Machine page is drawn from.")

export const MachineUnblocking = z.object({
  pass: z.string(),
  profile: z.string().describe("The browser profile opened on the desktop, held by you until « I'm done » or « Cancel »."),
  url: z.string().describe("The page that stopped the session, which the profile was opened at."),
  reason: z.string().describe("Why the session stopped, as it said it."),
  ask: z.string().describe("What it asked of you, if it asked something."),
  minutes: z.int().describe("How long the profile stays yours once the panel is closed: `[machine] unblock_minutes`."),
  keep_seconds: z.int().describe("How often the open panel says so, for the profile to stay yours."),
}).describe("A ticket being unblocked on the machine: the desktop's pass, and what to get past there.")

export const McpServer = z.object({
  name: z.string(),
  target: z.string(),
  state: z.enum(["ok", "auth", "error"]),
}).describe("One MCP server Claude Code holds, as `claude mcp list` says it.")

export const McpServers = z.object({
  available: z.boolean(),
  failed: z.boolean(),
  servers: z.array(McpServer),
})

export const McpTest = z.object({
  ok: z.boolean(),
  code: z.string(),
  status: z.int(),
  seen: z.string().optional(),
}).describe("The answer of the connection test: `code` says why it failed, the page says what to do.")
