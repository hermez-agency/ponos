import * as React from "react"
import { Brain, Check, FileDown, MessageSquare, Pencil, Plus, Ticket, Trash2, X } from "lucide-react"
import { generateLink, Link } from "react-resource-view"
import { ActionList } from "react-data-form"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { setOpenChat } from "@/lib/open-chat"
import { canAct, isAdmin } from "@/lib/role"
import { SCOPE } from "@/lib/resource-view"
import { openTalk } from "@/lib/talk"
import type { Memories, Memory, Project } from "@/lib/types"

import { contextHref, MEMORY_TAB } from "@/resources/context"

import { Eyebrow } from "./frame"
import { Held, HeldForm, area, choice, searched } from "./held-form"
import { Listed, listing, reread } from "./listed"
import { when } from "./ticket-bits"

/* What Ponos remembers from one session to the next (`memory.py`): the list, its
 * form and its filters, drawn by Context → Memory (any scope, one picked in the
 * filters) and by a project's Context tab (`scope` fixed on the project: the
 * scope filter and the form's scope are gone, the list asks for that scope only).
 *
 * A memory is a short fact with a kind, a scope (everywhere, or one project)
 * and a source. Only an **accepted** one reaches a session's prompt: what a
 * session, the assistant or the MCP proposes waits at the top of the list for
 * a person to accept, edit or refuse it — unless the setting under the list
 * says otherwise. A refused proposal stays known, so it does not come back.
 *
 * Each filter, the search included, is asked of the server: the list is what
 * `GET /api/memories` answers for them. */

const KIND_LABELS: Record<string, string> = {
  person: "Person",
  preference: "Preference or instruction",
  project: "Project",
  reference: "Reference",
}

const kinds = (t: ReturnType<typeof useT>) =>
  Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label: t(label) }))

/** The scopes to choose from: everywhere, or one project of the board. */
const scopes = (t: ReturnType<typeof useT>, projects: Project[]) => [
  { value: "global", label: t("All the projects") },
  ...projects.filter((project) => project.id).map((project) => ({ value: project.id, label: project.name })),
]

/** The page a memory comes from, when it has one: its ticket, or its conversation. */
function Origin({ memory }: { memory: Memory }) {
  const t = useT()
  if (memory.source === "ticket" && memory.source_ref) {
    return (
      <Link
        to={generateLink({ scope: SCOPE, resourceId: "tickets", resourceAction: ActionList.read, id: memory.source_ref })}
        data-slot="memory-origin"
        className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
      >
        <Ticket className="size-3" />
        {t("From a ticket")}
      </Link>
    )
  }
  if (memory.source === "chat" && memory.source_ref && !memory.source_ref.startsWith("file:")) {
    return (
      <button
        type="button"
        data-slot="memory-origin"
        className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
        onClick={() => {
          setOpenChat(memory.source_ref)
          openTalk()
        }}
      >
        <MessageSquare className="size-3" />
        {t("From a conversation")}
      </button>
    )
  }
  return (
    <span className="inline-flex items-center gap-1">
      {memory.source_ref.startsWith("file:")
        ? t("Imported from the assistant's files")
        : memory.source === "manual"
          ? t("Typed by hand")
          : t("From a conversation")}
    </span>
  )
}

type Draft = {
  text: string
  kind: string
  scope: string
}

const FIELDS = {
  text: {
    label: null,
    placeholder: "One short fact: a preference, a decision, a constraint, a reference.",
    controller: area({ said: "The fact", rows: 2 }),
  },
  kind: { label: null, controller: choice({ said: "Type" }) },
  scope: { label: null, controller: choice({ said: "Scope" }) },
}

function Editor({
  memory,
  projects,
  fixed,
  limit,
  onDone,
}: {
  memory?: Memory
  projects: Project[]
  /** The project every memory written here is for: the scope is not asked. */
  fixed?: string
  limit: number
  onDone: () => void
}) {
  const t = useT()
  return (
    <HeldForm<Draft>
      data-slot="memory-editor"
      className="bg-card flex flex-col gap-2 rounded-xl border p-3"
      inputs={FIELDS}
      data={{
        text: memory?.text ?? "",
        kind: memory?.kind ?? "preference",
        scope: fixed ?? (memory?.scope || "global"),
      }}
      onSubmit={async (values) => {
        try {
          await (memory ? api.changeMemory(memory.id, values) : api.addMemory(values))
          rereadMemories()
          onDone()
        } catch (error) {
          toast.error(t("The memory was not saved"), { description: why(error) })
        }
      }}
    >
      {({ data, busy }) => (
        <>
          <Held name="text" max={limit} />
          <div className="flex flex-wrap items-center gap-2">
            <Held name="kind" valueOptions={kinds(t)} />
            {fixed ? null : <Held name="scope" valueOptions={scopes(t, projects)} />}
            <span className="text-muted-foreground ml-auto font-mono text-[0.7rem]">
              {data.text.trim().length}/{limit}
            </span>
            <Button type="submit" size="sm" disabled={busy || !data.text.trim()}>
              {t("Save")}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={onDone} disabled={busy}>
              {t("Cancel")}
            </Button>
          </div>
        </>
      )}
    </HeldForm>
  )
}

