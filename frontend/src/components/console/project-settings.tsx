import * as React from "react"
import { Link } from "react-resource-view"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { api, why } from "@/lib/api"
import { useBoard } from "@/lib/board-store"
import { useFrench, useT } from "@/lib/i18n"
import { splitHelp } from "@/lib/settings-search"
import { settingsFrench } from "@/lib/settings-store"
import type { ProjectSettings, TicketKind, ValidationField } from "@/lib/types"
import { isAdmin } from "@/lib/role"
import type { ProjectItem } from "@/resources/projects"
import { settingsHref } from "@/resources/settings"

import { BrowserCard } from "./project-browser"
import { DiagnosticAccess, DiagnosticCard, type DiagnosticSaved } from "./project-diagnostic"
import { CodeCard, ProjectCard, PutAwayCard, kindOf, type ProjectKind } from "./project-identity"
import { NotesCard } from "./project-notes"
import { MoreHelp } from "./settings-bits"
import { Rich } from "./text"

/* What a project is, and what it decides for itself against the settings of the
 * whole runner: the one place either is changed.
 *
 * A tab of cards under a few titles, the way the settings page is a column of
 * them, so that the next setting a project may hold is one more card here.
 * First what the project is — its name, its pictures, its repository and its
 * folder (`project-identity.tsx`) — and last what puts it away. Between them,
 * its own switches: the automatic validation, off, follows the global ones,
 * shown as they stand and greyed, with the way to where they are changed; on,
 * it has four of its own, worded as the global card words them — the server
 * sends the same fields — and started from what the global ones said.
 *
 * The tab is opened to whoever may act, because what a project is, a
 * diagnostic of it and archiving it are theirs too. The switches are an
 * admin's: to a member they are not drawn, nor asked for.
 *
 * A switch saves as it is flipped, as the switches of a phone's settings do:
 * there is nothing to type here, and a bar saying "unsaved" under four
 * switches would be one more thing to forget.
 */

export function ProjectSettingsTab({ project, onDeleted }: { project: ProjectItem; onDeleted: () => void }) {
  // What the cards say is worded in `settings-french.ts`, out of the first load.
  const worded = useFrench(settingsFrench)
  // The type picked and not saved yet: Code asks for a repository, which the card under it holds.
  const saved = kindOf(project)
  const [picked, setPicked] = React.useState<ProjectKind | null>(null)
  React.useEffect(() => setPicked(null), [saved])
  if (!worded) return <Loading />
  const kind = picked ?? saved
  const code = kind === "code" && !project.builtin ? <CodeCard project={project} /> : null
  return (
    <div className="flex max-w-[720px] min-w-0 flex-col gap-8" data-slot="project-settings">
      <Group name="project">
        <ProjectCard project={project} kind={kind} onKind={setPicked} />
      </Group>
      {isAdmin() ? (
        <OwnSettings project={project} code={code} />
      ) : (
        <>
          {code ? <Group name="code">{code}</Group> : null}
          <Group name="automations">
            <DiagnosticCard project={project} />
          </Group>
        </>
      )}
      <Group name="danger">
        <PutAwayCard project={project} onDeleted={onDeleted} />
      </Group>
    </div>
  )
}

const Loading = () => (
  <div className="flex max-w-[720px] flex-col gap-2">
    <Skeleton className="h-6 w-1/3" />
    <Skeleton className="h-24 w-full" />
  </div>
)

const GROUPS = {
  project: "Project",
  code: "Code",
  tickets: "Tickets",
  automations: "Automations",
  danger: "Danger zone",
}

/** The cards about one thing, under its name. */
function Group({ name, children }: { name: keyof typeof GROUPS; children: React.ReactNode }) {
  const t = useT()
  const id = React.useId()
  return (
    <section aria-labelledby={id} data-group={name} className="flex min-w-0 flex-col gap-4">
      <h3 id={id} className="font-heading text-lg font-semibold">
        {t(GROUPS[name])}
      </h3>
      {children}
    </section>
  )
}

