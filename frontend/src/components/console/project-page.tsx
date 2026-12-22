import * as React from "react"
import { useLocation, useRouter } from "@tanstack/react-router"
import { ArrowLeft, ArrowUpRight, Check, ChevronDown } from "lucide-react"
import { ActionList } from "react-data-form"
import { Link, useCurrentViewResourceContext, useNavigate } from "react-resource-view"

import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { remember } from "@/lib/project-start"
import { usePhone } from "@/lib/phone"
import { useRoute } from "@/lib/router"
import { cn } from "@/lib/utils"
import { canAct } from "@/lib/role"
import {
  ArchivedBadge,
  NewTicket,
  Repository,
  TicketTally,
  Where,
  isAPage,
  pick as pickProject,
  projectHref,
  projectsHref,
  useProject,
  type ProjectItem,
} from "@/resources/projects"
import { contextHref } from "@/resources/context"
import { settingsHref } from "@/resources/settings"

import { Fact, Facts } from "./frame"
import { IdeasButton } from "./ideas-deck"
import { ProjectBrief } from "./project-brief"
import { PictureNote, ProjectBanner, ProjectThumb } from "./project-picture"
import { ProjectNotice } from "./project-notice"
import { ProjectProblems } from "./project-problems"
import { ProjectReport } from "./project-report"
import { ProjectTickets } from "./project-tickets"
import { Robot } from "./robot"
import { ScopedIdeas } from "./scoped-ideas"
import { Chip } from "./ticket-bits"

/* A project's own switches, a tab opened now and then: kept out of the first
 * load, which has a budget. */
const ProjectMemory = React.lazy(() =>
  import("./project-memory").then((module) => ({ default: module.ProjectMemory }))
)
const ProjectSettingsTab = React.lazy(() =>
  import("./project-settings").then((module) => ({ default: module.ProjectSettingsTab }))
)

/* Its schedules, a tab opened now and then too. */
const ProjectSchedules = React.lazy(() =>
  import("./project-schedules").then((module) => ({ default: module.ProjectSchedules }))
)

/* Where the page of a project finds its project.
 *
 * On its own address, in the context the package gives the `read` view: the
 * record, or why it could not be read. Beside the list of projects, in the
 * panel — which is the same page, drawn in a column of the list's frame, where
 * the context is the list's: so the panel says it here instead, with the tab
 * it is on, which is kept from one project to the next rather than written in
 * an address that is the list's. */
interface Shown {
  project?: ProjectItem
  error?: boolean
  loadError?: unknown
  /** The tab, and the hand that changes it — beside the list only. */
  panel?: { tab: string; onTab: (tab: string) => void }
}

const ShownProject = React.createContext<Shown | null>(null)

/** The project to draw, and whether it is drawn in the panel.
 *
 * On its own address, as it was last read (`useProject`) rather than as the
 * view read it when it opened: its settings write it, and its header follows. */
function useShown(): Shown {
  const shown = React.useContext(ShownProject)
  const context = useCurrentViewResourceContext()
  const opened = shown ? undefined : (context.data as ProjectItem | undefined)
  const fresh = useProject(opened?.id ?? "")
  if (shown) return shown
  return { project: fresh ?? opened, error: Boolean(context.error), loadError: context.loadError }
}

/** The page of a project, beside the list: its header, then the page itself.
 *
 * On the page, not in a card: what it holds — the tickets, the goals, the
 * statistics — is drawn in cards already, and a card around cards was one
 * grey slab more between the list and what was picked in it. */
export function ProjectInPanel({
  project,
  tab,
  onTab,
}: {
  project?: ProjectItem
  tab: string
  onTab: (tab: string) => void
}) {
  const shown = React.useMemo(() => ({ project, panel: { tab, onTab } }), [project, tab, onTab])
  return (
    <ShownProject.Provider value={shown}>
      <section data-project-panel className="flex min-w-0 flex-col gap-4">
        <ProjectHead />
        <ProjectPage />
      </section>
    </ShownProject.Provider>
  )
}

