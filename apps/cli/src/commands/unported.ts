/** The commands the rewrite does not have yet: they say so, and by which ticket they come. */

import { complain } from "../terminal.ts"

export function unported(command: string, ticket: string): 1 {
  complain(`ponos: \`${command}\` is not in the rewrite yet (${ticket}): use the installed ponos for it`)
  return 1
}
