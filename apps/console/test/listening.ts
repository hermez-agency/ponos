/** A browser's connection to `/api/events`, read event by event, and cut when the case says so. */

import { request } from "node:http"

export interface Heard {
  id: number
  event: string
  data: Record<string, unknown>
}

export interface Listening {
  status: number
  headers: Record<string, string>
  /** What came so far, comments and `retry` included. */
  raw: () => string
  heard: () => Heard[]
  cut: () => void
  /** Fulfilled when the console is the one that ends it. */
  ended: Promise<void>
}

function eventOf(block: string): Heard | null {
  const said = new Map(block.split("\n").map((line) => [line.slice(0, line.indexOf(": ")), line.slice(line.indexOf(": ") + 2)]))
  const [id, event, data] = [said.get("id"), said.get("event"), said.get("data")]
  return id && event && data ? { id: Number(id), event, data: JSON.parse(data) } : null
}

export function listen(address: string, path: string, headers: Record<string, string>): Promise<Listening> {
  return new Promise((opened, failed) => {
    const asking = request(new URL(path, address), { headers, agent: false }, (answer) => {
      let raw = ""
      answer.setEncoding("utf8").on("data", (text: string) => {
        raw += text
      })
      answer.on("error", () => {}) // cut from here
      opened({
        status: answer.statusCode ?? 0,
        headers: Object.fromEntries(Object.entries(answer.headers).map(([name, value]) => [name, String(value)])),
        raw: () => raw,
        // The last piece may be half of one.
        heard: () => raw.split("\n\n").slice(0, -1).flatMap((block) => eventOf(block) ?? []),
        cut: () => asking.destroy(),
        ended: new Promise((over) => {
          answer.once("end", over)
        }),
      })
    })
    asking.once("error", failed)
    asking.end()
  })
}