/* -- the list -------------------------------------------------------------- */

/** The projects the scope filter offers: the page reads them, the bar is the list's. */
const ProjectsContext = React.createContext<Project[]>([])

const filters = {
  search: { controller: searched({ said: "Search the memory", className: "w-80 max-w-full" }) },
  kind: { controller: choice({ said: "Filter by type" }) },
  status: { controller: choice({ said: "Filter by state" }) },
}

function Bar() {
  const t = useT()
  const projects = React.use(ProjectsContext)
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <Held name="search" />
      <Held name="scope" valueOptions={[{ value: "", label: t("Every scope") }, ...scopes(t, projects)]} />
      <Held name="kind" valueOptions={[{ value: "", label: t("Every type") }, ...kinds(t)]} />
      <Held
        name="status"
        valueOptions={[
          { value: "", label: t("Every state") },
          { value: "accepted", label: t("Accepted") },
          { value: "proposed", label: t("Waiting") },
          { value: "refused", label: t("Refused") },
        ]}
      />
    </div>
  )
}

const declared = {
  path: "/api/memories",
  icon: Brain,
  read: ({ scope = "", kind = "", status = "", search = "" }: Record<string, string>) =>
    api.memories({ scope, kind, status, search }),
  rows: (answer: Memories) => answer.memories,
  bar: Bar,
}

const everyMemory = listing<Memory, Memories>("memories", {
  ...declared,
  name: "Memory",
  filters: { ...filters, scope: { controller: choice({ said: "Filter by scope" }) } },
})

// A project's: held to its scope, which is no filter there.
const projectMemories = listing<Memory, Memories>("project-memories", { ...declared, name: "Memory", filters })

function rereadMemories() {
  reread(everyMemory)
  reread(projectMemories)
}