/* One project, as a page.
 *
 * The `read` view of the projects resource: its tickets first, then the
 * thing a card has no room for — the brief, in the Context tab. Which is
 * what every ticket of that project is told before it is told the ticket.
 *
 * What sits above it — the way back, the mark and the name, "New ticket" and
 * the menu — is the layout's header, written for a project: see `ProjectHead`
 * below.
 */

export function ProjectPage() {
  const context = useShown()
  const project = context.project
  const t = useT()
  const page = project ? isAPage(project.id) : false
  // The page opened is the project looked at last: the list comes back to it.
  const opened = project && page ? project.id : ""
  React.useEffect(() => remember(opened), [opened])

  return (
    <div className="min-w-0">
      {!project ? (
        context.error ? (
          <div className="flex flex-col gap-1.5">
            <Robot state="error" size={56} className="mb-2" />
            <p className="text-destructive text-sm">{t("This project could not be read.")}</p>
            {/* And what the server answered, as it answered it: "no such route"
                and "no project with id …" are two different afternoons, and the
                sentence above alone tells neither. */}
            {context.loadError ? (
              <p className="text-muted-foreground font-mono text-xs">{why(context.loadError)}</p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Robot state="thinking" size={56} className="mb-2" />
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="mt-2 h-20 w-full" />
            <Skeleton className="h-3 w-full" />
          </div>
        )
      ) : (
        <>
          <ProjectNotice name={project.name} />
          <ProjectTabs project={project}>
            {page ? (
              <ProjectBrief project={project} />
            ) : (
              <p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
                {t(
                  "This project is a line in config.toml and has no page: the board has never heard of it, so there is nothing here to write a brief on."
                )}{" "}
                <Link to={settingsHref("projects")} className="underline underline-offset-2">
                  {t("Change its path in the settings.")}
                </Link>
              </p>
            )}
          </ProjectTabs>
        </>
      )}
    </div>
  )
}

/* The tabs of a project: its tickets, its ideas, its schedules, its context (the brief and the memory) and its settings.
 *
 * The tickets come first, because a project is opened more often to see what is
 * being done on it than to reread what every ticket is told — and right under
 * the tabs, one line and their search, then the tickets themselves: on a
 * laptop's screen the first ticket is read without scrolling. The line is the
 * report: the goals the project serves and its statistics, folded into their
 * key figures (`project-report.tsx`). They were drawn whole above the tickets,
 * and arrived after them: the board jumped down when the figures answered.
 * They then had a tab of their own; the line, as tall empty as it is full,
 * keeps them with the work they are about and moves nothing. The ideas next, as
 * what could be done on it — every one of them, thrown away included; then the
 * schedules, what comes back on it by itself. The settings last: what the
 * project is — its name, its repository, its folder —, what it decides for
 * itself against the runner's settings, and what puts it away. A project the
 * configuration alone names has no page for an idea to point at, and no ideas
 * tab; nor a page for a schedule's tickets to be for, and no schedules tab; nor
 * a page for its settings to be kept under, and no settings tab either — so its
 * path is said over its tickets instead. The one picked is written in the
 * address (`&tab=context`), so a reload or a pasted link comes back to it; the
 * tickets are the tab of an address that says nothing, and of one that says
 * something else — `&tab=report`, the address the report had as a tab, is the
 * tickets with it unfolded. Beside the list, the panel holds the tab instead
 * (see `ProjectInPanel`), and a project with no such tab is shown on its
 * tickets without forgetting the one picked.
 */
const TABS = ["tickets", "ideas", "schedules", "context", "settings"] as const
/** The tickets, with the report unfolded: a tab's old name, and still an address. */
const REPORT = "report"
/** The address the context tab had when it was the brief: it still opens it. */
const RENAMED: Record<string, Tab> = { brief: "context" }
/** The tabs only a project with a page has. */
const PAGED: readonly string[] = ["ideas", "schedules", "settings"]
type Tab = (typeof TABS)[number]

function ProjectTabs({ project, children }: { project: ProjectItem; children: React.ReactNode }) {
  const t = useT()
  const { pathname, searchStr } = useLocation()
  const router = useRouter()
  const navigate = useNavigate()
  const { params } = useRoute()
  const { panel } = useShown()
  const mine = params.resourceAction === ActionList.read && String(params.id ?? "") === project.id
  const asked = panel ? panel.tab : mine ? new URLSearchParams(searchStr).get("tab") : null
  const named = (asked && RENAMED[asked]) || asked
  const ideas = isAPage(project.id)
  // Whoever may act: what the project is, a diagnostic and archiving it are theirs too.
  const settings = ideas && canAct()
  const tab: Tab =
    TABS.includes(named as Tab) && (!PAGED.includes(named ?? "") || ideas) && (named !== "settings" || settings)
      ? (named as Tab)
      : "tickets"
  // An old link says `tab=brief`: the address is rewritten to the tab's new name.
  React.useEffect(() => {
    if (panel || !mine || !asked || !RENAMED[asked]) return
    const rest = searchStr
      .replace(/^\?/, "")
      .split("&")
      .filter((part) => part && !part.startsWith("tab="))
    router.history.replace(`${pathname}?${[...rest, `tab=${RENAMED[asked]}`].join("&")}`)
  }, [asked, mine, panel, pathname, router, searchStr])
  // The proposals waiting on this project, counted on the tab.
  const [waiting, setWaiting] = React.useState(0)
  React.useEffect(() => {
    if (!ideas || !canAct()) return
    let live = true
    api
      .memories({ scope: project.id, status: "proposed" })
      .then((answer) => live && setWaiting(answer.memories.length))
      .catch(() => live && setWaiting(0))
    return () => {
      live = false
    }
  }, [ideas, project.id, tab])
  const phone = usePhone()
  // What "More" holds on a phone, in the order of the wide bar.
  const overflow: [Tab, string][] = [
    ...(ideas ? ([["schedules", t("Schedules")]] as [Tab, string][]) : []),
    ["context", t("Context")],
    ...(settings ? ([["settings", t("Settings")]] as [Tab, string][]) : []),
  ]
  const pick = (value: string) => {
    if (panel) return panel.onTab(value)
    if (!mine) return
    const rest = searchStr
      .replace(/^\?/, "")
      .split("&")
      .filter((part) => part && !part.startsWith("tab="))
    router.history.replace(`${pathname}?${[...rest, `tab=${value}`].join("&")}`)
  }
  return (
    <Tabs value={tab} onValueChange={pick} className={cn("gap-4", panel ? "mt-0" : "mt-4")}>
      {phone ? (
        /* Three on a phone: what is read all day, and the rest behind "More" —
           every tab is still there, and still has its address. Their targets are
           44 px high, the size a thumb is sure of. */
        <TabsList className="h-auto w-full p-1 *:h-11" data-slot="project-tabs-phone">
          <TabsTrigger value="tickets" data-slot="project-tickets-tab">
            {t("Tickets")}
          </TabsTrigger>
          {ideas ? (
            <TabsTrigger value="ideas" data-slot="project-ideas-tab">
              {t("Ideas")}
            </TabsTrigger>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              data-slot="project-more-tab"
              data-state={overflow.some(([value]) => value === tab) ? "active" : "inactive"}
              className="text-foreground/60 hover:text-foreground focus-visible:ring-ring/50 data-[state=active]:bg-background data-[state=active]:text-foreground relative inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-4xl px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-[3px]"
            >
              {t("More")}
              <ChevronDown className="size-4" aria-hidden />
              {waiting && !overflow.some(([value]) => value === tab) ? (
                <span className="bg-primary absolute top-2 right-3 size-2 rounded-full" aria-hidden />
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              {overflow.map(([value, label]) => (
                <DropdownMenuItem
                  key={value}
                  data-slot={`project-${value}-tab`}
                  className="min-h-11"
                  onSelect={() => pick(value)}
                >
                  {label}
                  {value === "context" && waiting ? (
                    <Badge variant="secondary" aria-label={t("{{count}} proposal(s) waiting", { count: String(waiting) })}>
                      {waiting}
                    </Badge>
                  ) : null}
                  {value === tab ? <Check className="ms-auto" aria-hidden /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </TabsList>
      ) : (
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger value="tickets" data-slot="project-tickets-tab">
            {t("Tickets")}
          </TabsTrigger>
          {ideas ? (
            <TabsTrigger value="ideas" data-slot="project-ideas-tab">
              {t("Ideas")}
            </TabsTrigger>
          ) : null}
          {ideas ? (
            <TabsTrigger value="schedules" data-slot="project-schedules-tab">
              {t("Schedules")}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="context" data-slot="project-context-tab">
            {t("Context")}
            {waiting ? (
              <Badge variant="secondary" data-slot="project-context-waiting" aria-label={t("{{count}} proposal(s) waiting", { count: String(waiting) })}>
                {waiting}
              </Badge>
            ) : null}
          </TabsTrigger>
          {/* Its cards say what each role may change: see `project-settings.tsx`. */}
          {settings ? (
            <TabsTrigger value="settings" data-slot="project-settings-tab">
              {t("Settings")}
            </TabsTrigger>
          ) : null}
        </TabsList>
      )}
      <TabsContent value="tickets" className="flex flex-col gap-4">
        {/* A line of `config.toml` has no settings tab to say where it is: it is said here. */}
        {ideas ? null : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip>{t("from the configuration")}</Chip>
            </div>
            <Facts>
              <Fact label={t("repository")}>
                <Repository declared={project.repository} />
              </Fact>
              <Fact label={t("on this machine")}>
                <Where path={project.where} kind={project.kind} />
              </Fact>
            </Facts>
          </>
        )}
        <ReportedTickets
          key={project.id}
          project={project}
          open={named === REPORT}
          onOpenChange={(open) => pick(open ? REPORT : "tickets")}
        />
      </TabsContent>
      {ideas ? (
        <TabsContent value="ideas">
          <ScopedIdeas project={project.id.replace(/-/g, "")} name={project.name} find />
        </TabsContent>
      ) : null}
      {ideas ? (
        <TabsContent value="schedules">
          <React.Suspense fallback={null}>
            <ProjectSchedules project={project} />
          </React.Suspense>
        </TabsContent>
      ) : null}
      <TabsContent value="context" className="flex flex-col gap-8">
        {children}
        {ideas ? (
          <section data-slot="project-memory" className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t("Memory")}</h2>
            <React.Suspense fallback={null}>
              <ProjectMemory project={project} />
            </React.Suspense>
          </section>
        ) : null}
      </TabsContent>
      {settings ? (
        <TabsContent value="settings">
          <React.Suspense fallback={null}>
            <ProjectSettingsTab
              key={project.id}
              project={project}
              // Beside the list, the list is already there: the panel empties.
              onDeleted={() => (panel ? pickProject("") : void navigate({ to: projectsHref() }))}
            />
          </React.Suspense>
        </TabsContent>
      ) : null}
    </Tabs>
  )
}

/** The tickets and the line of their report.
 *
 * Over them, but on a phone, where nothing stands between the tabs and the
 * ticket running now: there the line is under the list — unless the address
 * asked for the report, which is then what is read first. Decided as the tab
 * opens, so that unfolding it never moves it. */
function ReportedTickets({
  project,
  open,
  onOpenChange,
}: {
  project: ProjectItem
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const phone = usePhone()
  const [askedFor] = React.useState(open)
  const report = (
    <ProjectReport project={project.name} goals={isAPage(project.id)} open={open} onOpenChange={onOpenChange} />
  )
  const under = phone && !askedFor
  return (
    <>
      {under ? null : report}
      <ProjectTickets project={project} />
      {under ? report : null}
    </>
  )
}

/* The top of the page is the layout's: the way back, the title, the line under
 * it and the actions, in the shapes react-resource-view draws them in on
 * every page of the console. The page drew its own on top of it — two ways
 * back, two titles, two edit buttons — so what only a project has is said in
 * that header instead.
 *
 * And said short, so that the tickets are on the first screen. The project's
 * mark and its name; under the name, where its tickets stand — how many, and
 * how many wait, run and wait for a review — and a quiet link to its
 * repository. On the right, the one filled button of the page, "New ticket",
 * with the project already in the dialog's field, and the ideas beside it. What
 * is done now and then — its name, its image, its repository, a diagnostic,
 * archiving, deleting — had a "…" menu here and is in its settings, with the
 * rest of what the project is. What the health checks already know is wrong
 * with it is said beside the button, with its diagnosis behind it
 * (`ProjectProblems`).
 *
 * The cover a project was given is kept, as a slim band over all this; a
 * project with none has no band, rather than a wash of colour standing in for
 * a picture.
 */
export function ProjectHead() {
  const { project, panel } = useShown()
  const t = useT()
  if (!project)
    return (
      <header data-slot="admin-header" className="w-full">
        <div className={cn("border-border border-b", panel ? "pb-3" : "pb-4")}>
          <h2 className={cn("truncate font-semibold tracking-tight", panel ? "text-xl" : "text-2xl")}>{t("Project")}</h2>
        </div>
      </header>
    )
  return <ProjectHeader project={project} />
}

function ProjectHeader({ project }: { project: ProjectItem }) {
  const { panel } = useShown()
  const t = useT()
  const page = isAPage(project.id)
  const pictures = { cover: project.cover ?? { kind: "" as const }, icon: project.icon ?? { kind: "" as const } }
  return (
    <header data-slot="admin-header" className="w-full">
      {/* Beside the list, the way back is the list itself: the panel
          offers the page alone instead, on the tab it is on. */}
      {panel ? null : (
        <Link
          to={projectsHref()}
          className="text-muted-foreground hover:text-foreground mb-1.5 inline-flex items-center gap-1 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" />
          {t("Projects")}
        </Link>
      )}
      {page ? <ProjectBanner cover={pictures.cover} compact={Boolean(panel)} /> : null}
      <div className={cn("border-border flex flex-wrap items-center gap-x-6 gap-y-3 border-b", panel ? "pb-3" : "pb-4")}>
        <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:basis-full">
          <ProjectThumb project={{ name: project.name, ...pictures }} className={panel ? "size-10" : "size-12"} />
          <div className="min-w-0 flex-1">
            <h2 className={cn("truncate font-semibold tracking-tight", panel ? "text-xl" : "text-2xl")} title={project.name}>
              {project.name}
            </h2>
            <ProjectSummary project={project} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-slot="project-actions">
          <ProjectActions project={project} />
        </div>
      </div>
      {panel ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link
            to={projectHref(project.id, panel.tab)}
            data-project-open
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline"
          >
            {t("Open the project's page")}
            <ArrowUpRight className="size-3.5" />
          </Link>
          {/* The panel's one header: the global context is a link back to
              it, not a second one drawn over this. */}
          <Link
            to={contextHref()}
            onClick={() => pickProject("")}
            data-slot="context-link"
            className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
          >
            {t("Inherits the global context ↑")}
          </Link>
        </div>
      ) : null}
      <PictureNote pictures={pictures} />
    </header>
  )
}

/** Under the name: where its tickets stand, whether it is archived, and its repository — the small print. */
function ProjectSummary({ project }: { project: ProjectItem }) {
  const repository = project.repository ? (
    <span data-slot="project-repository" className="text-muted-foreground inline-flex min-w-0 items-center gap-1">
      <Repository declared={project.repository} />
    </span>
  ) : null
  return (
    <div data-slot="project-summary" className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <TicketTally project={project} />
      <ArchivedBadge project={project} />
      {repository}
    </div>
  )
}

/**
 * What the header offers besides the way back.
 *
 * "New ticket" is the dashboard's dialog, the project already in its field —
 * offered to whoever may write, as everywhere. A project the configuration
 * alone names has no page to point a ticket at, so it gets neither that nor
 * the ideas — its tickets tab says where it is changed instead.
 */
function ProjectActions({ project }: { project: ProjectItem }) {
  if (!isAPage(project.id) || !canAct()) return null
  return (
    <>
      <ProjectProblems name={project.name} />
      {/* Archived: offered no ideas, which are not searched for it. */}
      {!project.shelved ? <IdeasButton project={project.id} name={project.name} inline /> : null}
      <NewTicket project={project} size="sm" primary />
    </>
  )
}
