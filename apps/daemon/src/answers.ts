/**
 * What was written on a phone, brought to the board — `answers` and `ticketed` of `reports.py`.
 *
 * The bridge is one line long on purpose: an answer becomes a comment, and a comment is
 * *already* how a blocked ticket wakes up. A « oui » typed on a phone takes the exact path of
 * one typed in the console. Done before the queue is read, so that a ticket answered thirty
 * seconds ago is picked up by this very look.
 */

import {
  afterwards,
  decide,
  firstLine,
  masked,
  pageTemplate,
  PROPERTIES,
  publicId,
  relayedFrom,
  spelledReply,
  STATUS,
  trim,
  understood,
  type Voice,
  waitingOn,
} from "@ponos/core"
import { type Config, reachesAway } from "@ponos/core/agent"
import { byCodePoint, type Database, getTicket, type Ledger } from "@ponos/db"

import { type Command, projectIn, readCommand, titled } from "./channels/capture.ts"
import { type Channel, ChannelError, type Reply } from "./channels/channel.ts"
import { isNews } from "./channels/memory.ts"
import type { Http } from "./http.ts"
import { TranscriptionError, transcribe, Unavailable } from "./openrouter.ts"
import { isRefusal, type Outward } from "./reports/desk.ts"
import { routeMessage } from "./steering.ts"

export interface AnswersDesk {
  readonly board: Database
  readonly config: Config
  readonly ledger: Ledger
  readonly voice: Voice
  readonly dryRun: boolean
  readonly say: (message: string) => void
  readonly outward: Pick<Outward, "channels">
  readonly http: Http
}

/** Read every channel; how many answers were written. */
export async function answers(desk: AnswersDesk): Promise<number> {
  const { config, dryRun, outward, say } = desk
  if (dryRun || !config.notify.replies || !reachesAway(config.notify)) return 0
  let answered = 0
  for (const channel of outward.channels()) {
    let replies: Reply[]
    try {
      replies = await channel.collect()
    } catch (error) {
      if (!(error instanceof ChannelError)) throw error
      if (isNews(channel.name, error.message)) say(`  ! ${channel.name} not readable: ${error.message}`)
      continue
    }
    if (isNews(channel.name, "")) say(`  ✓ ${channel.name} readable again`)
    for (const reply of replies) {
      const command = readCommand(reply.text)
      if (command) await written(desk, channel, reply, command)
      else if (await answer(desk, channel, reply)) answered += 1
    }
  }
  return answered
}

const titleCased = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

/** Whether it was written on its ticket. */
async function answer({ board, ledger, say, voice }: AnswersDesk, channel: Channel, reply: Reply): Promise<boolean> {
  const { text, ticket, who } = reply
  if (!ticket) {
    // Silence for the ordinary talk of a room. A bare “oui” that landed nowhere was meant for us.
    if (decide(text)) await channel.acknowledge(reply, voice.say("nothing-waiting"))
    return false
  }
  const title = reply.title || ticket
  try {
    const asked = waitingOn(ledger.comments(ticket).map((comment) => comment.text))
    const said = masked(text)
    const comment = [relayedFrom(voice, titleCased(channel.name), who), ...spelledReply(said, voice, asked)].join("\n")
    // A session going on the ticket is spoken to, not written under.
    const given = afterwards(said)
    const isGiven = routeMessage(board, ticket, given.text, { mode: given.mode, comment })
    if (!isGiven) ledger.comment(ticket, comment)
    say(`  ↩ ${title} — ${isGiven ? "given to the running session" : `answered from ${channel.name}, back in the queue`}`)
    await channel.acknowledge(reply, voice.say("noted", { title }))
    return !isGiven
  } catch (error) {
    if (!isRefusal(error)) throw error
    const why = firstLine(error)
    say(`    ! the answer could not be written to the board: ${why}`)
    await channel.acknowledge(reply, voice.say("answer-refused", { error: why }))
    return false
  }
}

/**
 * A ticket written from a phone, and told back with its link. Only where `allowed_users` names
 * who may write one: a ticket in Ready is a session with every permission, and « anybody in the
 * chat » is the right reach for an answer and the wrong one for a command.
 */
async function written(desk: AnswersDesk, channel: Channel, reply: Reply, { ready, text }: Command): Promise<void> {
  const { voice } = desk
  const back = (message: string) => channel.acknowledge(reply, message)
  if (channel.allowed.size === 0) return void (await back(voice.say("ticket-unnamed")))
  let heard = ""
  try {
    heard = reply.audio ? await listened(desk, channel, reply) : ""
  } catch (error) {
    if (![ChannelError, Unavailable, TranscriptionError, RangeError].some((kind) => error instanceof kind)) throw error
    return void (await back(voice.say("ticket-unheard", { error: firstLine(error) })))
  }
  const projects = projectsOf(desk)
  const names = projects.map(({ title }) => title)
  const named = projectIn(trim(`${text}\n${heard}`), names)
  const project = named.project || projectIn(`${channel.defaultProject} .`, names).project
  if (!trim(named.rest)) return void (await back(voice.say("ticket-empty")))
  if (!project && names.length > 0) return void (await back(voice.say("ticket-which", { names: names.toSorted(byCodePoint).join(", ") })))
  const { body, title } = titled(named.rest)
  try {
    const id = drafted(desk, { title, body, ready, project: projects.find((one) => one.title === project)?.id ?? "" })
    const made = getTicket(desk.board, id)
    const publicName = made && publicId(made)
    const called = publicName ? `${title} (${publicName})` : title
    desk.say(`  + ${called} — written from ${channel.name}`)
    const state = voice.say(ready ? "ticket-ready" : "ticket-draft")
    await back(voice.say("ticket-created", { state, title: called, project: project || "—", url: desk.ledger.page(id).url }))
  } catch (error) {
    if (!isRefusal(error)) throw error
    await back(voice.say("ticket-refused", { error: firstLine(error) }))
  }
}

async function listened({ config, http }: AnswersDesk, channel: Channel, reply: Reply): Promise<string> {
  const { audio, type } = await channel.recording(reply)
  const asked = trim(config.runner.language)
  return transcribe(http, config.openrouter, audio, type, asked && understood(asked))
}

function projectsOf({ ledger }: AnswersDesk): { id: string; title: string }[] {
  try {
    return ledger.query("projects").filter(({ title }) => title)
  } catch (error) {
    if (!isRefusal(error)) throw error
    return []
  }
}

/** Its type is left empty: it is classified before it runs, as one written in the console. */
function drafted(
  { ledger, voice }: AnswersDesk,
  { body, project, ready, title }: { title: string; body: string; ready: boolean; project: string },
): string {
  const id = ledger.create("tickets", title, {
    [PROPERTIES.status]: ready ? STATUS.ready : STATUS.draft,
    ...(project && { [PROPERTIES.project]: [project] }),
  })
  ledger.append(id, pageTemplate(voice, body))
  return id
}