export function MemoryList({ scope: fixed }: { scope?: string } = {}) {
  const t = useT()
  const [projects, setProjects] = React.useState<Project[]>([])
  const [adding, setAdding] = React.useState(false)
  const [editing, setEditing] = React.useState<number | null>(null)

  React.useEffect(() => {
    if (fixed) return
    api
      .projects()
      .then((answer) => setProjects(answer.projects))
      .catch(() => setProjects([]))
  }, [fixed])

  const act = async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work()
      // The list is asked again with the filters: a write answers the unfiltered one.
      rereadMemories()
      if (done) toast.success(done)
    } catch (error) {
      toast.error(t("That did not work"), { description: why(error) })
    }
  }

  const mayAct = canAct()

  const row = (memory: Memory, limit: number) =>
    editing === memory.id ? (
      <li key={memory.id}>
        <Editor memory={memory} projects={projects} fixed={fixed} limit={limit} onDone={() => setEditing(null)} />
      </li>
    ) : (
      <li
        key={memory.id}
        data-slot="memory-row"
        data-status={memory.status}
        className="bg-card flex flex-col gap-2 rounded-xl border p-3"
      >
        <p className={memory.status === "refused" ? "text-muted-foreground line-through" : ""}>{memory.text}</p>
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="secondary">{t(KIND_LABELS[memory.kind] ?? memory.kind)}</Badge>
          <Badge variant="outline">{memory.scope ? memory.scope_name : t("All the projects")}</Badge>
          {memory.status === "refused" ? <Badge variant="outline">{t("Refused")}</Badge> : null}
          <Origin memory={memory} />
          <span>{when(memory.updated)}</span>
          {mayAct ? (
            <span className="ml-auto flex items-center gap-1">
              {memory.status === "proposed" ? (
                <>
                  <Button size="sm" onClick={() => void act(() => api.decideMemory(memory.id, "accept"))}>
                    <Check />
                    {t("Accept")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void act(() => api.decideMemory(memory.id, "refuse"))}
                  >
                    <X />
                    {t("Refuse")}
                  </Button>
                </>
              ) : null}
              {memory.status === "refused" ? (
                <Button size="sm" variant="secondary" onClick={() => void act(() => api.decideMemory(memory.id, "accept"))}>
                  <Check />
                  {t("Accept")}
                </Button>
              ) : null}
              <Button size="icon-sm" variant="ghost" aria-label={t("Edit")} onClick={() => setEditing(memory.id)}>
                <Pencil />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t("Delete")}
                onClick={() => void act(() => api.deleteMemory(memory.id), t("Memory deleted"))}
              >
                <Trash2 />
              </Button>
            </span>
          ) : null}
        </div>
      </li>
    )

  return (
    <section data-slot="memory-page">
      <ProjectsContext value={projects}>
        <Listed
          // The scope is read once, as the list is born: another project is a new list.
          key={fixed ?? ""}
          of={fixed ? projectMemories : everyMemory}
          filter={fixed ? { scope: fixed } : undefined}
          top={({ importable, limit }) => (
            <div className="mb-4 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-muted-foreground text-sm">
                    {fixed
                      ? t("What Ponos remembers for this project. Its sessions are told the accepted ones, and the global ones below.")
                      : t("What Ponos remembers from one session to the next. Sessions are told the accepted memories of their project and the global ones.")}
                  </p>
                </div>
                {mayAct ? (
                  <div className="flex gap-2">
                    {importable > 0 ? (
                      <Button
                        variant="outline"
                        size="sm"
                        data-slot="memory-import"
                        onClick={() =>
                          void act(api.importMemories, t("Memories imported from the assistant's files"))
                        }
                      >
                        <FileDown />
                        {t("Import {{count}} file(s) of the assistant", { count: String(importable) })}
                      </Button>
                    ) : null}
                    <Button size="sm" onClick={() => setAdding(true)} disabled={adding}>
                      <Plus />
                      {t("Add a memory")}
                    </Button>
                  </div>
                ) : null}
              </div>
              {adding ? (
                <Editor projects={projects} fixed={fixed} limit={limit} onDone={() => setAdding(false)} />
              ) : null}
            </div>
          )}
          draw={(memories, { limit }) => {
            const proposals = memories.filter((memory) => memory.status === "proposed")
            const others = memories.filter((memory) => memory.status !== "proposed")
            return (
              <div className="mt-2 flex flex-col gap-4">
                {proposals.length ? (
                  <div data-slot="memory-proposals" className="flex flex-col gap-2">
                    <Eyebrow>{t("Waiting for your word")}</Eyebrow>
                    <p className="text-muted-foreground text-xs">{t("No session reads these until you accept them.")}</p>
                    <ul className="flex flex-col gap-2">{proposals.map((memory) => row(memory, limit))}</ul>
                  </div>
                ) : null}
                {others.length ? (
                  <ul className="flex flex-col gap-2">{others.map((memory) => row(memory, limit))}</ul>
                ) : proposals.length ? null : (
                  <p className="text-muted-foreground flex items-center gap-2 rounded-lg border border-dashed px-4 py-3 text-sm">
                    <Brain className="size-4 shrink-0" />
                    {t("Nothing is remembered yet.")}
                  </p>
                )}
              </div>
            )
          }}
          bottom={(answer) =>
            isAdmin() ? (
              <label className="mt-4 flex items-start gap-2 text-sm">
                <Checkbox
                  checked={answer.auto_accept}
                  onCheckedChange={(value) => void act(() => api.memoryAutoAccept(value === true))}
                />
                <span>
                  {t("Accept the proposals without waiting")}
                  <span className="text-muted-foreground block text-xs">
                    {t("A session's proposal then reaches the next prompts at once; you read it afterwards.")}
                  </span>
                </span>
              </label>
            ) : null
          }
        />
      </ProjectsContext>
    </section>
  )
}

/** The memories every project is told, shown beside a project's own: read-only, folded away. */
export function GlobalMemories({ projectName }: { projectName: string }) {
  const t = useT()
  const [memories, setMemories] = React.useState<Memory[] | null>(null)
  React.useEffect(() => {
    api
      .memories({ scope: "global", status: "accepted" })
      .then((answer) => setMemories(answer.memories))
      .catch(() => setMemories([]))
  }, [])
  if (!memories?.length) return null
  return (
    <details data-slot="memory-globals" className="bg-card rounded-xl border px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium">
        {t("{{count}} memories shared by all the projects", { count: String(memories.length) })}
      </summary>
      <p className="text-muted-foreground mt-2 text-xs">
        {t("{{project}}'s sessions are told these too. They are changed in", { project: projectName })}{" "}
        <Link to={contextHref(MEMORY_TAB)} className="underline underline-offset-2">
          {t("Context › Memory")}
        </Link>
        .
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {memories.map((memory) => (
          <li key={memory.id} data-slot="memory-global-row" className="flex flex-col gap-1 rounded-lg border p-3">
            <p>{memory.text}</p>
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="secondary">{t(KIND_LABELS[memory.kind] ?? memory.kind)}</Badge>
              <Origin memory={memory} />
              <span>{when(memory.updated)}</span>
            </div>
          </li>
        ))}
      </ul>
    </details>
  )
}