/** What the project decides against the runner's settings: an admin's, from « Code » to « Automations ». */
function OwnSettings({ project: item, code }: { project: ProjectItem; code: React.ReactNode }) {
  const t = useT()
  const project = item.id
  const [settings, setSettings] = React.useState<ProjectSettings | null>(null)
  const [problem, setProblem] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  const read = React.useCallback(() => {
    api.projectSettings(project).then(
      (read) => {
        setSettings(read)
        setProblem("")
      },
      (error) => setProblem(why(error))
    )
  }, [project])

  React.useEffect(() => {
    read()
    // The global switches changed in another tab, or another tab changed these.
    window.addEventListener("ponos:settings", read)
    return () => window.removeEventListener("ponos:settings", read)
  }, [read])

  const save = async (own: boolean, values?: Record<TicketKind, boolean>) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { validation: { own, values } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveIdeas = async (enabled: boolean) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { ideas: { enabled } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveLocalCi = async (enabled: boolean, command: string) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { local_ci: { enabled, command } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const savePreview = async (preview: { command: string; url: string; pages: string[] }) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { preview }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const savePlan = async (plan: { priority: number | null; subtypes: string[] }) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { plan }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveSelfReview = async (enabled: boolean) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { self_review: { enabled } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveBrowser = async (value: "ponos" | "chrome") => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { browser: { value } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveVault = async (entries: Record<string, string>) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { vault: { entries } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveDiagnostic = async (diagnostic: DiagnosticSaved) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { diagnostic }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const savePrefix = async (value: string) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { prefix: { value } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  const saveSetup = async (command: string) => {
    setSaving(true)
    try {
      setSettings(await api.saveProjectSettings(project, { setup: { command } }))
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    } finally {
      setSaving(false)
    }
  }

  if (!settings)
    return (
      <>
        {problem ? <p className="text-destructive text-sm">{problem}</p> : null}
        {/* The same place as below, so that what is being typed in it stays when the rest arrives. */}
        <Group name="code">
          {code}
          {problem ? null : <Loading />}
        </Group>
      </>
    )

  const { validation, ideas, local_ci: localCi, self_review: selfReview } = settings
  return (
    <>
      {problem ? (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      <Group name="code">
        {code}
        <SetupCard key={settings.setup} setup={settings.setup} saving={saving} onSave={saveSetup} />
        <PreviewCard
          key={JSON.stringify(settings.preview)}
          preview={settings.preview}
          saving={saving}
          onSave={savePreview}
        />
        <LocalCiCard key={localCi.command} localCi={localCi} saving={saving} onSave={saveLocalCi} />
        <Card data-card="project-self-review" className="gap-0 py-0">
          <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
            <CardTitle className="text-base">{t("Self-review before pull request")}</CardTitle>
            <CardDescription className="text-[13px] leading-relaxed">
              {t(
                "Before the push, a short session reads the diff against the ticket's done criterion; the ticket's session is picked up once on what it finds blocking, and the pull request says what was fixed."
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-4 sm:px-6">
            <Row
              id="project-self-review"
              label={t("Review this project's branches before their pull request")}
              line={
                selfReview.own
                  ? t("This project's own choice, whatever the general settings say.")
                  : t("Follows the general settings.")
              }
              checked={selfReview.enabled}
              disabled={saving}
              onChange={(enabled) => void saveSelfReview(enabled)}
            />
          </CardContent>
        </Card>
      </Group>
      <Group name="tickets">
        <PrefixCard key={`prefix:${settings.prefix.value}`} prefix={settings.prefix} saving={saving} onSave={savePrefix} />
        <Card data-card="project-validation" className="gap-0 py-0">
          <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
            <CardTitle className="text-base">{t("Review")}</CardTitle>
            <CardDescription className="text-[13px] leading-relaxed">
              <Rich
                text={t(
                  "Whether you review a ticket before it is validated. A type switched on never waits for you: once the session succeeds, the runner validates it itself and says so. A failed or blocked ticket is never validated."
                )}
              />
            </CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-4 sm:px-6">
            <div className="divide-y">
              <Row
                id="project-own-validation"
                label={t("Its own review setting")}
                line={
                  validation.own
                    ? t("This project's switches apply to its tickets, whatever the global settings say.")
                    : t("Off: this project follows the global settings.")
                }
                checked={validation.own}
                disabled={saving}
                // Turned on, the project starts from what applied a moment ago.
                onChange={(own) => void save(own, own ? validation.global : undefined)}
              />
              {!validation.own ? (
                <p className="text-muted-foreground py-3 text-[13px]" data-slot="project-validation-global">
                  {t("The global settings that apply, read only.")}{" "}
                  <Link to={settingsHref("validation")} className="text-foreground underline underline-offset-2">
                    {t("Change them in the global settings")}
                  </Link>
                </p>
              ) : null}
              {validation.fields.map((field) => (
                <KindRow
                  key={field.kind}
                  field={field}
                  checked={validation.values[field.kind]}
                  // Read only while the project follows the file: what is shown is the
                  // file's, and is changed there.
                  disabled={!validation.own || saving}
                  onChange={(on) => void save(true, { ...validation.values, [field.kind]: on })}
                />
              ))}
            </div>
          </CardContent>
        </Card>
        <PlanCard key={JSON.stringify(settings.plan)} plan={settings.plan} saving={saving} onSave={savePlan} />
        <NotesCard project={project} />
        <VaultCard
          key={`vault:${JSON.stringify(settings.vault.entries)}`}
          vault={settings.vault}
          saving={saving}
          onSave={saveVault}
        />
        <BrowserCard browser={settings.browser} saving={saving} onSave={saveBrowser} onChanged={read} />
        <GuardsCard guards={settings.guards} />
      </Group>
      <Group name="automations">
        <Card data-card="project-ideas" className="gap-0 py-0">
          <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
            <CardTitle className="text-base">{t("Ideas on a schedule")}</CardTitle>
            <CardDescription className="text-[13px] leading-relaxed">
              {t(
                "Ponos can look for ideas for this project on its own, at the times set in the Ideas page's Settings. The button on this page works whatever is set here."
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-4 sm:px-6">
            <Row
              id="project-ideas-scheduled"
              label={t("Find ideas for this project on the schedule")}
              line={
                ideas.schedule === "off"
                  ? t("No schedule is set: only the button finds ideas.")
                  : ideas.own
                    ? t("This project's own choice, whatever the general settings say.")
                    : t("Follows the general settings.")
              }
              checked={ideas.enabled}
              disabled={saving}
              onChange={(enabled) => void saveIdeas(enabled)}
            />
          </CardContent>
        </Card>
        <DiagnosticCard
          project={item}
          access={
            <DiagnosticAccess
              key={JSON.stringify(settings.diagnostic)}
              diagnostic={settings.diagnostic}
              saving={saving}
              onSave={saveDiagnostic}
            />
          }
        />
      </Group>
    </>
  )
}

/* « Plan d'abord » by itself: the tickets of this project that start with a
 * plan and a yes — those at or above a priority, those of some sub-types —
 * without anybody ticking the box. Typed and saved with its button, as the
 * setup below; an empty priority and no sub-type tick nothing. */
function PlanCard({
  plan,
  saving,
  onSave,
}: {
  plan: ProjectSettings["plan"]
  saving: boolean
  onSave: (plan: { priority: number | null; subtypes: string[] }) => Promise<void>
}) {
  const t = useT()
  const offered = useBoard().subtypes ?? []
  const [priority, setPriority] = React.useState(plan.priority === null ? "" : String(plan.priority))
  const [chosen, setChosen] = React.useState<string[]>(plan.subtypes)
  const typed = priority.trim()
  const score = typed === "" ? null : Number(typed)
  const valid = score === null || (Number.isInteger(score) && score >= 0 && score <= 100)
  const changed =
    score !== plan.priority || chosen.length !== plan.subtypes.length || chosen.some((key) => !plan.subtypes.includes(key))
  const toggle = (key: string) =>
    setChosen((now) => (now.includes(key) ? now.filter((one) => one !== key) : [...now, key]))
  return (
    <Card data-card="project-plan" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Plan first")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "The tickets ticked « Plan d'abord » start with a session that only plans, and their code waits for your yes. Tick it here for this project's tickets on their first run, from a priority or for some sub-types."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <form
          className="flex flex-col gap-3 py-2"
          data-field="project-plan"
          onSubmit={(event) => {
            event.preventDefault()
            if (changed && valid) void onSave({ priority: score, subtypes: chosen })
          }}
        >
          <div>
            <Label htmlFor="project-plan-priority" className="leading-snug font-semibold">
              {t("From a priority of")}
            </Label>
            <p className="text-muted-foreground mt-1 text-[13px] leading-snug">
              {t("A score from 0 to 100. Empty: no priority plans first.")}
            </p>
            <Input
              id="project-plan-priority"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={1}
              className="mt-2.5 w-28"
              placeholder="75"
              aria-invalid={!valid || undefined}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            />
          </div>
          <div>
            <p className="text-sm leading-snug font-semibold">{t("Or of these sub-types")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("Or of these sub-types")}>
              {offered.map((subtype) => (
                <Button
                  key={subtype.key}
                  type="button"
                  size="xs"
                  variant={chosen.includes(subtype.key) ? "default" : "outline"}
                  className="rounded-full"
                  aria-pressed={chosen.includes(subtype.key)}
                  onClick={() => toggle(subtype.key)}
                >
                  {subtype.label}
                </Button>
              ))}
            </div>
          </div>
          {!plan.column ? (
            <p className="text-muted-foreground text-[13px]" data-slot="project-plan-column">
              <Rich text={t("This board has no « Plan d'abord » box to tick by hand: `ponos init` adds it.")} />
            </p>
          ) : null}
          <div>
            <Button type="submit" variant="outline" disabled={!changed || !valid || saving}>
              {t("Save")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

/* The project's setup: the command run in each fresh worktree before its
 * session, typed and saved with its button. Empty, the repository's own
 * `.ponos/setup.sh` runs if it has one. */
/* What this project's sessions may not do, checked before each tool, and what
 * was refused lately. Read only: the rules are written in `config.toml`
 * (`[guards]`) and in the repository's `.ponos.toml`, which a ticket reviews
 * like any other file. */
function GuardsCard({ guards }: { guards: ProjectSettings["guards"] }) {
  const t = useT()
  const { rules, blocks } = guards
  const lists: [string, string[]][] = [
    [t("Read only"), rules.read_only],
    [t("Forbidden"), rules.forbidden],
    [t("Forbidden commands"), rules.commands],
  ]
  const git: [string, boolean][] = [
    [t("Push to the default branch"), rules.push_default],
    [t("Force push"), rules.force_push],
    [t("Branch deletion"), rules.delete_branch],
  ]
  return (
    <Card data-card="project-guards" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Guards")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {guards.own
            ? t(
                "Refused before the tool runs, with the reason given to the agent. The file's rules and this repository's own (.ponos.toml)."
              )
            : t(
                "Refused before the tool runs, with the reason given to the agent. The file's rules; add this repository's own in its .ponos.toml."
              )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-5 pb-4 text-[13px] sm:px-6">
        {lists.map(([label, values]) => (
          <div key={label} data-guard-list={label}>
            <div className="font-semibold">{label}</div>
            {values.length ? (
              <ul className="mt-1 font-mono text-[12px]">
                {values.map((value) => (
                  <li key={value}>{value}</li>
                ))}
              </ul>
            ) : (
              <div className="text-muted-foreground">{t("None.")}</div>
            )}
          </div>
        ))}
        <ul data-guard-git>
          {git.map(([label, forbidden]) => (
            <li key={label}>
              {label} — {forbidden ? t("refused") : t("allowed")}
            </li>
          ))}
        </ul>
        <div data-guard-blocks>
          <div className="font-semibold">{t("Latest refusals")}</div>
          {blocks.length ? (
            <ul className="mt-1 flex flex-col gap-1">
              {blocks.map((block) => (
                <li key={`${block.ticket}:${block.at}:${block.text}`}>
                  <span className="font-medium">{block.title || block.ticket}</span>
                  <span className="text-muted-foreground"> · {block.at.slice(0, 16).replace("T", " ")}</span>
                  <div className="font-mono text-[12px] break-words">{block.text}</div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-muted-foreground">{t("Nothing refused yet.")}</div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

const toLines = (entries: Record<string, string>) =>
  Object.entries(entries)
    .map(([variable, item]) => (variable === item ? variable : `${variable} = ${item}`))
    .join("\n")

const fromLines = (text: string) => {
  const entries: Record<string, string> = {}
  for (const line of text.split("\n")) {
    const [variable, ...rest] = line.split("=")
    const name = variable.trim()
    if (!name) continue
    entries[name] = rest.join("=").trim() || name
  }
  return entries
}

function VaultCard({
  vault,
  saving,
  onSave,
}: {
  vault: ProjectSettings["vault"]
  saving: boolean
  onSave: (entries: Record<string, string>) => Promise<void>
}) {
  const t = useT()
  const [text, setText] = React.useState(toLines(vault.entries))
  const changed = text.trim() !== toLines(vault.entries).trim()
  return (
    <Card data-card="project-vault" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Vault keys")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "The environment variables this project's sessions are given, and the vault item each is read from. Never the values: only where to read them."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <form
          className="py-2"
          data-field="project-vault-entries"
          onSubmit={(event) => {
            event.preventDefault()
            if (changed) void onSave(fromLines(text))
          }}
        >
          <Label htmlFor="project-vault-entries" className="leading-snug font-semibold">
            {t("Keys")}
          </Label>
          <p className="text-muted-foreground mt-1 text-[13px] leading-snug">
            <Rich
              text={t(
                "One per line: `NPM_TOKEN = hermez/npm`, or `NPM_TOKEN` alone to read it under its own name."
              )}
            />
          </p>
          <Textarea
            id="project-vault-entries"
            className="mt-2.5 font-mono text-[13px]"
            rows={4}
            autoComplete="off"
            spellCheck={false}
            placeholder="NPM_TOKEN = hermez/npm"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" variant="outline" className="mt-2.5" disabled={!changed || saving}>
            {t("Save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

/* The prefix of the project's public ids: `PON` for `PON-142`. The tickets already
 * numbered keep theirs; the next ones take the new prefix. « Sans projet » has one
 * for everybody, which is shown and not changed. */
export function PrefixCard({
  prefix,
  saving,
  onSave,
}: {
  prefix: ProjectSettings["prefix"]
  saving: boolean
  onSave: (value: string) => Promise<void>
}) {
  const t = useT()
  const [value, setValue] = React.useState(prefix.value)
  const changed = value.trim().toUpperCase() !== prefix.value
  return (
    <Card data-card="project-prefix" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Ticket id prefix")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "The public id of a ticket is this prefix and a number that follows, like PON-142. The tickets already numbered keep their ids; the next ones take the new prefix."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <form
          className="py-2"
          data-field="project-prefix-value"
          onSubmit={(event) => {
            event.preventDefault()
            if (changed && !prefix.fixed) void onSave(value.trim().toUpperCase())
          }}
        >
          <Label htmlFor="project-prefix-value" className="leading-snug font-semibold">
            {t("Prefix")}
          </Label>
          <p className="text-muted-foreground mt-1 text-[13px] leading-snug">
            {prefix.fixed
              ? t("The tickets without a project share one prefix, which is not changed.")
              : t("Two to six capitals or digits, a letter first, and not another project's.")}
          </p>
          <div className="mt-2.5 flex gap-2">
            <Input
              id="project-prefix-value"
              className="max-w-40 font-mono text-[13px] uppercase"
              autoComplete="off"
              spellCheck={false}
              maxLength={6}
              readOnly={prefix.fixed}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!changed || saving || prefix.fixed}>
              {t("Save")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function SetupCard({
  setup,
  saving,
  onSave,
}: {
  setup: string
  saving: boolean
  onSave: (command: string) => Promise<void>
}) {
  const t = useT()
  const [command, setCommand] = React.useState(setup)
  const changed = command.trim() !== setup
  return (
    <Card data-card="project-setup" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Worktree setup")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "Run in each fresh worktree before the session starts, so that it finds its dependencies installed. A command that fails blocks the ticket, without starting a session."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <form
          className="py-2"
          data-field="project-setup-command"
          onSubmit={(event) => {
            event.preventDefault()
            if (changed) void onSave(command.trim())
          }}
        >
          <Label htmlFor="project-setup-command" className="leading-snug font-semibold">
            {t("Setup command")}
          </Label>
          <p className="text-muted-foreground mt-1 text-[13px] leading-snug">
            <Rich
              text={t(
                "Run from the root of the worktree, e.g. `npm ci`. Empty: the repository's `.ponos/setup.sh`, if it has one."
              )}
            />
          </p>
          <div className="mt-2.5 flex gap-2">
            <Input
              id="project-setup-command"
              className="font-mono text-[13px]"
              autoComplete="off"
              spellCheck={false}
              placeholder="npm ci"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!changed || saving}>
              {t("Save")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

/* The project's preview: what starts it, where it answers and which pages are photographed,
 * before and after each code ticket. Emptying the command turns it off. */
function PreviewCard({
  preview,
  saving,
  onSave,
}: {
  preview: ProjectSettings["preview"]
  saving: boolean
  onSave: (preview: { command: string; url: string; pages: string[] }) => Promise<void>
}) {
  const t = useT()
  const [command, setCommand] = React.useState(preview.command)
  const [url, setUrl] = React.useState(preview.url)
  const [pages, setPages] = React.useState(preview.pages.join(", "))
  const listed = pages
    .split(",")
    .map((page) => page.trim())
    .filter(Boolean)
  const changed =
    command.trim() !== preview.command || url.trim() !== preview.url || listed.join(",") !== preview.pages.join(",")
  const on = Boolean(preview.command && preview.url)
  return (
    <Card data-card="project-preview" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Before and after captures")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "After the commits of a code ticket, the project is started on the base and on the branch and each page is photographed; the pictures join the pull request and the ticket. Nothing starts while the command is empty."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        {preview.chrome ? null : (
          <p className="text-destructive pb-2 text-[13px]">{t("No Chrome is installed here: nothing can be photographed.")}</p>
        )}
        <form
          className="space-y-3 py-2"
          data-field="project-preview"
          onSubmit={(event) => {
            event.preventDefault()
            if (changed) void onSave({ command: command.trim(), url: url.trim(), pages: listed })
          }}
        >
          <div>
            <Label htmlFor="project-preview-command" className="leading-snug font-semibold">
              {t("Preview command")}
            </Label>
            <Input
              id="project-preview-command"
              className="mt-1.5 font-mono text-[13px]"
              autoComplete="off"
              spellCheck={false}
              placeholder="npm run dev"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="project-preview-url" className="leading-snug font-semibold">
              {t("Preview address")}
            </Label>
            <Input
              id="project-preview-url"
              className="mt-1.5 font-mono text-[13px]"
              autoComplete="off"
              spellCheck={false}
              placeholder="http://127.0.0.1:5173"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="project-preview-pages" className="leading-snug font-semibold">
              {t("Pages")}
            </Label>
            <div className="mt-1.5 flex gap-2">
              <Input
                id="project-preview-pages"
                className="font-mono text-[13px]"
                autoComplete="off"
                spellCheck={false}
                placeholder="/, /settings"
                value={pages}
                onChange={(event) => setPages(event.target.value)}
              />
              <Button type="submit" variant="outline" disabled={!changed || saving}>
                {t("Save")}
              </Button>
            </div>
            <p className="text-muted-foreground mt-1 text-[13px]">
              {on ? t("Active.") : t("Off: set a command and an address.")}
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

/* The project's local CI: whether it runs before its pull requests — greyed,
 * with the reason, while Docker does not answer here — and what runs it. The
 * switch saves as it is flipped; the command, which is typed, with its button. */
function LocalCiCard({
  localCi,
  saving,
  onSave,
}: {
  localCi: ProjectSettings["local_ci"]
  saving: boolean
  onSave: (enabled: boolean, command: string) => Promise<void>
}) {
  const t = useT()
  const [command, setCommand] = React.useState(localCi.command)
  const changed = command.trim() !== localCi.command
  return (
    <Card data-card="project-local-ci" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Local CI before pull request")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t(
            "The project's CI runs on this machine, in Docker, once the session has committed; a red one goes back to the session to be fixed before anything is pushed. The CI on GitHub still runs."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <p className="pt-1 pb-2 text-[13px]" data-slot="docker-state">
          <span className={localCi.docker ? "font-semibold text-success" : "font-semibold"}>
            {localCi.docker ? t("Docker detected") : t("Docker missing")}
          </span>{" "}
          <span className="text-muted-foreground">
            {localCi.unavailable ? t(localCi.unavailable) : t("The local CI can be turned on.")}
          </span>
        </p>
        <div className="divide-y">
          <Row
            id="project-local-ci"
            label={t("Run the local CI before the pull request")}
            line={
              localCi.own
                ? t("This project's own choice, against the global setting.")
                : t("Follows the global setting, in Code and repositories.")
            }
            checked={localCi.enabled}
            // Greyed while Docker is missing — but one left on can still be turned off.
            disabled={saving || (!localCi.docker && !localCi.enabled)}
            onChange={(enabled) => void onSave(enabled, localCi.command)}
          />
          <form
            className="py-4"
            data-field="project-local-ci-command"
            onSubmit={(event) => {
              event.preventDefault()
              if (changed) void onSave(localCi.enabled, command.trim())
            }}
          >
            <Label htmlFor="project-local-ci-command" className="leading-snug font-semibold">
              {t("CI command")}
            </Label>
            <p className="text-muted-foreground mt-1 text-[13px] leading-snug">
              <Rich
                text={t(
                  "Run from the root of the repository, e.g. `make ci`. Empty: the GitHub workflows, through `act` when it is installed."
                )}
              />
            </p>
            <div className="mt-2.5 flex gap-2">
              <Input
                id="project-local-ci-command"
                className="font-mono text-[13px]"
                autoComplete="off"
                spellCheck={false}
                placeholder="make ci"
                value={command}
                onChange={(event) => setCommand(event.target.value)}
              />
              <Button type="submit" variant="outline" disabled={!changed || saving}>
                {t("Save")}
              </Button>
            </div>
          </form>
        </div>
      </CardContent>
    </Card>
  )
}

/* A label in bold, one line under it, the switch on the right: the settings
 * page's own row, for a switch that is not a field of its form. */
function Row({
  id,
  label,
  line,
  help,
  checked,
  disabled,
  onChange,
}: {
  id: string
  label: string
  line: string
  help?: ValidationField
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-4 first:pt-1" data-field={id}>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1">
          <Label htmlFor={id} className="leading-snug font-semibold">
            {label}
          </Label>
          {help ? <MoreHelp field={help} /> : null}
        </div>
        {line ? (
          <p className="text-muted-foreground mt-1 text-[13px] leading-snug">
            <Rich text={line} />
          </p>
        ) : null}
      </div>
      <div className="shrink-0 pt-0.5">
        <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
      </div>
    </div>
  )
}

function KindRow({
  field,
  checked,
  disabled,
  onChange,
}: {
  field: ValidationField
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const t = useT()
  const [line] = splitHelp(t(field.help))
  return (
    <Row
      id={`project-${field.name.replaceAll(".", "-")}`}
      label={t(field.label)}
      line={line}
      help={field}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
    />
  )
}
