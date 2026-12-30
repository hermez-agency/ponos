import * as React from "react"
import { Link } from "@tanstack/react-router"
import {
  CircleCheck,
  CircleX,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  GitMerge,
  KeyRound,
  type LucideIcon,
  MessageCircleQuestion,
  MoreHorizontal,
  ServerCrash,
  SquareTerminal,
} from "lucide-react"

import { ProjectThumb } from "@/components/console/project-picture"
import { projectHref } from "@/resources/projects"
import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { TicketId } from "@/components/console/ticket-id"
import { DecideButton } from "@/components/console/ticket-decision"
import { RunNow } from "@/components/console/ticket-launch"
import { TicketEstimate } from "@/components/console/ticket-estimate"
import { CardTime } from "@/components/console/ticket-time"
import { moveWithToast as move } from "@/hooks/use-console"
import { currentBoard, titleOf, useBoardWith } from "@/lib/board-store"
import { conflictOf } from "@/lib/conflicts"
import { currentLanguage, t, useT } from "@/lib/i18n"
import { money } from "@/lib/numbers"
import { DEFAULT_SCORE } from "@/lib/priority"
import type { Block, Board, BlockFamily, Ci, CiState, Earlier, Subtype, Ticket } from "@/lib/types"
import { cn } from "@/lib/utils"
import { canAct, isAdmin } from "@/lib/role"

/* What a ticket wears wherever it is drawn — on its card, at the top of its
 * page: the column it is in, the tags, the links out, and the gestures it
 * offers where it stands. */

/* What a column is called where the board has not named it itself. English
 * here, and translated where it is drawn: the board's own words are repeated
 * as they are. */
export const LABEL: Record<string, string> = {
  draft: "Draft",
  waiting: "Waiting",
  ready: "Ready",
  running: "In progress",
  blocked: "Blocked",
  paused: "Paused",
  review: "In review",
  validated: "Validated",
  done: "Done",
  cancelled: "Cancelled",
}

/** A column's name as the board heads it: the board's word, with a capital — the board's may have none. */
export const capital = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

/* The heading over a column: the console's word for it, in its language,
 * wherever the runner has one — which is every column it acts on.
 *
 * It was the board's own word, repeated as it is: but that word is a status
 * option, and an option is spelt for the board's sake — "progress", "review",
 * "Ready" — so a French console headed its columns in English beside its
 * "Brouillon", while the ticket's page said "En revue" for the same column.
 * The board's word is kept for a column the runner has no word for. And what
 * is handed over as a key may be that word: the journal of a move keeps the
 * status as it was written, and said "Passé de Prêt à Progress". */
export function columnTitle(key: string, name?: string): string {
  const ours = LABEL[key] ?? LABEL[currentBoard()?.columns.find((column) => column.name === key)?.key ?? ""]
  if (ours) return t(ours)
  return name || key
}

/** A status, as the column it is drawn in is headed — an empty one is a draft's. */
export function statusWord(status: string): string {
  const spelt = status.toLowerCase()
  const column = status
    ? currentBoard()?.columns.find((column) => column.name.toLowerCase() === spelt)
    : { key: "draft", name: "" }
  return capital(column ? columnTitle(column.key, column.name) : status)
}

/** Why a card in conflict was not moved, in the console's words — the server's
 * sentence as it came when it is not one `conflicts.ts` knows. */
export function conflictSaid(ticket: Pick<Ticket, "sync_error" | "sync_status">): string {
  const conflict = conflictOf(ticket)
  if (!conflict) return ticket.sync_error ?? ""
  return t(conflict.key, { wanted: statusWord(conflict.wanted), found: statusWord(conflict.found) })
}

/* The words a ticket's type is written in on the board: the runner's own
 * ("Rédaction", "Publication"), which it acts on and which stay its values — but
 * said, wherever the console draws them, in its language: through the English
 * word, which the dictionary says in French again. A word the dictionary does
 * not know (a type a board added) is drawn as it is. */
const BOARD_WORDS: Record<string, string> = { Rédaction: "Writing", "Action externe": "External action" }
export const choiceWord = (value: string): string => (value ? t(BOARD_WORDS[value] ?? value) : value)

/** The colour of a column, as text. */
export const TONE: Record<string, string> = {
  waiting: "text-success",
  ready: "text-success",
  running: "text-primary",
  blocked: "text-warning",
  review: "text-glory",
  validated: "text-info",
  cancelled: "text-muted-foreground line-through",
}

/** The same colour again, as a dot — over a column, beside a status. Done
 * has none, and is the plain grey dot; cancelled is that grey hollowed out,
 * the one end apart from the other. Waiting is ready's green hollowed out:
 * the same ticket, its moment not come yet. */
export const SEED: Record<string, string> = {
  waiting: "ring-success bg-transparent ring-[1.5px] ring-inset",
  ready: "bg-success",
  running: "bg-primary",
  blocked: "bg-warning",
  review: "bg-glory",
  validated: "bg-info",
  cancelled: "ring-muted-foreground bg-transparent ring-[1.5px] ring-inset",
}

/* How long ago, in the two words a card has room for. Cards are read in a
 * glance and a glance does not parse a timestamp: "12 min ago" says the one
 * thing you wanted from it, and the exact instant is on the ticket's page. */
