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

/**
 * What the package draws of the node under way, corrected by what holds it: it knows « running » and nothing else,
 * which is a blue node, a halo that beats, a spinner and a blue link to it. By its own classes, on an element
 * around the graph; `workflow-run.test.tsx` fails on the version that has others. Whole classes, for Tailwind to
 * read them.
 */
export const UNDER_WAY = {
  working: "",
  // Still, and in the colour of what waits for you: nothing beats but what works.
  person:
    "[&_.border-info]:border-warning [&_.text-info]:text-warning [&_.animate-pulse]:animate-none [&_.animate-pulse]:border-warning/70 [&_[data-status=running]]:hidden",
  queued:
    "[&_.border-info]:border-muted-foreground/60 [&_.text-info]:text-muted-foreground [&_.animate-pulse]:hidden [&_[data-status=running]]:hidden",
  stopped: "[&_.border-info]:border-foreground/60 [&_.text-info]:text-success [&_.animate-pulse]:hidden [&_[data-status=running]]:hidden",
} as const

/** « Graph » and « Steps », which the package puts on a line above the graph: over its corner, from a tablet up. */
export const OVER_CORNER = [
  "relative sm:[&>[role=group]]:gap-0",
  "sm:[&>[role=group]>div:has(>div>[role=group])]:absolute sm:[&>[role=group]>div:has(>div>[role=group])]:z-10",
  "sm:[&>[role=group]>div:has(>div>[role=group])]:top-2 sm:[&>[role=group]>div:has(>div>[role=group])]:right-2",
  "sm:[&>[role=group]>div:has(>div>[role=group])]:bg-popover sm:[&>[role=group]>div:has(>div>[role=group])]:rounded-lg sm:[&>[role=group]>div:has(>div>[role=group])]:border sm:[&>[role=group]>div:has(>div>[role=group])]:p-1",
]

/** The step opened in the list without the package's own fields, but for ours: they say what the workflow asks. */
export const STEP_ALONE = "[&_[data-step]>.p-3>*>:not([data-step-body])]:hidden"
