import type { WorkflowStep } from "./types"

/* What the page of an execution makes of its steps, apart from how it draws them: whether the one under way is at
 * work or waits for somebody, how far it has come, and what taking it up again would do. */

/** What holds a step under way: the work itself, somebody, its turn — or the end of its execution. */
export type Stands = "working" | "person" | "queued" | "stopped"

type Step = Pick<WorkflowStep, "node" | "status" | "waits" | "kind" | "type" | "replays">

/** Only of a step under way, or that was when its execution was stopped. */
export function standsOf({ status, waits }: Pick<Step, "status" | "waits">): Stands | "" {
  if (status === "stopped") return "stopped"
  if (status !== "running") return ""
  return waits === "" ? "working" : waits === "turn" ? "queued" : "person"
}

/** The step under way: there is one at most, since a node goes out by a single output. */
export const underWay = <S extends Pick<Step, "status">>(steps: readonly S[]): S | undefined =>
  steps.find(({ status }) => status === "running" || status === "stopped")

/** How many steps are done, of those that are not on a branch left aside. */
export function progressOf(steps: readonly Pick<Step, "status">[]): { done: number; count: number } {
  const ours = steps.filter(({ status }) => status !== "skipped")
  return { done: ours.filter(({ status }) => status === "done").length, count: ours.length }
}

/** Where the execution came to a halt, and where taking it up again is offered first. */
export const haltOf = <S extends Pick<Step, "replays">>(steps: readonly S[]): S | undefined => steps.findLast(({ replays }) => replays)

export interface Replay<S> {
  /** Those that ran already, and will again. */
  again: S[]
  /** Those that may follow, for the first time. */
  next: S[]
  /** Those of `again` whose ticket acts outside: a message sent, a publication. */
  outside: S[]
}

/** What taking the execution up again at a step does with it and the ones after. */
export function replayOf<S extends Step>(steps: readonly S[], { replays = [] }: Pick<Step, "replays">): Replay<S> {
  const rewound = steps.filter(({ node }) => replays.includes(node))
  const hasRun = ({ status }: S) => status === "done" || status === "failed" || status === "stopped"
  const again = rewound.filter(hasRun)
  return {
    again,
    next: rewound.filter((step) => !hasRun(step)),
    outside: again.filter(({ kind }) => kind === "external" || kind === "publication"),
  }
}
