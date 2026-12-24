/**
 * Claude Code's own signature, in the two shapes it takes: the trailer under a commit and the
 * line under a pull request. A whole line each, and only those: a sentence that merely
 * mentions Claude Code is somebody's text.
 */
const SIGNATURE =
  /^\s*(?:co-authored-by:[^\n]*<noreply@anthropic\.com>|(?:\u{1f916}\s*)?generated with \[?claude code\]?(?:\([^)\s]*\))?\.?)\s*$/iu

/**
 * The text without the lines by which Claude Code signs (`[claude] attribution`): the net
 * under a session launched unsigned that wrote one all the same. The blank line that only
 * separated a removed line from the rest goes with it.
 */
export function unsigned(body: string): string {
  const lines = body.split("\n")
  const kept: string[] = []
  for (const [index, line] of lines.entries()) {
    if (!SIGNATURE.test(line)) {
      kept.push(line)
      continue
    }
    if (kept.length > 0 && !kept.at(-1)?.trim() && !lines[index + 1]?.trim()) kept.pop()
  }
  return kept.length === lines.length ? body : kept.join("\n")
}
