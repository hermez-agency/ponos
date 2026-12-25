import * as React from "react"
import { StickyNote } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import type { ProjectNotes } from "@/lib/types"

import { Held, HeldForm, line } from "./held-form"
import { Listed, listing, reread } from "./listed"

/* What a project's sessions learned: the proposals a delivered ticket wrote
 * (Keep / Discard) and the notes kept, which every ticket of the project is
 * told. Each button saves at once and the list is asked again, so the card
 * never holds a state of its own to get out of step. */

/** A note has no id of its own: a kept one is written by its place, a proposed one by its text. */
interface Note {
  id: string
  text: string
  index: number
  kept: boolean
}

const projectNotes = listing<Note, ProjectNotes>("project-notes", {
  name: "Project notes",
  path: "/api/projects/notes",
  icon: StickyNote,
  read: ({ project }) => api.projectNotes(project),
  rows: ({ proposed, kept }) => [
    ...proposed.map((text, index) => ({ id: `proposed-${text}`, text, index, kept: false })),
    ...kept.map((text, index) => ({ id: `kept-${index}-${text}`, text, index, kept: true })),
  ],
})

const ADDED = {
  text: {
    label: null,
    placeholder: "A durable fact about the project",
    controller: line({ said: "Add a note" }),
    className: "min-w-0 flex-1",
  },
}

const EDITED = {
  text: {
    label: null,
    controller: line({ said: "Kept notes", className: "text-[13px]" }),
    className: "min-w-0 flex-1",
  },
}

export function NotesCard({ project }: { project: string }) {
  const t = useT()
  const [problem, setProblem] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    const read = () => reread(projectNotes)
    window.addEventListener("ponos:settings", read)
    return () => window.removeEventListener("ponos:settings", read)
  }, [])

  const act = async (values: Parameters<typeof api.saveProjectNotes>[1]) => {
    setBusy(true)
    try {
      await api.saveProjectNotes(project, values)
      setProblem("")
      reread(projectNotes)
      return true
    } catch (error) {
      setProblem(why(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-card="project-notes" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Project notes")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "What sessions learned about this project. A kept note is told to every ticket of the project, after its brief; a proposal comes from a blocked ticket that was answered, then delivered."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-5 pb-4 sm:px-6">
        {problem ? (
          <Alert variant="destructive">
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
        <Listed
          key={project}
          of={projectNotes}
          filter={{ project }}
          draw={(notes, { limit }) => {
            const proposed = notes.filter((note) => !note.kept)
            const kept = notes.filter((note) => note.kept)
            return (
              <div className="flex flex-col gap-4">
                {proposed.length ? (
                  <section data-slot="notes-proposed">
                    <h4 className="mb-1 text-[13px] font-semibold">{t("Proposed by a session")}</h4>
                    <ul className="divide-y">
                      {proposed.map(({ id, text }) => (
                        <li key={id} className="flex items-start gap-2 py-2">
                          <span className="min-w-0 flex-1 text-[13px] leading-snug">{text}</span>
                          <Button size="sm" disabled={busy} onClick={() => void act({ action: "keep", text })}>
                            {t("Keep")}
                          </Button>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => void act({ action: "drop", text })}>
                            {t("Discard")}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                <section data-slot="notes-kept">
                  <h4 className="mb-1 text-[13px] font-semibold">{t("Kept notes")}</h4>
                  {kept.length ? (
                    <ul className="divide-y">
                      {kept.map(({ id, text, index }) => (
                        <KeptNote
                          key={id}
                          text={text}
                          limit={limit}
                          disabled={busy}
                          onSave={(edited) => act({ action: "edit", index, text: edited })}
                          onDelete={() => void act({ action: "delete", index })}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground text-[13px]">{t("No note kept yet.")}</p>
                  )}
                </section>
              </div>
            )
          }}
          bottom={({ limit }) => (
            <HeldForm
              className="mt-4 flex gap-2"
              data-field="project-note-add"
              inputs={ADDED}
              data={{ text: "" }}
              onSubmit={async ({ text }, held) => {
                if (text.trim() && (await act({ action: "add", text: text.trim() }))) held.set({ text: "" })
              }}
            >
              {({ data }) => (
                <>
                  <Held name="text" max={limit} />
                  <Button type="submit" variant="outline" disabled={busy || !data.text.trim()}>
                    {t("Add")}
                  </Button>
                </>
              )}
            </HeldForm>
          )}
        />
      </CardContent>
    </Card>
  )
}

function KeptNote({
  text,
  limit,
  disabled,
  onSave,
  onDelete,
}: {
  text: string
  limit: number
  disabled: boolean
  onSave: (edited: string) => Promise<boolean>
  onDelete: () => void
}) {
  const t = useT()
  return (
    <li>
      <HeldForm
        className="flex items-center gap-2 py-2"
        inputs={EDITED}
        data={{ text }}
        onSubmit={async (typed) => {
          const edited = typed.text.trim()
          if (edited && edited !== text) await onSave(edited)
        }}
      >
        {({ data }) => (
          <>
            <Held name="text" max={limit} />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={disabled || !data.text.trim() || data.text.trim() === text}
            >
              {t("Save")}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onDelete}>
              {t("Delete")}
            </Button>
          </>
        )}
      </HeldForm>
    </li>
  )
}
