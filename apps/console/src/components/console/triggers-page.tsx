import * as React from "react"
import { CopyIcon, KeyRound, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { api, why } from "@/lib/api"
import { copy } from "@/lib/copy"
import { Worded, useT } from "@/lib/i18n"
import { settingsFrench } from "@/lib/settings-store"
import type { Trigger, Triggers } from "@/lib/types"

import { Held, HeldForm, area, choice, line } from "./held-form"
import { Listed, listing, reread } from "./listed"

/* The settings' Triggers page: the keys a tool calls to open a ticket.
 *
 * A key is said once, when it is made — the server keeps its digest and
 * nothing else (`triggers.py`) — so the address it forms is shown in the card
 * that follows the creation and in no list after it.
 */

const triggers = listing<Trigger, Triggers>("triggers", {
  name: "Keys",
  path: "/api/triggers",
  icon: KeyRound,
  read: api.triggers,
  rows: (answer) => answer.hooks,
})

type Draft = {
  name: string
  preset: string
  project: string
  status: string
  priority: string
  per_hour: string
  title: string
  brief: string
}

const EMPTY: Draft = {
  name: "",
  preset: "sentry",
  project: "",
  status: "draft",
  priority: "50",
  per_hour: "10",
  title: "",
  brief: "",
}

const SELECT = choice({ className: "w-full" })
const NUMBER = line({ inputMode: "numeric" })

const FIELDS = {
  name: { label: "Name", controller: line({ placeholder: "Sentry — shop" }) },
  preset: { label: "Tool", controller: SELECT },
  project: { label: "Project", controller: SELECT },
  status: { label: "Arrives as", controller: SELECT },
  priority: { label: "Priority (0–100)", controller: NUMBER },
  per_hour: { label: "Tickets an hour, at most", controller: NUMBER },
  title: { label: "Title template", controller: line() },
  brief: { label: "Brief template", controller: area({ rows: 6 }) },
}

function Created({ address, name, onDone }: { address: string; name: string; onDone: () => void }) {
  const t = useT()
  return (
    <Alert data-testid="trigger-created">
      <AlertDescription className="flex flex-col gap-2">
        <span className="font-medium">{t("“{{name}}” is ready. Paste this address into the tool — it is shown once.", { name })}</span>
        <div className="bg-muted flex items-center gap-2 rounded-md border py-1 pr-1 pl-3">
          <code className="min-w-0 flex-1 overflow-x-auto py-1.5 font-mono text-xs" data-testid="trigger-address">
            {address}
          </code>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => void copy(address, t("the address"))} aria-label={t("Copy the address")}>
            <CopyIcon />
          </Button>
        </div>
        <span className="text-muted-foreground">
          {t("From outside this machine, replace the start of the address by the one the tool can reach: the public address, or the Tailscale Funnel one.")}
        </span>
        <div>
          <Button size="xs" variant="outline" onClick={onDone}>
            {t("Done")}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}

function Form({ read, onCreated }: { read: Triggers; onCreated: (key: string, name: string) => void }) {
  const t = useT()
  const [problem, setProblem] = React.useState("")

  return (
    <Card data-card="trigger-new" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-3 sm:px-6">
        <CardTitle className="text-base">{t("New trigger")}</CardTitle>
        <CardDescription className="text-[13px]">
          {t("Templates take their values from the JSON received: {{title}}, {{url}}. {{either}} takes the first one that is filled in.", {
            title: "{{event.title}}",
            url: "{{event.url}}",
            either: "{{event.a | event.b}}",
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-5 sm:px-6">
        <HeldForm<Draft>
          className="flex flex-col gap-3"
          inputs={FIELDS}
          data={{ ...EMPTY, project: read.projects[0]?.id ?? "" }}
          onSubmit={async (draft, held) => {
            setProblem("")
            try {
              const made = await api.createTrigger(draft)
              onCreated(made.key, made.hook.name)
              held.set({ ...EMPTY, project: draft.project })
            } catch (error) {
              setProblem(why(error))
            }
          }}
        >
          {({ data: draft, busy }) => {
            const preset = read.presets.find((item) => item.key === draft.preset)
            return (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Held name="name" />
                  <Held name="preset" valueOptions={read.presets.map((item) => ({ value: item.key, label: item.name }))} />
                  <Held name="project" valueOptions={read.projects.map((item) => ({ value: item.id, label: item.name }))} />
                  <Held
                    name="status"
                    valueOptions={[
                      { value: "draft", label: t("Draft") },
                      { value: "ready", label: t("Ready") },
                    ]}
                  />
                  <Held name="priority" />
                  <Held name="per_hour" />
                </div>
                {draft.status === "ready" ? (
                  <Alert>
                    <AlertDescription>
                      {t("A Ready ticket starts a session at once, on text anybody could have sent to the tool. Keep Draft unless you trust the source.")}
                    </AlertDescription>
                  </Alert>
                ) : null}
                <Held name="title" placeholder={preset?.title} />
                <Held name="brief" placeholder={preset?.brief} />
                {problem ? (
                  <Alert variant="destructive">
                    <AlertDescription>{problem}</AlertDescription>
                  </Alert>
                ) : null}
                <div>
                  <Button type="submit" size="sm" disabled={busy || !draft.name.trim() || !draft.project}>
                    {t("Create the trigger")}
                  </Button>
                </div>
              </>
            )
          }}
        </HeldForm>
      </CardContent>
    </Card>
  )
}

function Row({ hook, onRevoke }: { hook: Trigger; onRevoke: () => void }) {
  const t = useT()
  return (
    <li data-trigger={hook.id} data-revoked={hook.revoked} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <span className="min-w-0">
        <span className="block truncate font-medium">{hook.name}</span>
        <span className="text-muted-foreground block truncate text-xs">
          {hook.project_name} · {hook.status === "ready" ? t("Ready") : t("Draft")} ·{" "}
          {t("{{count}} tickets", { count: String(hook.count) })}
          {hook.last_at ? ` · ${hook.last_at.replace("T", " ").slice(0, 16)}` : ""}
        </span>
      </span>
      {hook.revoked ? (
        <Badge variant="outline">{t("Revoked")}</Badge>
      ) : (
        <Button size="xs" variant="outline" onClick={onRevoke} aria-label={`${t("Revoke")} ${hook.name}`}>
          <Trash2 />
          {t("Revoke")}
        </Button>
      )}
    </li>
  )
}

export const TriggersPage = () => (
  <Worded words={settingsFrench}>
    <TriggersTab />
  </Worded>
)

function TriggersTab() {
  const t = useT()
  // What the form offers — the tools, the projects — comes with the keys.
  const [offered, setOffered] = React.useState<Triggers | null>(null)
  const [failed, setFailed] = React.useState("")
  const [created, setCreated] = React.useState<{ key: string; name: string } | null>(null)

  const revoke = (hook: Trigger) => {
    api.revokeTrigger(hook.id).then(
      () => reread(triggers),
      (error) => setFailed(why(error))
    )
  }

  return (
    <div className="flex max-w-[720px] min-w-0 flex-col gap-5" data-page="triggers">
      <Card data-card="trigger-what" className="gap-0 py-0">
        <CardHeader className="gap-1 px-5 pt-5 pb-3 sm:px-6">
          <CardTitle className="text-base">{t("Incoming triggers")}</CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5 text-sm leading-relaxed sm:px-6">
          {t("A tool — Sentry, GitHub Actions, PagerDuty, anything that posts JSON — calls an address, and a ticket is born. The same event twice makes one ticket; a key makes a limited number an hour; a revoked key answers 404.")}
        </CardContent>
      </Card>
      {failed ? (
        <Alert variant="destructive">
          <AlertDescription>{failed}</AlertDescription>
        </Alert>
      ) : null}
      {created ? (
        <Created
          name={created.name}
          address={`${window.location.origin}/api/hooks/${created.key}`}
          onDone={() => setCreated(null)}
        />
      ) : null}
      {offered ? (
        <Form
          read={offered}
          onCreated={(key, name) => {
            setCreated({ key, name })
            reread(triggers)
          }}
        />
      ) : null}
      <Card data-card="trigger-list" className="gap-0 py-0">
        <CardHeader className="gap-1 px-5 pt-5 pb-3 sm:px-6">
          <CardTitle className="text-base">{t("Keys")}</CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5 text-sm sm:px-6">
          <Listed
            of={triggers}
            waiting={t("Reading the triggers…")}
            onReading={({ answer }) => answer && setOffered(answer)}
            draw={(hooks) =>
              hooks.length ? (
                <ul className="divide-y" data-testid="trigger-list">
                  {hooks.map((hook) => (
                    <Row key={hook.id} hook={hook} onRevoke={() => revoke(hook)} />
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{t("No trigger yet.")}</p>
              )
            }
          />
        </CardContent>
      </Card>
    </div>
  )
}
