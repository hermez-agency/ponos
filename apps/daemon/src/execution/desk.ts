/** What running a ticket asks of a run, over what preparing and delivering one do — `execution.py`. */

import type { Http } from "@ponos/core/agent"
import type { Library, Memories, Notes, Skills, Vault } from "@ponos/db"

import type { Ran } from "../command.ts"
import type { DeliveryDesk } from "../delivery/desk.ts"
import type { CiPlan } from "../local-ci.ts"
import type { PreparationDesk, PreparedJob } from "../preparation/desk.ts"
import type { ReviewDesk } from "../review.ts"
import type { Handle } from "../session/handle.ts"
import type { Job } from "../session/outcome.ts"
import type { Paying } from "../session/paid.ts"

export interface ExecutionDesk extends DeliveryDesk, PreparationDesk, ReviewDesk {
  readonly board: DeliveryDesk["board"]
  readonly config: DeliveryDesk["config"]
  readonly settings: DeliveryDesk["settings"]
  readonly voice: DeliveryDesk["voice"]
  readonly agentLabel: string
  takeProfiles: DeliveryDesk["takeProfiles"]
  /** Which secrets a session was given, and the addresses that go with them. */
  readonly vault: Pick<Vault, "addresses" | "entries" | "used">
  readonly skills: Skills
  readonly notes: Pick<Notes, "read" | "propose">
  readonly memories: Pick<Memories, "forPrompt" | "propose">
  readonly library: Pick<Library, "forPrompt">
  /** What Ponos is told of its workspace, for every session. */
  standing: () => string
  isPaused: () => boolean
  /** The browser of a ticket that has one: what its session is told of it, and started with. */
  browsing: (job: RunningJob, log: string) => Browsing
  /** What the console is asked through, before a session is given a key to it. */
  readonly http: Http
  /** Whether the network answers. */
  reachable: () => Promise<boolean>
}

export interface Browsing extends Pick<Paying, "chrome" | "mcpConfig"> {
  told: string
}

/** The local CI of a job, as far as it got; `ran` belongs to the commit `head`. */
export interface CiState {
  plan: CiPlan | null
  why: string
  ran?: Ran
  head?: string
}

/** A job whose session runs: what `execution/` learns on the way is kept on it. */
export interface RunningJob extends PreparedJob {
  /** Its run in the journal: the one a restart goes on writing. */
  run: number | null
  /** The session of a runner before this one, to follow rather than to start. */
  adopted: Handle | null
  /** Whether a restart may carry it on: the ticket's own work, and no errand around it. */
  adoptable: boolean
  /** Its branch was there already: the push that follows is no fast-forward. */
  reused: boolean
  /** Where an interrupted worktree was saved. */
  backup: string
  /** What prepared its worktree, as its session is told. */
  prepared: string
  addresses: readonly string[]
  ci: CiState | null
}

const FRESH = {
  kind: "",
  subtype: "",
  reference: null,
  goal: { name: "", brief: "", criterion: "", due: "" },
  resume: false,
  fork: null,
  planning: "",
  plan: "",
  answer: "",
  chosen: false,
  escalated: false,
  run: null,
  adopted: null,
  adoptable: false,
  reused: false,
  backup: "",
  prepared: "",
  addresses: [],
  ci: null,
} satisfies Omit<RunningJob, keyof Job>

/** The same job, and not a copy: whoever handed it reads on it where its session was filed. */
export function runningJob(job: Job): RunningJob {
  return Object.assign(job, { ...FRESH, ...job })
}