export function ago(at: string): string {
  const then = new Date(at).getTime()
  if (Number.isNaN(then)) return ""
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000))
  if (seconds < 90) return t("just now")
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return t("{{count}} min ago", { count: String(minutes) })
  const hours = Math.round(minutes / 60)
  if (hours < 24) return t("{{count}}h ago", { count: String(hours) })
  const days = Math.round(hours / 24)
  return days < 30
    ? t("{{count}}d ago", { count: String(days) })
    : t("{{count}}mo ago", { count: String(Math.round(days / 30)) })
}

/* The moment a ticket is due, in the words the console is set to.
 *
 * `/api/board` writes it as the board holds it — `2026-09-19T00:00+02:00` — and
 * an ISO string beside "il y a 7 h" reads like something leaked out of a
 * database. A start gate written as a day is a day: a date column has no
 * time in it, and the midnight added to it is not something anybody chose. */
const days = new Map<string, Intl.DateTimeFormat>()

export function when(at: string): string {
  if (!at) return ""
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return at
  const midnight = date.getHours() === 0 && date.getMinutes() === 0
  // One formatter per language and per shape, as `stamp` below: `toLocaleString`
  // makes a new one at every call, and every row of the board asks.
  const key = `${currentLanguage()}|${midnight}`
  let format = days.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(currentLanguage(), {
      dateStyle: "medium",
      ...(midnight ? {} : { timeStyle: "short" }),
    })
    days.set(key, format)
  }
  return format.format(date)
}

/** How long a run took, from the minutes the board counts them in. */
export function lasted(minutes: number): string {
  if (minutes < 60) return t("{{count}} min", { count: String(Math.round(minutes)) })
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes - hours * 60)
  const said = t("{{count}} h", { count: String(hours) })
  return rest ? `${said} ${String(rest).padStart(2, "0")}` : said
}

/* Whether a page's address is one a browser may be sent to.
 *
 * A `file://` link offered by a page served over HTTP is one Chrome declines
 * to follow without saying anything — a link that does nothing reads as a
 * broken console. */
export const reachable = (address: string): boolean => /^https?:\/\//.test(address)

/* The waits a ready card keeps to itself: the column's ordinary state — the
 * daemon's next look at the board, every place taken, a project that holds its
 * own. Said on every card, the same line runs down the
 * whole column; « In progress N/max » says it once. The runner still writes
 * them in its own journal (see `board.py`). */
const ORDINARY = ["next", "places", "project"]

/* The waits that are the machine's rather than the ticket's: no daemon running.
 * On the board, every ready card said it, six times over six cards; one band
 * over the columns says it once (`daemon-band.tsx`). A
 * ticket's own page still says it: there it is said once. */
const MACHINE = ["daemon"]

/* Why a ready card is still in its column, in the server's words (`held` in
 * `web/board.py`) — only when the wait is out of the ordinary or something
 * can be done about it: credit, the day's limit, no daemon running, a date,
 * the tickets it comes after (« Après », see `dependencies.py`). `card`: drawn
 * on a card of the board, where the machine's state is the band's to say. */
export function TicketHeld({ ticket, card = false }: { ticket: Ticket; card?: boolean }) {
  const t = useT()
  const held = ticket.column === "ready" ? ticket.held : undefined
  if (!held || ORDINARY.includes(held.reason)) return null
  if (card && MACHINE.includes(held.reason)) return null
  const said: Record<string, string> = {
    date: t("waiting: scheduled for {{at}}", { at: when(held.detail) }),
    after: t("waiting for: {{tickets}}", { tickets: held.detail }),
    credits: t("waiting: out of credit until {{at}}", { at: held.detail }),
    reserve: t("waiting: credit reserve reached until {{at}}", { at: held.detail }),
    budget: t("waiting: today's spending limit reached until {{at}}", { at: held.detail }),
    running: t("waiting: a session is still on it — run again once it ends"),
    limit: t("waiting: --limit reached for this run"),
    browser: t("waiting: the browser profile {{profile}} is in use", { profile: held.detail }),
    daemon: t("waiting: no daemon is running — nothing takes it"),
    // Not blocked: Ponos was paused on purpose, and the card waits for the resume.
    paused: held.detail
      ? t("waiting: Ponos is paused until {{at}}", { at: when(held.detail) })
      : t("waiting for Ponos to resume"),
  }
  return (
    <div className="flex flex-wrap gap-1.5" data-slot="ticket-held">
      <Chip
        className={cn(
          "whitespace-normal",
          ["daemon", "credits", "budget"].includes(held.reason) && "border-warning text-warning"
        )}
      >
        {said[held.reason] ?? t("waiting")}
      </Chip>
    </div>
  )
}

/* Why a stopped ticket stopped, as `blocks.py` catalogues it: one icon per
 * family, so that a column of blocked cards sorts itself at a glance — the
 * merges, the sessions that came back empty, Ponos's own machinery, the
 * questions, the accesses only you can give. */
export const FAMILY_ICON: Record<BlockFamily, LucideIcon> = {
  merge: GitMerge,
  session: SquareTerminal,
  infrastructure: ServerCrash,
  question: MessageCircleQuestion,
  access: KeyRound,
}

/** The colour of a family — on its icon, never on the words beside it. */
export const familyColor = (family: BlockFamily): string => `var(--family-${family})`

/** A colour, softened — a chart's bars read as one shape sooner than as a wall of ink. */
export const fade = (color: string, opacity = 75): string => `color-mix(in oklab, ${color} ${opacity}%, transparent)`

/** A cause's words in the language the console is read in. Written by the server in both. */
export function blockSaid(words: { en: string; fr: string }): string {
  return (currentLanguage() === "fr" ? words.fr : words.en) || words.en
}

