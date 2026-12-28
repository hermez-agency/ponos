/* What Claude Code answers when nobody is signed in to it, recognised.
 *
 * It answers a message with a sentence of its own — « Not logged in · Please
 * run /login » — that names a command nobody can type here, in English. The
 * page says it in its place (`signed-out.tsx`), for the conversations already
 * on disk as for the next ones, so it is recognised here and not on the
 * server. Whole and on its own only: an answer that quotes the sentence is an
 * answer. Imports nothing, so that `node --test` reads it as it stands.
 */

const SAID =
  /^(?:not logged in\b|login expired\b|failed to authenticate\b|oauth (?:session|token)\b[^.\n]*\bexpired\b)[^\n]*$/i

/** Whether this is Claude Code saying that nobody is signed in to it. */
export const signedOut = (text: string | undefined): boolean => {
  const said = text?.trim() ?? ""
  return said.length <= 400 && SAID.test(said)
}
