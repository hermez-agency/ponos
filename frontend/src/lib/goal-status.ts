/* A goal's status, in the language the console is in.
 *
 * The status is the board's own word and stays its value — `goals.py` reads
 * "actif" to know what is still worked toward —, but the runner only ever
 * writes five of them, in French, and an English console showed « actif » on
 * every goal. Those five are said in the reader's language, both ways; a word
 * a board made up is drawn as it is.
 *
 * Imports nothing, so that `node --test` reads it as it stands.
 */

const FRENCH_TO_ENGLISH: Record<string, string> = {
  actif: "active",
  "en cours": "in progress",
  "en pause": "on hold",
  atteint: "reached",
  abandonné: "given up",
}

const ENGLISH_TO_FRENCH = Object.fromEntries(Object.entries(FRENCH_TO_ENGLISH).map(([french, english]) => [english, french]))

export function goalStatus(value: string, language: "en" | "fr"): string {
  const words = language === "fr" ? ENGLISH_TO_FRENCH : FRENCH_TO_ENGLISH
  return words[value.toLowerCase()] ?? value
}