/* The cause on a stopped card: a badge with its label, and the line of help
 * under it. The gesture it proposes is with the others, in `TicketActions`.
 * A blocked card keeps neither: the label and the help move to the tooltip of
 * its Unblock button, whose icon is the cause's — the button says what to do. */
/** The cause of a session that committed nothing — see `blocks.py`: no fault when there was nothing to change. */
export const NO_COMMIT = "session.no-commit"

export function TicketBlock({ block }: { block?: Block | null }) {
  if (!block) return null
  const Icon = FAMILY_ICON[block.family] ?? ServerCrash
  return (
    <div className="flex flex-col gap-1" data-slot="ticket-block" data-code={block.code}>
      <div className="flex flex-wrap gap-1.5">
        <Chip className="text-foreground font-medium">
          <Icon className="size-3" style={{ color: familyColor(block.family) }} />
          <span title={block.code}>{blockSaid(block.label)}</span>
        </Chip>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed break-words">{blockSaid(block.help)}</p>
    </div>
  )
}

/* The cause on a blocked card of the board: its label on one line, the
 * family's icon in front, and its line of help as the tooltip — the gesture
 * that answers it is the card's Unblock button, under it. */
export function CardCause({ block }: { block?: Block | null }) {
  if (!block) return null
  const Icon = FAMILY_ICON[block.family] ?? ServerCrash
  const help = blockSaid(block.help)
  return (
    <p
      className="flex min-w-0 items-center gap-1.5 text-xs font-medium"
      data-slot="card-cause"
      data-code={block.code}
      title={help || undefined}
    >
      <Icon className="size-3.5 shrink-0" style={{ color: familyColor(block.family) }} />
      <span className="min-w-0 truncate">{blockSaid(block.label)}</span>
    </p>
  )
}

/* What the last pass wrote on a ticket that has since been put back in ready:
 * a merge refused, a CI that never started. Not on its card any more — it is
 * not what the ticket is now — but kept on its page, as history, with the day
 * of the pass that said it. */
export function TicketEarlier({ earlier }: { earlier?: Earlier | null }) {
  const t = useT()
  if (!earlier?.said) return null
  return (
    <p className="text-muted-foreground text-xs leading-relaxed break-words" data-slot="ticket-earlier">
      {earlier.at
        ? t("At the last pass, on {{at}}: {{said}}", { at: when(earlier.at), said: earlier.said })
        : t("At the last pass: {{said}}", { said: earlier.said })}
    </p>
  )
}

const CI_STATE: Record<CiState, { icon: LucideIcon; color: string; spin?: boolean }> = {
  pending: { icon: LoaderCircle, color: "text-warning", spin: true },
  passed: { icon: CircleCheck, color: "text-success" },
  failed: { icon: CircleX, color: "text-destructive" },
}

const CI_WORDS = (): Record<CiState, string> => ({
  pending: t("CI running"),
  passed: t("CI passed"),
  failed: t("CI failed"),
})

const BUCKET: Record<string, CiState> = {
  pass: "passed",
  skipping: "passed",
  fail: "failed",
  cancel: "failed",
}

const CI_OPEN_KEY = "ponos-ci-open"

/* Whether the list of checks is unfolded: one choice for every ticket, kept
 * with the browser like the theme. Until it has been made, the list is folded —
 * unless the checks failed, when the list is what you came for. */
function useCiOpen(failed: boolean) {
  const [chosen, setChosen] = React.useState<boolean | null>(() => {
    try {
      const stored = localStorage.getItem(CI_OPEN_KEY)
      return stored === null ? null : stored === "open"
    } catch {
      return null
    }
  })
  const choose = React.useCallback((next: boolean) => {
    setChosen(next)
    try {
      localStorage.setItem(CI_OPEN_KEY, next ? "open" : "folded")
    } catch {
      // Storage off: the choice lasts as long as the tab.
    }
  }, [])
  return [chosen ?? failed, choose] as const
}

/* Where a review's checks stand, as an icon and a colour: on the card it is
 * the whole of it, and the detail adds each check and the link to GitHub's
 * page. Nothing for a pull request without checks — `ci` is null then. */
