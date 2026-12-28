/* Where the nodes of a workflow go on its card: the graph in small, without a DOM.
 *
 * Not the places the nodes have in the editor. A graph is drawn there from top to bottom, on a canvas as tall as
 * the screen; a card has a strip, wide and low, so it is laid out again from left to right — a column per step
 * away from the start, a line per branch. It is a handful of numbers for an SVG, with nothing to measure: a list
 * of a hundred workflows draws a hundred of them. */

export interface PreviewNode {
  id: string
  type: string
  outputs?: readonly { id: string }[]
}
export interface PreviewEdge {
  source: string
  target: string
  output: string
}
export interface Preview {
  width: number
  height: number
  /** The middle of each node. */
  nodes: Map<string, { x: number; y: number }>
  /** The links, as the paths of an SVG. */
  links: string[]
}

/** The side of a node, and the room a step and a branch take. */
export const MARK = 24
const [STEP, BRANCH] = [46, 30]

/** The place of an output among those of its node: branches are drawn in the order they are written. */
function placeOf({ type, outputs = [] }: PreviewNode, output: string): number {
  if (type === "if") return output === "no" ? 1 : 0
  const at = outputs.findIndex(({ id }) => id === output)
  return at < 0 ? outputs.length : at
}

export function previewOf(nodes: readonly PreviewNode[], edges: readonly PreviewEdge[]): Preview {
  const after = new Map(
    nodes.map((node) => [
      node.id,
      edges
        .filter(({ source }) => source === node.id)
        .toSorted((one, other) => placeOf(node, one.output) - placeOf(node, other.output))
        .map(({ target }) => target),
    ])
  )
  const [line, begun, links] = [new Map<string, number>(), new Set<string>(), [] as [string, string][]]
  // Each after all it leads to, once reversed: the order the steps are counted in.
  const met: string[] = []
  let lines = 0
  const visit = (id: string): number => {
    begun.add(id)
    const under: number[] = []
    for (const next of new Set(after.get(id))) {
      if (!after.has(next)) continue
      if (!begun.has(next)) under.push(visit(next))
      // Begun and not placed: a way back. A graph that loops is kept, never launched, and is drawn without it.
      if (line.has(next)) links.push([id, next])
    }
    const at = under.length ? (Math.min(...under) + Math.max(...under)) / 2 : lines++
    line.set(id, at)
    met.push(id)
    return at
  }
  const led = new Set(edges.map(({ target }) => target))
  for (const { id } of [...nodes.filter((node) => !led.has(node.id)), ...nodes]) if (!begun.has(id)) visit(id)

  const step = new Map(nodes.map(({ id }) => [id, 0]))
  for (const id of met.toReversed()) {
    for (const [source, target] of links) {
      if (source === id) step.set(target, Math.max(step.get(target) ?? 0, (step.get(id) ?? 0) + 1))
    }
  }
  const at = (id: string) => ({ x: (step.get(id) ?? 0) * STEP + MARK / 2, y: (line.get(id) ?? 0) * BRANCH + MARK / 2 })
  return {
    width: Math.max(0, ...step.values()) * STEP + MARK,
    height: Math.max(0, lines - 1) * BRANCH + MARK,
    nodes: new Map(nodes.map(({ id }) => [id, at(id)])),
    links: links.map(([source, target]) => {
      const [from, to] = [at(source), at(target)]
      const [left, right] = [from.x + MARK / 2, to.x - MARK / 2]
      if (from.y === to.y) return `M${left} ${from.y}H${right}`
      // It turns in the room before its next step, whatever it goes past on the way.
      const turn = left + (STEP - MARK) / 2
      return `M${left} ${from.y}C${turn} ${from.y} ${turn} ${to.y} ${left + STEP - MARK} ${to.y}H${right}`
    }),
  }
}
