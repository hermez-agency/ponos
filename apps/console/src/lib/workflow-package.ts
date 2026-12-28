/* What the workflow editor needs of react-resource-view's `workflowView()` and the package has no option for.
 *
 * The package draws the graph and holds it: its draft, its history, which node is opened, whether it is saved.
 * It hands the application the window of a node, its icon and its footer (`workflow-editor.tsx`), and nothing
 * else: no way to open a node from outside — the address, a problem that leads to it —, none to hear that the
 * draft is not saved, nor to duplicate the node from the window's header.
 *
 * So these few are read off the page the package draws, and asked with its own buttons. Every selector is here,
 * and nowhere else; `workflow-editor.test.tsx` draws the real package, and fails on the version that moves one.
 * Without an answer the page still edits and saves: it only stops saying so in its bar. */

/** What the package says is worth a look: a node by its number and its name, and what is wrong with it. */
export interface Point {
  name: string
  problem: string
}

export interface Drawn {
  /** Empty while nothing is drawn yet. */
  mode: "graph" | "steps" | ""
  unsaved: boolean
  points: Point[]
  /** The nodes in the order of the steps. */
  order: string[]
}

export const NOTHING: Drawn = { mode: "", unsaved: false, points: [], order: [] }

const root = (frame: Element | null) => frame?.querySelector<HTMLElement>('[role="group"][tabindex="-1"]')

const modes = (frame: Element | null) =>
  [...(root(frame)?.querySelectorAll<HTMLButtonElement>(':scope > div > div > [role="group"] > button[aria-pressed]') ?? [])].slice(0, 2)

const pointButtons = (frame: Element | null) => [
  ...(root(frame)?.querySelectorAll<HTMLButtonElement>(":scope > details li > button") ?? []),
]

export function readDrawn(frame: Element | null): Drawn {
  const [graph, steps] = modes(frame)
  if (!graph || !steps) return NOTHING
  const mode = steps.getAttribute("aria-pressed") === "true" ? "steps" : "graph"
  return {
    mode,
    unsaved: Boolean(root(frame)?.querySelector(':scope > div > div > span[role="status"]')?.textContent),
    // « name — problem », each a text of its own.
    points: pointButtons(frame).map((button) => ({
      name: button.firstChild?.textContent ?? "",
      problem: button.lastChild?.textContent ?? "",
    })),
    order: [...(root(frame)?.querySelectorAll<HTMLElement>("[data-node-id], [data-step]") ?? [])].map(
      ({ dataset }) => dataset.nodeId ?? dataset.step ?? ""
    ),
  }
}

/** Told whenever what is drawn changes. A node dragged, or a view moved, only changes a style: not heard. */
export function hearDrawn(frame: Element, listener: () => void): () => void {
  const observer = new MutationObserver(listener)
  observer.observe(frame, { childList: true, subtree: true, characterData: true })
  return () => observer.disconnect()
}

/**
 * Has the graph fill the screen under `bar` again. It measures what stands above it once, as it is drawn, and
 * hears the window's `resize` after that: the bar is drawn later, and takes a line more when it has more to say.
 */
export function measureUnder(bar: Element): () => void {
  const observer = new ResizeObserver(() => window.dispatchEvent(new Event("resize")))
  observer.observe(bar)
  return () => observer.disconnect()
}

/** What a click opens the node with: its card in the graph, its line among the steps. */
export function nodeButton(frame: Element | null, id: string): HTMLElement | null {
  const [card, step] = [`[data-node-id="${CSS.escape(id)}"] [data-node-card]`, `[data-step="${CSS.escape(id)}"] button[aria-expanded]`]
  return root(frame)?.querySelector<HTMLElement>(`${card}, ${step}`) ?? null
}

/** Goes to the node a point is about, as the package's own list does. */
export const openPoint = (frame: Element | null, index: number) => pointButtons(frame)[index]?.click()

/** Shows the graph, or the list of its steps. */
export function showAs(frame: Element | null, mode: "graph" | "steps") {
  const [graph, steps] = modes(frame)
  ;(mode === "graph" ? graph : steps)?.click()
}

/**
 * The package's own « Duplicate » and « Delete », at the foot of the fields the window holds. By the block the
 * two are alone in: a node may wear either drawing as its icon, on a button of ours above them.
 */
export const ACTIONS = { duplicate: "lucide-copy-plus", remove: "lucide-trash-2" } as const
const PAIR = Object.values(ACTIONS)
  .map((drawing) => `:has(> button > .${drawing})`)
  .join("")
export const pressIn = (fields: Element | null, action: keyof typeof ACTIONS) =>
  fields?.querySelector<HTMLButtonElement>(`div${PAIR} > button:has(> .${ACTIONS[action]})`)?.click()