export function TicketCi({
  ci,
  detailed = false,
  slot = "ticket-ci",
}: {
  ci?: Ci | null
  detailed?: boolean
  /** Its `data-slot`: another one where the same checks are said a second time on a page. */
  slot?: string
}) {
  useT()
  const [open, choose] = useCiOpen(ci?.state === "failed")
  if (!ci) return null
  const { icon: Icon, color, spin } = CI_STATE[ci.state]
  const badge = (
    <Chip className="text-foreground font-medium">
      <Icon className={cn("size-3", color, spin && "animate-spin")} />
      <span>{CI_WORDS()[ci.state]}</span>
    </Chip>
  )
  // How many times Ponos handed the CI back to a session, out of what it may.
  const retried = ci.retries > 0 ? (
    <span className="text-muted-foreground font-mono text-xs tabular-nums" data-slot="ticket-ci-retries">
      {t("CI retry {{n}}/{{limit}}", { n: String(ci.retries), limit: String(ci.limit) })}
    </span>
  ) : null
  if (!detailed) {
    return (
      <div className="flex flex-wrap items-center gap-1.5" data-slot={slot} data-state={ci.state}>
        {badge}
        {retried}
      </div>
    )
  }
  const stateOf = (bucket: string): CiState => BUCKET[bucket] ?? "pending"
  const failing = ci.checks.filter((check) => stateOf(check.bucket) === "failed")
  const passing = ci.checks.filter((check) => stateOf(check.bucket) === "passed").length
  return (
    <Collapsible
      open={open}
      onOpenChange={choose}
      className="flex flex-col gap-1.5"
      data-slot="ticket-ci"
      data-state={ci.state}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CollapsibleTrigger className="focus-visible:ring-ring/50 flex min-w-0 items-center gap-1.5 rounded-md outline-none focus-visible:ring-2">
          <ChevronRight
            className={cn("text-muted-foreground size-3.5 shrink-0 transition-transform", open && "rotate-90")}
            aria-hidden
          />
          {badge}
          {ci.checks.length ? (
            <span className="text-muted-foreground font-mono text-xs tabular-nums">
              {passing}/{ci.checks.length}
            </span>
          ) : null}
          {retried}
          {!open && failing.length ? (
            <span className="text-destructive min-w-0 truncate text-xs" data-slot="ticket-ci-failing">
              {failing.map((check) => check.name).join(", ")}
            </span>
          ) : null}
        </CollapsibleTrigger>
        <a
          href={ci.link}
          target="_blank"
          rel="noreferrer noopener"
          className="text-muted-foreground inline-flex items-center gap-1 text-xs hover:underline"
        >
          {t("Checks on GitHub")}
          <ExternalLink className="size-3" />
        </a>
      </div>
      <CollapsibleContent>
        <ul className="flex flex-col gap-0.5 text-xs">
          {ci.checks.map((check) => {
            const state = stateOf(check.bucket)
            const { icon: CheckIcon, color, spin } = CI_STATE[state]
            const name = <span className="min-w-0 truncate">{check.name}</span>
            return (
              <li key={`${check.name}-${check.link}`} className="flex items-center gap-1.5" data-state={state}>
                <CheckIcon className={cn("size-3 shrink-0", color, spin && "animate-spin")} />
                {check.link ? (
                  <a href={check.link} target="_blank" rel="noreferrer noopener" className="min-w-0 hover:underline">
                    {name}
                  </a>
                ) : (
                  name
                )}
              </li>
            )
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A sub-type as the board sends it, from its key — undefined for none, or one it does not know. */
export function subtypeOf(key?: string): Subtype | undefined {
  return key ? currentBoard()?.subtypes?.find((subtype) => subtype.key === key) : undefined
}

/** The colour of a sub-type — on its dot and in its bars, never on its words. "" is no sub-type at all. */
export const subtypeColor = (key: string): string => `var(--subtype-${key || "none"}, currentColor)`

/** A sub-type's dot: the one mark it is known by, in the legend, the filters and the badge alike. */
export function SubtypeDot({ subtype, className }: { subtype: string; className?: string }) {
  return (
    <span
      aria-hidden
      data-slot="subtype-dot"
      className={cn("inline-block size-2 shrink-0 rounded-full", className)}
      style={{ background: subtypeColor(subtype) }}
    />
  )
}

/* What kind of change a code ticket is, as a small badge: a dot and its name,
 * the border in its colour. Discreet on purpose — it is read after the title,
 * not before it. Nothing for a ticket without one. */
export function TicketSubtype({ subtype }: { subtype?: string }) {
  const known = subtypeOf(subtype)
  if (!known) return null
  return (
    <Chip
      className="text-foreground"
      style={{
        borderColor: `color-mix(in oklab, ${subtypeColor(known.key)} 45%, transparent)`,
        background: `color-mix(in oklab, ${subtypeColor(known.key)} 8%, transparent)`,
      }}
    >
      <span
        data-slot="ticket-subtype"
        data-subtype={known.key}
        className="inline-flex items-center gap-1.5"
        title={`${known.commit}:${known.changelog ? ` · CHANGELOG ${known.changelog}` : ""}`}
      >
        <SubtypeDot subtype={known.key} />
        {known.label}
      </span>
    </Chip>
  )
}

/** A tag: one word about a ticket, drawn small enough that five of them still read as one row. */
export function Chip({
  children,
  className,
  style,
}: {
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <span
      style={style}
      className={cn(
        "text-muted-foreground inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] whitespace-nowrap",
        className
      )}
    >
      {children}
    </span>
  )
}

/* A move made from the console that is not on the board yet — or will not be,
 * and why. On the card itself, because that is where the column it claims to be
 * in is drawn: a card standing in Review that the board has in Done has to say
 * so right there. */
export function TicketSync({ ticket }: { ticket: Ticket }) {
  const t = useT()
  if (!ticket.sync) return null
  const said =
    ticket.sync === "pending"
      ? t("waiting to be written to the board")
      : ticket.sync === "failed"
        ? t("not written to the board")
        : t("changed on the board meanwhile — not overwritten")
  return (
    <div className="flex flex-wrap gap-1.5">
      <Chip
        className={cn(
          ticket.sync === "pending" && "animate-pulse",
          ticket.sync === "failed" && "border-destructive text-destructive",
          ticket.sync === "conflict" && "border-warning text-warning"
        )}
      >
        <span title={(ticket.sync === "conflict" ? conflictSaid(ticket) : ticket.sync_error) || undefined}>{said}</span>
      </Chip>
    </div>
  )
}

/* A review's checks, said in the line along the bottom of its card rather than
 * as a badge over its buttons: a fact like its age and its cost, read in the
 * same row. A red one keeps its colour on the words too — it is the one that
 * asks to be seen. */
function FootCi({ ci }: { ci?: Ci | null }) {
  if (!ci) return null
  const { icon: Icon, color, spin } = CI_STATE[ci.state]
  return (
    <span
      data-slot="ticket-ci"
      data-state={ci.state}
      className={cn(
        "flex shrink-0 items-center gap-1 whitespace-nowrap",
        ci.state === "failed" && "text-destructive font-semibold"
      )}
    >
      <Icon className={cn("size-3", color, spin && "animate-spin")} />
      {CI_WORDS()[ci.state]}
    </span>
  )
}

/* The moment under a card's age, as its tooltip says it. One formatter per
 * language: `toLocaleString` makes a new one at every call, and on a board of
 * 1 800 cards that was 200 ms of every time the board was drawn. */
const stamps = new Map<string, Intl.DateTimeFormat>()

function stamp(at: string): string {
  const language = currentLanguage()
  let format = stamps.get(language)
  if (!format) {
    format = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" })
    stamps.set(language, format)
  }
  return format.format(new Date(at))
}

/* The line above a card's title: the project — its picture and its name, a link
 * to its page — then the kind of change, a dot and its name without the border a
 * badge would give it — and, at the right edge, the ticket's id, on every card:
 * after the title it was cut with it as soon as the title filled its two lines.
 * One line, always: a long project name truncates, so that the sub-type and the
 * id stay whole. `box` is what picks the card, drawn just before the id. */
export function CardHead({ ticket, box, className }: { ticket: Ticket; box?: React.ReactNode; className?: string }) {
  const t = useT()
  const subtype = subtypeOf(ticket.subtype)
  return (
    <div
      data-slot="card-head"
      className={cn("text-muted-foreground flex min-w-0 items-center gap-2 text-xs", className)}
    >
      {ticket.project && ticket.project_id ? (
        <Link
          to={projectHref(ticket.project_id)}
          data-slot="ticket-project"
          title={ticket.project}
          aria-label={t("Open the project {{name}}", { name: ticket.project })}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex max-w-full min-w-0 items-center gap-1 rounded-sm outline-none hover:underline focus-visible:ring-2"
          onClick={(event) => event.stopPropagation()}
        >
          <ProjectThumb
            project={{ name: ticket.project, icon: ticket.project_icon }}
            className="size-4 rounded-full border-0"
          />
          <span className="min-w-0 truncate">{ticket.project}</span>
        </Link>
      ) : (
        <span className="text-muted-foreground max-w-full min-w-0 truncate">{ticket.project || t("no project")}</span>
      )}
      {subtype ? (
        <span
          data-slot="ticket-subtype"
          data-subtype={subtype.key}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap"
          title={`${subtype.commit}:${subtype.changelog ? ` · CHANGELOG ${subtype.changelog}` : ""}`}
        >
          <SubtypeDot subtype={subtype.key} />
          {subtype.label}
        </span>
      ) : null}
      <span className="ms-auto flex shrink-0 items-center gap-2">
        {box}
        <TicketId id={ticket.public_id} />
      </span>
    </div>
  )
}

/* The line along the bottom of a card: its priority, its checks, how long ago
 * the ticket was made, what it has cost. Said quietly — secondary text in the
 * console's own face, no rule over it — since it is what a card is read for
 * last. */
export function TicketFoot({ ticket, className }: { ticket: Ticket; className?: string }) {
  const t = useT()
  const hasCost = typeof ticket.cost === "number" && ticket.cost
  return (
    <div
      data-slot="card-foot"
      className={cn("text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs", className)}
    >
      {/* Only a priority away from the middle is said: the cards that all say 50 say nothing. */}
      {typeof ticket.priority === "number" && ticket.priority !== DEFAULT_SCORE ? (
        <span data-slot="ticket-priority" className="whitespace-nowrap tabular-nums">
          {t("Priority {{score}}", { score: String(ticket.priority) })}
        </span>
      ) : null}
      <FootCi ci={ticket.column === "review" ? ticket.ci : null} />
      {ago(ticket.created) ? (
        <span
          className="text-muted-foreground whitespace-nowrap"
          title={stamp(ticket.created)}
        >
          {ago(ticket.created)}
        </span>
      ) : null}
      {/* 12 min · $0.64: the work beside what it cost, the quieter of the two. */}
      <CardTime time={ticket.worktime} />
      {/* On a ready card: what it is likely to cost before it starts. */}
      <TicketEstimate estimate={ticket.estimate} />
      {hasCost ? <span className="whitespace-nowrap tabular-nums">{money(ticket.cost as number)}</span> : null}
    </div>
  )
}

/* The gestures of a ticket in progress and of one put aside — pause, abandon,
 * resume — are kept out of the first load, which has a budget (see
 * `new-ticket-lazy.tsx`). */
const StopGestures = React.lazy(() => import("@/components/console/ticket-stop"))
// « Rebase, resolve and fix » and its dialog, on a card stopped short of its merge: see `ticket-fix.tsx`.
const FixButton = React.lazy(() => import("@/components/console/ticket-fix"))
const UnblockOnMachine = React.lazy(() => import("@/components/console/machine-unblock"))

/** Whether a blocked ticket offers « Unblock on the machine »: a page stopped it in a browser
 * profile, and the machine is an admin's to open — see `machine-unblock.tsx`. */
export const unblocksOnMachine = (ticket: Ticket): boolean =>
  ticket.column === "blocked" && ticket.block?.code === "access.browser" && isAdmin()

/* A gesture that costs something once it is made — a pull request merged, a
 * paid session started — asked for twice: once on the card, once in a dialog
 * that says what is about to happen. The others are one click, because moving
 * a card back is one click too. Without a label, it draws no button of its
 * own: something else — an entry in a menu — opens it. */
function Confirmed({
  label,
  title,
  body,
  confirm,
  onConfirm,
  className,
  open,
  onOpenChange,
  filled = false,
}: {
  label?: string
  title: string
  body: string
  confirm: string
  onConfirm: () => void
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** The one filled button of a card: what it waits for. */
  filled?: boolean
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={body}
      confirm={confirm}
      onConfirm={onConfirm}
      trigger={
        label ? (
          <Button variant={filled ? "default" : "outline"} size="sm" className={className}>
            {label}
          </Button>
        ) : undefined
      }
    />
  )
}

// The stops a merge comes back from without any work: GitHub said no — a job
// red when it was validated, a rule of the branch — and asking again once that
// has changed is the whole remedy. Any other stop is answered in its discussion.
const MERGE_REFUSED = new Set(["merge.checks-failed", "merge.refused"])

/* « Rebase, resolve and fix », on a card stopped short of its merge — see
 * `blocks.FIXABLE`, which the card's cause carries as `fix`. A click and a
 * confirmation, since it starts a session that is paid for. Not for a conflict
 * to decide: what to keep is asked first, in the discussion or the series,
 * which Unblock opens. Tried twice already, the server refuses it, and the
 * toast says so. */
const FIX_ASKED = "merge.conflict-decision"

/** Whether a card offers « Rebase, resolve and fix » as a click. */
export const fixOnCard = (ticket: Ticket): boolean =>
  ticket.column === "blocked" && Boolean(ticket.block?.fix) && ticket.block?.code !== FIX_ASKED

/** What a pull request whose merge did not happen offers, besides running it again.
 *
 * Neither starts a session. Retrying puts the ticket back in validated, where
 * the runner asks GitHub for the merge at once and merges once the
 * checks are green — confirmed, since a merge is not taken back. Sending it back
 * to review withdraws the validation, for the pull request to be decided on
 * again. "Make ready", the only gesture these cards used to show, starts a new
 * session and pays for it: never what a red CI or a refused merge asked for.
 */
/* What the gestures of a card read of the board: its columns, and whether it
 * validates and cancels. Each its own subscription, which the moves of the
 * board leave as they were: the gestures of every card drawn again at each of
 * them were most of what a move cost the dashboard. */
const columnsOf = (board: Board) => board.columns
const validates = (board: Board) => board.validate
const cancels = (board: Board) => board.cancel

function useBoardRules(): Pick<Board, "columns" | "validate" | "cancel"> {
  const columns = useBoardWith(columnsOf)
  const validate = useBoardWith(validates)
  const cancel = useBoardWith(cancels)
  return { columns, validate, cancel }
}

/** What retrying a refused merge asks first: no session, only the merge asked for again. */
function retry(ticket: Ticket, columns: Board["columns"]) {
  const column = columnTitle("validated", columns.find((one) => one.key === "validated")?.name)
  return {
    title: t("Retry the merge of “{{title}}”?", { title: titleOf(ticket) }),
    body: t(
      "No session is started: the ticket goes back to {{column}}, and the runner merges its pull request as soon as its checks are green. A merge is not taken back from here.",
      { column }
    ),
    confirm: t("Retry the merge"),
    onConfirm: () => void move(ticket, "validated"),
  }
}

function MergeGestures({ ticket, retry: retries }: { ticket: Ticket; retry: boolean }) {
  const board = useBoardRules()
  const t = useT()
  const named = (key: string) =>
    columnTitle(key, board.columns.find((column) => column.key === key)?.name)
  return (
    <>
      {retries ? <Confirmed label={t("Retry the merge")} {...retry(ticket, board.columns)} /> : null}
      <Button
        variant="outline"
        size="sm"
        title={t("Back to {{column}}, to be decided on again: nothing is merged, and no session is started.", {
          column: named("review"),
        })}
        onClick={() => void move(ticket, "review")}
      >
        {t("Back to review")}
      </Button>
    </>
  )
}

/** A dialog a gesture opens before it moves the ticket. */
type Asking = { title: string; body: string; confirm: string; onConfirm: () => void }

/** The "…" of a card: the gestures it is less often for. */
function cardMenu(items: React.ReactNode) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"
            className="shrink-0"
            aria-label={t("More actions")}
            title={t("More actions")}
          >
            <MoreHorizontal />
          </Button>
        }
      />
      <DropdownMenuContent align="end">{items}</DropdownMenuContent>
    </DropdownMenu>
  )
}

/* The gestures on a card of the board, where a column of them is read at a
 * glance: one filled button, for what the ticket waits for — Make ready on a
 * draft, Unblock, Decide, Pause — and every other gesture behind "…". Four
 * outlined buttons in a row said nothing of which one was yours, and went to
 * two lines on a narrow column. A ready card keeps Run now in an outline: it
 * starts on its own at the next free place. A card waiting on nobody —
 * validated, done, given up — has "…" alone. Each entry opens the
 * dialog its button opens on the ticket's page, and moves it to the same column. */
function CardGestures({
  ticket,
  className,
  ready,
  validate,
  cancels,
  filled = true,
}: {
  ticket: Ticket
  className?: string
  ready: Asking
  validate: Asking | null
  cancels: boolean
  /** On a card, the one button is filled; on the ticket itself, Decide is, beside its status. */
  filled?: boolean
}) {
  const t = useT()
  const [asked, setAsked] = React.useState(false)
  const [validating, setValidating] = React.useState(false)
  const column = ticket.column
  const giveUp =
    cancels && column !== "cancelled" ? (
      <DropdownMenuItem key="cancel" variant="destructive" onClick={() => void move(ticket, "cancelled")}>
        {t("Cancel the ticket")}
      </DropdownMenuItem>
    ) : null
  let primary: React.ReactNode = null
  let items: React.ReactNode[] = []
  if (column === "draft") primary = <Confirmed label={t("Make ready")} filled={filled} {...ready} />
  else if (column === "ready") {
    primary = <RunNow ticket={ticket} labelled />
    items = [
      <DropdownMenuItem
        key="aside"
        title={t("The runner no longer touches it, until it is made ready again.")}
        onClick={() => void move(ticket, "blocked")}
      >
        {t("Set aside")}
      </DropdownMenuItem>,
    ]
  } else if (column === "review") {
    primary = <DecideButton ticket={ticket} filled={filled} />
    items = [
      validate ? (
        <DropdownMenuItem key="validate" onClick={() => setValidating(true)}>
          {t("Validate and publish")}
        </DropdownMenuItem>
      ) : null,
      <DropdownMenuItem key="again" onClick={() => setAsked(true)}>
        {t("Run the agent again")}
      </DropdownMenuItem>,
      <DropdownMenuItem key="done" onClick={() => void move(ticket, "done")}>
        {t("Mark done")}
      </DropdownMenuItem>,
    ]
  } else if (column === "cancelled")
    // Reopened as a draft: given up on is not ready, and a ready ticket's session is paid for.
    items = [
      <DropdownMenuItem
        key="reopen"
        title={t("Back to the drafts: the runner does not touch it until it is made ready.")}
        onClick={() => void move(ticket, "draft")}
      >
        {t("Reopen")}
      </DropdownMenuItem>,
    ]
  else
    items = [
      // A validated pull request waits for its merge: taking the validation back costs no session.
      column === "validated" && ticket.pull_request ? (
        <DropdownMenuItem key="back" onClick={() => void move(ticket, "review")}>
          {t("Back to review")}
        </DropdownMenuItem>
      ) : null,
      // A waiting ticket is made ready by itself once its moment comes.
      column === "waiting" ? null : (
        <DropdownMenuItem key="again" onClick={() => setAsked(true)}>
          {column === "done" ? t("Run again") : t("Make ready")}
        </DropdownMenuItem>
      ),
    ]
  items = items.filter(Boolean)
  const menu = [...items, items.length && giveUp ? <DropdownMenuSeparator key="apart" /> : null, giveUp].filter(Boolean)
  if (!primary && !menu.length) return null
  return (
    <div className={cn("flex items-center gap-1.5", className)} data-slot="card-gestures">
      {primary}
      {menu.length ? cardMenu(menu) : null}
      <Confirmed open={asked} onOpenChange={setAsked} {...ready} />
      {validate ? <Confirmed open={validating} onOpenChange={setValidating} {...validate} /> : null}
    </div>
  )
}

/** The gestures a ticket offers where it stands, or nothing at all where it offers none.
 *
 * Drawn as buttons — an outline, 32 pixels high — rather than as grey words:
 * a card's gestures are the one thing on it you act on, and they read as text
 * you could not click. Where a gesture moves the ticket, the toast that
 * follows names the column it lands in, in the board's own word.
 *
 * Every way back to Ready is confirmed, because Ready is where the next free place
 * starts a paid session: "make ready" on a Done card used to be one stray click
 * away from one. On Done — the column that holds almost every card — the
 * gesture is rare, so it waits behind a "…" rather than sitting on each card.
 */
export function TicketActions({
  ticket,
  className,
  card = false,
}: {
  ticket: Ticket
  className?: string
  /** Drawn on a card of the board: one filled button, the rest behind "…" — see `CardGestures`. */
  card?: boolean
}) {
  const board = useBoardRules()
  const t = useT()
  const [retrying, setRetrying] = React.useState(false)
  // A reader is shown where the ticket stands, and offered nothing to change it.
  if (!canAct()) return null
  // A ticket the runner has in hand is not one you move: it is one you stop.
  // Pausing keeps what was done and is one click; abandoning loses it, and asks.
  // Where the board has neither column, nothing is drawn — an empty row would
  // leave a gap on the card where the gestures would have been.
  if (ticket.column === "running" || ticket.column === "paused")
    return (
      <React.Suspense fallback={null}>
        <StopGestures ticket={ticket} className={className} filled={card} />
      </React.Suspense>
    )
  // A blocked card has one gesture, Unblock: it opens the ticket's discussion,
  // where its question is answered — by a quick reply, a sentence, or running
  // it again as it is — see `ticket-talk.tsx`. Three buttons that all put it
  // back to work left you to guess which one was yours.
  // Except a merge GitHub refused: asking it again is the gesture, and it
  // needs neither an answer nor a session — see `MergeGestures`.
  const refused = board.validate && ticket.pull_request && MERGE_REFUSED.has(ticket.block?.code ?? "")
  // On a card, the cause is said above the button too, and a refused merge's
  // gestures wait behind "…" beside it.
  if (ticket.column === "blocked")
    return (
      <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
        {/* Stopped short of its merge: fixing it is the way forward, filled; Unblock beside it. */}
        {fixOnCard(ticket) ? (
          <React.Suspense fallback={null}>
            <FixButton ticket={ticket} filled={card} columns={board.columns} />
          </React.Suspense>
        ) : null}
        <DecideButton
          ticket={ticket}
          filled={card && !fixOnCard(ticket)}
          icon={ticket.block ? FAMILY_ICON[ticket.block.family] : undefined}
          title={
            ticket.block
              ? [blockSaid(ticket.block.label), blockSaid(ticket.block.help)].filter(Boolean).join("\n")
              : undefined
          }
        />
        {unblocksOnMachine(ticket) ? (
          <React.Suspense fallback={null}>
            <UnblockOnMachine ticket={ticket} />
          </React.Suspense>
        ) : null}
        {refused && card ? (
          <>
            {cardMenu(
              <>
                <DropdownMenuItem onClick={() => setRetrying(true)}>{t("Retry the merge")}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void move(ticket, "review")}>{t("Back to review")}</DropdownMenuItem>
              </>
            )}
            <Confirmed open={retrying} onOpenChange={setRetrying} {...retry(ticket, board.columns)} />
          </>
        ) : refused ? (
          <MergeGestures ticket={ticket} retry />
        ) : null}
      </div>
    )
  const named = (key: string) =>
    columnTitle(key, board.columns.find((column) => column.key === key)?.name)
  // A ticket that has run already is run again — « Relancer » — rather than
  // made ready as a draft would be.
  const again = ticket.column === "review" || ticket.column === "done"
  const ready = {
    title: again
      ? t("Run “{{title}}” again?", { title: titleOf(ticket) })
      : t("Make “{{title}}” ready?", { title: titleOf(ticket) }),
    body: [
      ticket.column === "validated"
        ? t("Its validation is withdrawn: the runner will not merge or publish it.")
        : "",
      again
        ? t(
            "The ticket goes back to {{column}} and a new session starts on it as soon as a place is free — a session that is paid for, like the first one.",
            { column: named("ready") }
          )
        : t(
            "The ticket goes to {{column}} and a session starts on it as soon as a place is free — a session that is paid for.",
            { column: named("ready") }
          ),
    ]
      .filter(Boolean)
      .join(" "),
    confirm: again ? t("Run it again") : t("Make it ready"),
    onConfirm: () => void move(ticket, "ready"),
  }
  // Giving a ticket up is offered wherever it stands but in the runner's hands,
  // and only on a board that has a column to give it up in. Behind "…": it is
  // the gesture a card is least often for, and one click from it is enough —
  // the way back is on the cancelled card itself.
  const cancel =
    board.cancel && ticket.column !== "cancelled" ? (
      <DropdownMenuItem onClick={() => void move(ticket, "cancelled")}>{t("Cancel the ticket")}</DropdownMenuItem>
    ) : null
  // Validating is the gesture the runner acts on — it merges the pull request,
  // or publishes what the ticket holds — where "done" only files the ticket
  // away yourself. Offered only on a board that has the column.
  const validate = {
    title: t("Validate “{{title}}”?", { title: titleOf(ticket) }),
    body: ticket.pull_request
      ? t("The runner merges its pull request right away. A merge is not taken back from here.")
      : t("The runner publishes what the ticket holds at the next free place."),
    confirm: t("Validate"),
    onConfirm: () => void move(ticket, "validated"),
  }
  // On a card, and on a ticket in review or done wherever it is drawn: one
  // button for what it waits for — Decide, in review —, the plain gestures
  // behind "…", in the order they are reached for, giving it up last and
  // apart. Five buttons in three styles made Decide and validate fight for the
  // eye. The menu only opens the same dialogs as the buttons it replaces.
  if (card || ticket.column === "review" || ticket.column === "done")
    return (
      <CardGestures
        ticket={ticket}
        className={cn(ticket.column === "review" && !card && "justify-end", className)}
        ready={ready}
        validate={board.validate ? validate : null}
        cancels={Boolean(board.cancel)}
        filled={card}
      />
    )
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {/* What a card waiting on you is for: why it waits, and what to do —
          see `ticket-decision.tsx`. The plain gestures stay beside it. */}
      <DecideButton ticket={ticket} />
      {/* A cancelled ticket is reopened as a draft: given up on is not ready,
          and the session a ready ticket starts is paid for. */}
      {ticket.column === "cancelled" ? (
        <Button
          variant="outline"
          size="sm"
          title={t("Back to the drafts: the runner does not touch it until it is made ready.")}
          onClick={() => void move(ticket, "draft")}
        >
          {t("Reopen")}
        </Button>
      ) : null}
      {ticket.column !== "ready" && ticket.column !== "waiting" ? (
        <>
          {/* A validated pull request waits for its merge, which the runner
              asks for again on each pass: what is left to you is to take the
              validation back, without paying for a session. */}
          {ticket.column === "validated" && ticket.pull_request ? (
            <MergeGestures ticket={ticket} retry={false} />
          ) : null}
          <Confirmed label={again ? t("Run again") : t("Make ready")} {...ready} />
        </>
      ) : null}
      {ticket.column === "ready" ? <RunNow ticket={ticket} /> : null}
      {ticket.column === "ready" ? (
        <Button
          variant="outline"
          size="sm"
          title={t("The runner no longer touches it, until it is made ready again.")}
          onClick={() => void move(ticket, "blocked")}
        >
          {t("Set aside")}
        </Button>
      ) : null}
      {cancel ? cardMenu(cancel) : null}
    </div>
  )
}
