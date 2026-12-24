import * as React from "react"
import { Archive, ArchiveRestore, ArrowUpRight, CopyIcon, ImagePlus, Trash2 } from "lucide-react"

import { Button, ButtonLink } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { why } from "@/lib/api"
import { copy } from "@/lib/copy"
import { useT } from "@/lib/i18n"
import { repositoryName } from "@/lib/places"
import { isAdmin } from "@/lib/role"
import {
  Where,
  shelveProject,
  useTicketCount,
  writeProject,
  type ProjectItem,
  type ProjectWrite,
} from "@/resources/projects"

import { Checked, useChecked } from "./project-checked"
import { DeleteProjectDialog, useShelve } from "./project-delete"
import { PictureDialog, ProjectThumb, useProjectPictures } from "./project-picture"

/* What a project is, in its settings: the one place it is changed.
 *
 * Its name, its pictures, its repository were behind the "…" of its header, in
 * a drawer; its id and its folder in the settings — and the folder in both,
 * kept in two places. They are the first cards of the tab now, and the last
 * one puts the project away. Each is typed and saved with its button, as the
 * cards after them, and open to whoever may act: what only an admin writes is
 * said where it is.
 *
 * The folder is still held in two places by the board: the page's `path`,
 * which a member writes, and the project's own settings, which only an admin
 * does and which win (`projects.locate`). One field shows the one that is
 * read. Saved by an admin, it is written on the page and the other is let go;
 * to a member, a folder an admin set is read only — what they would type on
 * the page would change nothing. */

