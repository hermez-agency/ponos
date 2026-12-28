/* What keeps a workflow from being launched, said before « Launch » is pressed.
 *
 * The rules are the server's — `checkGraph`, `packages/db/src/workflows.ts`, which refuses the launch — and stay
 * its own: this page only says them earlier, node by node, where the server stops at the first. A test
 * (`test/workflow-problems.test.ts`) holds the two together. What is returned are keys of the dictionary. */

type Node = Record<string, unknown> & { id: string; type: string }
type Edge = { source: string; target: string }

export interface Problem {
  /** The node to open to fix it; none for the workflow as a whole. */
  node?: string
  said: string
}

/** As many as `MOST_NODES`, the server's. */
export const MOST_NODES = 20

const text = (value: unknown) => (typeof value === "string" ? value : "").trim()

/** What a node lacks, whatever it is linked to. */
export function nodeProblems(nodes: readonly Node[]): Problem[] {
  return nodes.flatMap((node): Problem[] => {
    const outputs = Array.isArray(node.outputs) ? (node.outputs as { label?: unknown }[]) : []
    const labels = outputs.map(({ label }) => text(label).toLowerCase())
    const unnamed = node.type === "switch" && (!labels.length || labels.includes("") || new Set(labels).size < labels.length)
    return [
      ...(text(node.text) ? [] : [{ node: node.id, said: node.type === "prompt" ? "Its text is empty" : "Its question is empty" }]),
      ...(unnamed ? [{ node: node.id, said: "Its outputs need names, all different" }] : []),
    ]
  })
}

/** What is wrong with the links. The package says it of a draft, in its own words: this is for a workflow only read. */
export function linkProblems(nodes: readonly Node[], edges: readonly Edge[]): Problem[] {
  const after = (from: string, met = new Set<string>()): Set<string> => {
    for (const { target } of edges.filter(({ source }) => source === from)) {
      if (!met.has(target)) after(target, met.add(target))
    }
    return met
  }
  const starts = nodes.filter(({ id }) => !edges.some(({ target }) => target === id))
  return [
    ...nodes.filter(({ id }) => after(id).has(id)).map(({ id }) => ({ node: id, said: "Part of a loop" })),
    ...(starts.length > 1 ? starts.map(({ id }) => ({ node: id, said: "One of several starts" })) : []),
  ]
}

/** The package's words for what the server refuses too; the rest of what it says is only worth a look. */
export const REFUSED_LINKS = ["Isolated node", "Part of a loop", "One of several starts"]
