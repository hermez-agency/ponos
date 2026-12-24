const LONGEST = 3000

/** What a resolving session wrote above its RESULT line: its report. */
export function reportOf(answer: string): string {
  const lines = answer.trim().split("\n")
  const verdict = lines.findLastIndex((line) => /^[*# ]*RESULT:/i.test(line.trim()))
  const report = (verdict < 0 ? lines : lines.slice(0, verdict)).join("\n").trim()
  if (report.length <= LONGEST) return report
  const kept = report.slice(0, LONGEST)
  const last = kept.lastIndexOf("\n")
  return `${last < 0 ? kept : kept.slice(0, last)}\n…`
}
