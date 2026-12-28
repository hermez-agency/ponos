/* What the server refuses with, recognised so that it can be said in French.
 *
 * A route that refuses answers `{"error": "<sentence>"}`, and the sentence is
 * the English one the Python raised — the server does not know which language
 * the page is drawn in, and the journal it also writes is read in English. So
 * the page translates on arrival, the way it does the settings' sentences: the
 * English is the key in `french.ts`. A sentence with a name or a number in it
 * is a template here, `{{name}}` where the value goes, recognised whole and
 * translated with its values put back.
 *
 * A test holds this list to the `raise`s of the chapters the console asks
 * (`tests/test_release.py`): a refusal reworded in Python and not here would
 * quietly go back to English. A sentence this list does not know is shown as
 * it came — better the server's English than nothing. Imports nothing, like
 * `thinking.ts`, so that `node --test` reads it as it is.
 */

/** What a refusal says when the server said nothing — a proxy's page, a crash before the JSON. */
export const SILENT = "The server answered {{status}}"

export const REFUSALS: readonly string[] = [
  SILENT,
  // routes.py: around every route.
  "the board: {{error}}",
  "the body is not JSON",
  "invalid request",
  "this request is too large for the console: send files as attachments, not inside the message",
  // goals.py
  "a goal needs a name",
  "this workspace has no goals database",
  "nothing to change",
  "this board has no “{{column}}” column to point a ticket at a goal",
  "no goal with id {{id}}",
  // schedules.py
  "this workspace has no schedules database",
  "a schedule needs a name",
  "no schedule with id {{id}}",
  "unknown type “{{kind}}”",
  "unknown sub-type “{{subtype}}”",
  "unknown validation “{{word}}”: inherit, forced or free",
  "this schedule is already being launched",
  "this workflow no longer exists",
  // tickets.py: a ticket the board does not have.
  "no ticket with id {{id}}",
  // projects.py: a project, its brief and its pictures.
  "no project with id {{id}}",
  "this workspace has no projects database",
  "this brief changed in the board since it was opened",
  "this brief holds what Markdown cannot keep; saving it would lose it",
  "a project has a cover and an icon, not a {{slot}}",
  // upkeep.py: the health band's fixes, and the tidy.
  "a fix is made only once it is confirmed",
  "a run is in progress — try again once it has finished",
  // console.py: the conversations, and the commands typed beside them.
  "no such session",
  "a session needs a title",
  "no such attachment: {{identifier}} — it was removed, or the conversation is over",
  "no such attachment: {{identifier}}",
  "“{{model}}” is not a model name",
  "an OpenRouter model needs the OpenRouter key: add it in the settings",
  "nothing to send",
  "claude not found in PATH",
  "{{model}} runs on OpenRouter, which has no key: pick a Claude model, or add the key in the settings",
  "this run is for another conversation — reload the page",
  "no such waiting message",
  "wait for the turn in flight to end before sending a message again",
  "only your last message can be sent again",
  "unbalanced quotes: {{error}}",
  "no command",
  "unknown command “{{verb}}” — try one of: {{offered}}",
  "a command is already running",
  "a run needs a message from the user",
  // settings.py: a value the file cannot take.
  "{{label}}: yes or no",
  "{{label}}: a number",
  "{{label}}: “{{offered}}” is not a number",
  "{{label}}: {{minimum}} at the least",
  "{{label}}: “{{offered}}” is not an amount",
  "{{label}}: {{maximum}} at the most",
  "{{label}}: a list",
  "{{label}}: no such moment “{{moment}}”",
  "{{label}}: one of {{choices}}",
  "{{table}}: a list of {name, value}",
  "settings: a table of name → value",
  "a {{table}} row set to {{value}} has no name",
  "“{{name}}” maps to nothing — fill it in, or remove the row",
  "“{{name}}” is named twice",
  "no such setting: {{name}}",
  "Claude Code is not signed in: the sessions stay on {{name}}, which answers them. Sign in first, then choose it again.",
]

const PLACE = /\{\{(\w+)\}\}/g

/* Each template as the expression that recognises it, whole: the values are
 * the shortest that still let the rest of the sentence match. */
const recognised = (templates: readonly string[]) =>
  templates.map((template) => {
    const names = [...template.matchAll(PLACE)].map((found) => found[1])
    const source = template
      .split(PLACE)
      .map((part, index) => (index % 2 ? "(.*?)" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .join("")
    return { template, names, pattern: new RegExp(`^${source}$`, "s") }
  })

const PATTERNS = recognised(REFUSALS)

/** The template a refusal was said from, and the values it was said with — or nothing, for a sentence not on the list. */
export function refusalOf(
  message: string,
  among = PATTERNS
): { key: string; params: Record<string, string> } | undefined {
  for (const { template, names, pattern } of among) {
    const found = pattern.exec(message)
    if (!found) continue
    return { key: template, params: Object.fromEntries(names.map((name, index) => [name, found[index + 1]])) }
  }
  return undefined
}

/* A page's own refusals, kept off this list — and off the first load — when only
 * that page meets them: it recognises them with this, and says them in the words
 * its own dictionary carries (the vault's, in `vault-page.tsx`). */
export const refusals = (templates: readonly string[]) => {
  const among = recognised(templates)
  return (message: string) => refusalOf(message, among)
}