/** What a repository may be written as, checked before the server is asked. */
const REPOSITORY = /^([\w.-]+\/[\w.-]+|https?:\/\/\S+|git@\S+:\S+|ssh:\/\/\S+)$/
/** A public address, as the server takes it: http or https, a host, no space. */
const SITE = /^https?:\/\/[^\s/?#]+\S*$/

export type ProjectKind = "code" | "document"

/** What it is as its settings show it: a folder an admin set makes it code too, whatever its page says. */
export const kindOf = (project: ProjectItem): ProjectKind =>
  project.kind === "code" || project.configured ? "code" : "document"

/** One field of a card: its name, what to know of it, its box, and why it was refused. */
function Field({
  id,
  label,
  help,
  problem,
  children,
}: {
  id: string
  label: string
  help?: React.ReactNode
  problem?: string
  children: React.ReactNode
}) {
  return (
    <div data-field={id}>
      <Label htmlFor={id} className="leading-snug font-semibold">
        {label}
      </Label>
      {help ? <p className="text-muted-foreground mt-1 text-[13px] leading-snug">{help}</p> : null}
      <div className="mt-1.5">{children}</div>
      {problem ? (
        <p role="alert" className="text-destructive mt-1 text-[13px]">
          {problem}
        </p>
      ) : null}
    </div>
  )
}

/** A card's writing: whether it is on its way, and what the server refused. */
function useWriting(project: ProjectItem) {
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState("")
  const write = async (values: ProjectWrite, freeFolder = false) => {
    setSaving(true)
    setRefused("")
    try {
      await writeProject(project.id, values, { freeFolder })
      return true
    } catch (error) {
      setRefused(why(error))
      return false
    } finally {
      setSaving(false)
    }
  }
  return { saving, refused, write }
}

const Refused = ({ said }: { said: string }) =>
  said ? (
    <p role="alert" className="text-destructive text-[13px]">
      {said}
    </p>
  ) : null

/** « Le projet »: its pictures, its name, what it does, its type, its site and its id. */
export function ProjectCard({
  project,
  kind,
  onKind,
}: {
  project: ProjectItem
  /** The type picked, saved or not: the « Code » card follows it. */
  kind: ProjectKind
  onKind: (kind: ProjectKind) => void
}) {
  const t = useT()
  const { saving, refused, write } = useWriting(project)
  // Only what was typed: the rest follows what the project says.
  const [typed, setTyped] = React.useState<{ name?: string; description?: string; site?: string }>({})
  const [asked, setAsked] = React.useState(false)
  const [picturing, setPicturing] = React.useState(false)
  const [pictures, setPictures] = useProjectPictures(project)
  const id = project.id.replace(/-/g, "")
  const saved = { name: project.name, description: project.description ?? "", site: project.site ?? "" }
  const shown = { ...saved, ...typed }
  const problems = {
    name: shown.name.trim() ? "" : t("A project needs a name."),
    site: !shown.site.trim() || SITE.test(shown.site.trim()) ? "" : t("Write the whole address, from https://."),
  }
  const changed: ProjectWrite = {}
  for (const key of ["name", "description", "site"] as const)
    if (shown[key].trim() !== saved[key].trim()) changed[key] = shown[key].trim()
  // Writing is said here and saved here. Code is what its repository makes
  // it: it is saved with it, by the card that asks for one.
  const forgets = kind === "document" && kindOf(project) === "code"
  if (forgets) changed.kind = "document"
  const dirty = Object.keys(changed).length > 0
  const edit = (change: typeof typed) => {
    setAsked(false)
    setTyped((now) => ({ ...now, ...change }))
  }
  // A folder an admin set is what makes it code: only an admin lets it go.
  const settled = Boolean(project.configured) && !isAdmin()

  return (
    <Card data-card="project-identity" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("The project")}</CardTitle>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-3 py-3">
          <ProjectThumb project={{ name: project.name, ...pictures }} className="size-12" />
          {pictures.cover.kind === "image" && pictures.cover.src ? (
            <img
              src={pictures.cover.src}
              alt={t("Cover")}
              className="h-12 w-32 rounded-lg border object-cover"
              data-slot="project-cover-thumb"
            />
          ) : null}
          <Button type="button" variant="outline" size="sm" data-project-picture onClick={() => setPicturing(true)}>
            <ImagePlus />
            {t("Change the image")}
          </Button>
          <PictureDialog
            open={picturing}
            onOpenChange={setPicturing}
            project={project}
            pictures={pictures}
            onChange={setPictures}
          />
        </div>
        <form
          noValidate
          className="space-y-4 border-t py-4"
          onSubmit={(event) => {
            event.preventDefault()
            setAsked(true)
            if (!dirty || saving || problems.name || problems.site) return
            void write(changed, forgets && Boolean(project.configured)).then((done) => {
              if (!done) return
              setTyped({})
              setAsked(false)
            })
          }}
        >
          <Field
            id="project-name"
            label={t("Name")}
            help={t("What the board calls it. A ticket points at this page, not at this name.")}
            problem={asked ? problems.name : ""}
          >
            <Input
              id="project-name"
              autoComplete="off"
              disabled={saving}
              aria-invalid={(asked && Boolean(problems.name)) || undefined}
              value={shown.name}
              onChange={(event) => edit({ name: event.target.value })}
            />
          </Field>
          <Field id="project-description" label={t("Description")}>
            <Input
              id="project-description"
              autoComplete="off"
              disabled={saving}
              placeholder={t("What the project does, in one sentence")}
              value={shown.description}
              onChange={(event) => edit({ description: event.target.value })}
            />
          </Field>
          {/* « Unknown », where the tickets without a project go, never has a repository: no type to pick. */}
          {project.builtin ? null : (
            <div data-field="project-kind">
              <p className="text-sm leading-snug font-semibold">{t("Type")}</p>
              <div role="group" aria-label={t("Type")} className="mt-1.5 flex flex-wrap gap-1.5">
                {(["code", "document"] as const).map((one) => (
                  <Button
                    key={one}
                    type="button"
                    size="sm"
                    variant={kind === one ? "default" : "outline"}
                    aria-pressed={kind === one}
                    disabled={saving || settled}
                    onClick={() => onKind(one)}
                  >
                    {one === "code" ? t("Code") : t("Writing")}
                  </Button>
                ))}
              </div>
              <p className="text-muted-foreground mt-1.5 text-[13px] leading-snug">
                {forgets
                  ? t("Saved, its repository and its local folder are forgotten: its tickets come back as a document.")
                  : kind === "document"
                    ? t("Without a repository, its tickets come back as a document.")
                    : kindOf(project) === "document"
                      ? t("Say where its code is in the card below: the type is saved with it.")
                      : t("Its tickets are worked in its repository, and come back as a pull request.")}
              </p>
            </div>
          )}
          <Field
            id="project-site"
            label={t("Site")}
            help={t("Its public address, if it has one. Optional.")}
            problem={asked ? problems.site : ""}
          >
            <Input
              id="project-site"
              type="url"
              inputMode="url"
              className="font-mono text-[13px]"
              autoComplete="off"
              spellCheck={false}
              disabled={saving}
              placeholder="https://"
              aria-invalid={(asked && Boolean(problems.site)) || undefined}
              value={shown.site}
              onChange={(event) => edit({ site: event.target.value })}
            />
          </Field>
          <Refused said={refused} />
          <Button type="submit" variant="outline" disabled={!dirty || saving}>
            {t("Save")}
          </Button>
        </form>
        <div className="flex items-center gap-3 border-t py-3 text-sm">
          <span className="text-muted-foreground text-[13px]">{t("Id")}</span>
          <span data-slot="project-id" className="flex min-w-0 items-center gap-1">
            <span className="font-mono text-xs break-all" title={id}>
              #{id.slice(-8)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => void copy(id, id)}
              title={t("Copy the full id")}
              aria-label={t("Copy the full id")}
            >
              <CopyIcon />
            </Button>
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

/** « Code »: its repository on GitHub, and its folder on this machine. */
export function CodeCard({ project }: { project: ProjectItem }) {
  const t = useT()
  const { saving, refused, write } = useWriting(project)
  const [typed, setTyped] = React.useState<{ repository?: string; path?: string }>({})
  const [asked, setAsked] = React.useState(false)
  // Set with the project's settings, an admin's, it wins over the page's.
  const folder = project.configured || project.path || ""
  const settled = Boolean(project.configured) && !isAdmin()
  const repository = typed.repository ?? project.repository ?? ""
  const path = typed.path ?? folder
  const moved = repository.trim() !== (project.repository ?? "").trim()
  const displaced = path.trim() !== folder.trim()
  // Asked of what was just typed only: what is saved is said under the fields.
  const checked = useChecked(moved ? repository : "", displaced ? path : "", moved || displaced)
  const said = repository.trim()
  const wrong = said && !REPOSITORY.test(said) ? t("Write it as owner/repo, or paste the clone URL.") : ""
  const link = wrong ? "" : (repositoryName(said)?.href ?? "")
  const dirty = moved || displaced
  return (
    <Card data-card="project-code" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Where its code is")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t("One of the two is enough. A writing project has neither: its tickets come back as a document.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <form
          noValidate
          className="space-y-4 py-3"
          onSubmit={(event) => {
            event.preventDefault()
            setAsked(true)
            if (!dirty || saving || wrong) return
            const values: ProjectWrite = { repository: said }
            if (!settled) values.path = path.trim()
            // Said, so that the server refuses a code project left with neither —
            // which one whose folder an admin set is not.
            if (!settled) values.kind = "code"
            void write(values, Boolean(project.configured) && !settled).then((done) => {
              if (!done) return
              setTyped({})
              setAsked(false)
            })
          }}
        >
          <Field
            id="project-repository"
            label={t("GitHub repository")}
            help={t("owner/repo, or the clone URL.")}
            problem={asked ? wrong : ""}
          >
            <div className="flex gap-2">
              <Input
                id="project-repository"
                className="font-mono text-[13px]"
                autoComplete="off"
                spellCheck={false}
                disabled={saving}
                placeholder="owner/repo"
                aria-invalid={(asked && Boolean(wrong)) || undefined}
                value={repository}
                onChange={(event) => {
                  setAsked(false)
                  setTyped((now) => ({ ...now, repository: event.target.value }))
                }}
              />
              {link ? (
                <ButtonLink
                  variant="outline"
                  size="icon"
                  render={
                    <a
                      href={link}
                      target="_blank"
                      rel="noreferrer"
                      title={t("Open the repository")}
                      aria-label={t("Open the repository")}
                    >
                      <ArrowUpRight />
                    </a>
                  }
                />
              ) : null}
            </div>
            {moved && !(asked && wrong) ? (
              <div className="text-muted-foreground mt-1.5 text-xs">
                <Checked checked={checked} source="github" />
              </div>
            ) : null}
          </Field>
          <Field
            id="project-folder"
            label={t("Local folder")}
            help={
              settled
                ? t("Set by an administrator, who alone can change it.")
                : t(
                    "Only needed where the repository cannot be found on its own. Worktrees are made beside it, never in it."
                  )
            }
          >
            <Input
              id="project-folder"
              className="font-mono text-[13px]"
              autoComplete="off"
              spellCheck={false}
              disabled={saving}
              readOnly={settled}
              placeholder={t("~/workspace/that-repository")}
              value={path}
              onChange={(event) => setTyped((now) => ({ ...now, path: event.target.value }))}
            />
            {displaced ? (
              <div className="text-muted-foreground mt-1.5 text-xs">
                <Checked checked={checked} source="folder" />
              </div>
            ) : null}
          </Field>
          <Refused said={refused} />
          <Button type="submit" variant="outline" disabled={!dirty || saving}>
            {t("Save")}
          </Button>
        </form>
        <div className="flex flex-col gap-1 border-t py-3 text-sm sm:flex-row sm:items-center sm:gap-4">
          <span className="text-muted-foreground shrink-0 text-[13px] first-letter:uppercase">
            {t("on this machine")}
          </span>
          <span data-slot="project-where" className="min-w-0">
            <Where path={project.where} kind="code" />
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

/** « Archiver ou supprimer »: two buttons in sight, and what each one does. */
export function PutAwayCard({ project, onDeleted }: { project: ProjectItem; onDeleted: () => void }) {
  const t = useT()
  const tickets = useTicketCount(project.name)
  const [asking, setAsking] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const shelve = useShelve(project, (shelved) => shelveProject(project.id, shelved))
  return (
    <Card data-card="project-put-away" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Archive or delete")}</CardTitle>
      </CardHeader>
      <CardContent className="px-5 pb-4 text-[13px] sm:px-6">
        {project.builtin ? (
          <p className="text-muted-foreground py-2" data-slot="project-kept">
            {t("The tickets without a project go here: it can be neither archived nor deleted.")}
          </p>
        ) : (
          <div className="divide-y">
            <Gesture
              said={
                project.shelved
                  ? t("Back in the list and the pickers; its ideas and its schedules start again.")
                  : t("Hidden from the list and the pickers, no more ideas nor schedules for it. Its tickets stay.")
              }
            >
              <Button
                type="button"
                variant="outline"
                data-project-shelve
                disabled={busy}
                onClick={() => {
                  setBusy(true)
                  void shelve().finally(() => setBusy(false))
                }}
              >
                {project.shelved ? <ArchiveRestore /> : <Archive />}
                {project.shelved ? t("Unarchive") : t("Archive the project")}
              </Button>
            </Gesture>
            {isAdmin() ? (
              <Gesture said={t("It leaves the console for good. What becomes of its tickets is asked first.")}>
                <Button type="button" variant="destructive" data-project-delete onClick={() => setAsking(true)}>
                  <Trash2 />
                  {t("Delete the project")}
                </Button>
              </Gesture>
            ) : null}
          </div>
        )}
      </CardContent>
      <DeleteProjectDialog
        project={project}
        tickets={tickets}
        open={asking}
        onOpenChange={setAsking}
        onDeleted={onDeleted}
      />
    </Card>
  )
}

const Gesture = ({ said, children }: { said: string; children: React.ReactNode }) => (
  <div className="flex flex-col items-start gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
    <p className="text-muted-foreground max-w-[26rem] leading-snug">{said}</p>
    <div className="shrink-0">{children}</div>
  </div>
)
