/**
 * Everywhere the runner is heard besides the ticket: the bell and the phones subscribed to it,
 * the screen of this machine, Telegram and Slack.
 *
 * A run does not wait for any of them: each is put in a line of its own and said in the order
 * it happened. `settled` is for a process about to end, which would lose what is still in
 * them — a question nobody would then have been asked.
 */

import type { Voice } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import { bellOf, type Database, type Masking, ringBell } from "@ponos/db"

import { type Channel, type Wire } from "./channels/channel.ts"
import { openChannels } from "./channels/open.ts"
import type { Http } from "./http.ts"
import { log } from "./log.ts"
import { notify } from "./notify.ts"
import { ringPhones } from "./push.ts"
import type { Outward, Shown } from "./reports/desk.ts"

export interface OutsideDesk {
  readonly board: Database
  readonly state: string
  readonly config: Config
  readonly voice: Voice
  readonly masking: Pick<Masking, "mask">
}

/** What was said one after the other, and what is still being said. */
class Line {
  #last: Promise<unknown> = Promise.resolve()

  say<T>(speak: () => Promise<T>, otherwise: T): Promise<T> {
    const said = this.#last.then(speak).catch((error: unknown) => {
      // Never a reason for a ticket to fail.
      log.error(`something could not be told: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
      return otherwise
    })
    this.#last = said
    return said
  }
  get settled(): Promise<unknown> {
    return this.#last
  }
}

export class Outside implements Outward {
  readonly #desk: OutsideDesk
  readonly #http: Pick<Http, "send">
  readonly #lines = { screen: new Line(), phones: new Line(), channels: new Line() }
  /** The day the closed screen was last said: a switch off for weeks is otherwise only found in the file. */
  #offSaid = ""

  constructor(desk: OutsideDesk, http: Pick<Http, "send">) {
    this.#desk = desk
    this.#http = http
  }

  get #wire(): Wire {
    const { mask } = this.#desk.masking
    return { http: this.#http, mask }
  }

  readonly ring: Outward["ring"] = ({ code, name, text, ticket, title, verdict }) => {
    const { board, config, masking, state } = this.#desk
    const kind = bellOf(verdict, code)
    if (!kind || !ringBell(board, kind, ticket.id, name)) return
    const phones = { board, state, http: this.#http, mask: masking.mask, contact: config.web.email }
    void this.#lines.phones.say(() => ringPhones(phones, { kind, ticket: ticket.id, title, body: text }), 0)
  }

  readonly screen: Outward["screen"] = (shown: Shown) => {
    const { config, masking, voice } = this.#desk
    const { link = "", pullRequest = "", text, title, urgent = false, warning = false } = shown
    if (!config.notify.desktop) {
      const today = new Date().toDateString()
      if (this.#offSaid !== today) log.quiet("notify: desktop notifications are off (notify.desktop = false)")
      this.#offSaid = today
      return
    }
    const action = voice.say("open-ticket")
    // A desktop draws the click on a notification as no button: beside the pull request, the
    // ticket needs one of its own to be seen as a choice.
    const buttons =
      link && pullRequest
        ? [
            { label: voice.say("see-pull-request"), url: pullRequest },
            { label: action, url: link },
          ]
        : []
    const said = { title: masking.mask(title), body: masking.mask(text), urgent, warning, link, action, buttons }
    void this.#lines.screen.say(() => notify(said), false)
  }

  readonly channels = (): Channel[] => openChannels(this.#wire, this.#desk.config.notify)

  /** How many channels took it. */
  readonly send: Outward["send"] = (text, about) => {
    const channels = this.channels()
    if (channels.length === 0) return Promise.resolve(0)
    const everywhere = async () => (await Promise.all(channels.map((one) => one.send(text, about)))).filter(Boolean).length
    return this.#lines.channels.say(everywhere, 0)
  }

  readonly settled = async (): Promise<void> => {
    const { channels, phones, screen } = this.#lines
    await Promise.all([channels.settled, phones.settled, screen.settled])
  }
}
