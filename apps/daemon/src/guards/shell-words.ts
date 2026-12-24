/**
 * A command line cut into the words a POSIX shell would hand its commands — `shlex.split`.
 * It expands nothing and knows no operator: `segments` cuts the line at those first.
 */

const isSpace = (character: string): boolean => " \t\r\n".includes(character)

/** The words, their quotes and escapes undone; null when a quote or an escape is left open. */
export function split(line: string): string[] | null {
  const words: string[] = []
  let word: string | null = null
  let quote = ""
  for (let at = 0; at < line.length; at += 1) {
    const character = line.charAt(at)
    if (character === quote) {
      quote = ""
    } else if (character === "\\" && quote !== "'") {
      const next = line.charAt(at + 1)
      if (!next) return null
      // Between double quotes, only a quote and a backslash are escaped: any other keeps it.
      word = (word ?? "") + (quote && next !== quote && next !== "\\" ? `\\${next}` : next)
      at += 1
    } else if (!quote && isSpace(character)) {
      if (word !== null) words.push(word)
      word = null
    } else if (!quote && (character === "'" || character === '"')) {
      quote = character
      word ??= ""
    } else {
      word = (word ?? "") + character
    }
  }
  if (quote) return null
  if (word !== null) words.push(word)
  return words
}

/** The simple commands of a line, each as its words; an unbalanced one, cut at its spaces. */
export function segments(command: string): string[][] {
  return command
    .split(/&&|\|\||[;|\n]/)
    .map((part) => split(part) ?? part.trim().split(/\s+/))
    .filter((words) => words.length > 0)
}
