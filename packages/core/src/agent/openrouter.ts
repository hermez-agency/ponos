/**
 * One key, and every model behind it — `openrouter.py`.
 *
 * It reaches a session in two ways. The key in its environment, under the name every library
 * looks for: the work can call whatever model it needs. And, with `route_sessions`, the session
 * itself run there: every model named anywhere is then a slug, Claude in Chrome does not load,
 * and the bill is OpenRouter's. An empty key adds nothing to anything.
 *
 * And the runner listens with it: Claude Code reads no audio, so a dictated message becomes
 * text here before it reaches a session.
 */

import { trim, trimEnd } from "../text.ts"
import { isTable } from "./guard-rules.ts"
import { type Answer, type Http, Unanswered } from "./http.ts"
import { OPENROUTER, type OpenRouter } from "./settings.ts"

const textOf = (value: unknown): string => (typeof value === "string" ? value : value ? String(value) : "")

/** Whether this is an OpenRouter slug, `vendor/model`, and no Claude name. */
export function isSlug(model: string): boolean {
  return trim(model).includes("/")
}

/** What a browser records in, as the endpoint names it; anything else goes as it came. */
const FORMATS: Readonly<Record<string, string>> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/flac": "flac",
}

/** In seconds. A dictated sentence is seconds of audio, a minute already a long one. */
const TRANSCRIPTION_TIMEOUT = 90
const CATALOGUE_TIMEOUT = 15
/** A few hundred models that change a few times a week: not asked once per page opened. */
const CATALOGUE_TTL = 600

/** Nothing to ask, or nobody to answer: said as the reason, not as an error code. */
export class Unavailable extends Error {}
/** OpenRouter was asked, and did not answer with text. */
export class TranscriptionError extends Error {}

export function openrouterBase({ base_url }: Pick<OpenRouter, "base_url">): string {
  return trimEnd(base_url, "/") || OPENROUTER.base_url
}

/** Where Claude Code is pointed: it adds `/v1/messages` itself. */
export function anthropicUrl(settings: OpenRouter): string {
  return openrouterBase(settings).replace(/\/v1$/, "")
}

/** What points a session at OpenRouter: a bearer token, which is what a gateway expects. */
export function routed(settings: OpenRouter): Record<string, string> {
  return { ANTHROPIC_BASE_URL: anthropicUrl(settings), ANTHROPIC_AUTH_TOKEN: settings.key }
}

export function audioFormat(type: string): string {
  const kind = trim(type.split(";", 1)[0] ?? "").toLowerCase()
  return FORMATS[kind] ?? (kind.split("/").at(-1) || "webm")
}

/** The sentence an HTTP error came with, rather than its number alone. */
function refusal(answer: Answer): string {
  const said = answer.json()
  const error = isTable(said) ? said["error"] : null
  const message = isTable(error) ? textOf(error["message"]) : ""
  return trim(`${answer.status} ${message || answer.reason}`)
}

/** The words in a recording. `language` is an ISO-639-1 code, or "": a wrong guess is worse than none. */
export async function transcribe(
  http: Http,
  settings: OpenRouter,
  audio: Uint8Array,
  type: string,
  language = "",
): Promise<string> {
  if (!settings.key) {
    throw new Unavailable(
      "no OpenRouter key — dictation is transcribed by OpenRouter: set openrouter.key in the settings",
    )
  }
  if (audio.length === 0) throw new RangeError("the recording is empty")
  const body = {
    model: settings.transcription_model,
    input_audio: { data: Buffer.from(audio).toString("base64"), format: audioFormat(type) },
    ...(language && { language }),
  }
  let answer: Answer
  try {
    answer = await http.send("POST", `${openrouterBase(settings)}/audio/transcriptions`, {
      body: JSON.stringify(body),
      headers: { Authorization: `Bearer ${settings.key}`, "Content-Type": "application/json", "X-Title": "ponos" },
      timeout: TRANSCRIPTION_TIMEOUT,
    })
  } catch (error) {
    if (!(error instanceof Unanswered)) throw error
    throw new TranscriptionError(`OpenRouter could not be reached: ${error.message}`, { cause: error })
  }
  if (answer.status >= 400) throw new TranscriptionError(`OpenRouter refused the recording: ${refusal(answer)}`)
  const said = answer.json()
  if (said === undefined) throw new TranscriptionError("OpenRouter answered something that is not JSON")
  const text = isTable(said) ? said["text"] : null
  if (typeof text !== "string") throw new TranscriptionError("OpenRouter answered without a transcription")
  return trim(text)
}

export interface OpenRouterModel {
  id: string
  name: string
  /** In dollars per million tokens, null when unsaid. */
  input: number | null
  output: number | null
  /** Without them Claude Code cannot work. */
  tools: boolean
}

/** A token is priced as a string; a negative price is its router's own, and no cost. */
function perMillion(pricing: unknown, which: string): number | null {
  const said = isTable(pricing) ? pricing[which] : undefined
  const price = typeof said === "number" || (typeof said === "string" && trim(said)) ? Number(said) : -1
  return price >= 0 ? Number((price * 1_000_000).toFixed(4)) : null
}

/** Every model OpenRouter offers, asked once in a while. */
export class Catalogue {
  readonly #http: Http
  readonly #kept = new Map<string, { at: number; models: OpenRouterModel[] }>()

  constructor(http: Http) {
    this.#http = http
  }

  /** `Unavailable` when it cannot be read: the console still offers Claude's, and says why the rest is missing. */
  async models(settings: OpenRouter): Promise<OpenRouterModel[]> {
    const base = openrouterBase(settings)
    const kept = this.#kept.get(base)
    if (kept && performance.now() - kept.at < CATALOGUE_TTL * 1000) return kept.models
    let answer: Answer
    try {
      answer = await this.#http.send("GET", `${base}/models`, {
        headers: { Authorization: `Bearer ${settings.key}`, "X-Title": "ponos" },
        timeout: CATALOGUE_TIMEOUT,
      })
    } catch (error) {
      if (!(error instanceof Unanswered)) throw error
      throw new Unavailable(`OpenRouter could not be reached: ${error.message}`, { cause: error })
    }
    if (answer.status >= 400) throw new Unavailable(`OpenRouter refused the list of models: ${refusal(answer)}`)
    const said = answer.json()
    if (said === undefined) throw new Unavailable("OpenRouter answered something that is not JSON")
    const data = isTable(said) && Array.isArray(said["data"]) ? said["data"] : []
    const models = data
      .filter(isTable)
      .filter((item) => item["id"])
      .map((item) => ({
        id: textOf(item["id"]),
        name: textOf(item["name"]) || textOf(item["id"]),
        input: perMillion(item["pricing"], "prompt"),
        output: perMillion(item["pricing"], "completion"),
        tools: Array.isArray(item["supported_parameters"]) && item["supported_parameters"].includes("tools"),
      }))
    this.#kept.set(base, { at: performance.now(), models })
    return models
  }
}
