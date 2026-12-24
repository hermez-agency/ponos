import * as React from "react"
import { ArrowLeft } from "lucide-react"

import { AccessStep } from "@/components/console/setup/access-step"
import { ChannelsStep } from "@/components/console/setup/channels-step"
import { ContextStep } from "@/components/console/setup/context-step"
import { DemoStep } from "@/components/console/setup/demo-step"
import { Diagnosis as DiagnosisCard, ServiceLog as ServiceLogCard } from "@/components/console/setup/diagnosis"
import { GithubStep } from "@/components/console/setup/github-step"
import { KnownContext, type Known } from "@/components/console/setup/known"
import { LanguageStep } from "@/components/console/setup/language-step"
import { NavContext, type Nav } from "@/components/console/setup/nav"
import { ProjectStep } from "@/components/console/setup/project-step"
import { ProviderStep } from "@/components/console/setup/provider-step"
import { Stepper } from "@/components/console/setup/stepper"
import { SetupSummary as SummaryCard } from "@/components/console/setup/summary"
import { SummaryStep } from "@/components/console/setup/summary-step"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ButtonLink } from "@/components/ui/button"
import { api, why } from "@/lib/api"
import { Worded as WordedIn, useT } from "@/lib/i18n"
import { nextStep, previousStep, stepFrom, stepStates, stepsFor, type StepKey } from "@/lib/setup"
import type { SetupState, Summary } from "@/lib/types"

/* The steps' French, in `setup-french.ts`: fetched when they are drawn in
 * French — the language step can turn it on halfway through — and waited for,
 * so that a step is not drawn in English first. */
const words = () => import("@/lib/setup-french").then((module) => module.SETUP_FRENCH)

const Worded = ({ children }: { children: React.ReactNode }) => <WordedIn words={words}>{children}</WordedIn>

// The Settings page draws these too, and loads them through this module.
export const Diagnosis = () => (
  <Worded>
    <DiagnosisCard />
  </Worded>
)
export const ServiceLog = () => (
  <Worded>
    <ServiceLogCard />
  </Worded>
)
export const SetupSummary = (props: React.ComponentProps<typeof SummaryCard>) => (
  <Worded>
    <SummaryCard {...props} />
  </Worded>
)

/* The first connection, in steps.
 *
 * Drawn instead of the console when the server marks the page `data-setup`
 * (see `main.tsx`): on a console nobody has claimed, to anybody — the bundle is
 * no secret, and what it asks first is the code, the email and the password —
 * and on `/setup` to somebody already in, which is where a console claimed from
 * the environment lands until it has a board.
 *
 * One write per step, each through the endpoint that checks it: a key is tried
 * against its provider before it is written, a board is built the way `ponos
 * init` builds it. Every step after the account can be left for later — the
 * summary at the end says what is missing, and the Settings page says it again.
 */

/** The address carries the step, so a reload — or a link — lands on it. */
function askedStep(): string | null {
  return new URLSearchParams(window.location.search).get("step")
}

function remember(step: StepKey) {
  // `/setup`, whatever the page was opened as: an unclaimed console draws this
  // at any address, and once it is claimed only `/setup` still does.
  const url = new URL("/setup", window.location.href)
  url.searchParams.set("step", step)
  // GitHub's way back is said once, on the step it brought the browser to.
  url.searchParams.delete("github")
  window.history.replaceState(null, "", url)
}

export function SetupApp() {
  return (
    <Worded>
      <Steps />
    </Worded>
  )
}

function Steps() {
  const t = useT()
  const [state, setState] = React.useState<SetupState | null>(null)
  const [failed, setFailed] = React.useState("")
  const [step, setStep] = React.useState<StepKey>("access")
  const [summary, setSummary] = React.useState<Summary | null>(null)
  const [unread, setUnread] = React.useState("")
  const [walked, setWalked] = React.useState(false)

  const reread = React.useCallback(async () => {
    try {
      const read = await api.summary()
      setSummary(read)
      setUnread("")
      return read
    } catch (error) {
      setUnread(why(error))
      return null
    }
  }, [])
  const again = React.useCallback(() => void reread(), [reread])
  const known = React.useMemo<Known>(
    () => ({ summary, failed: unread, reread: again }),
    [summary, unread, again]
  )

  const load = React.useCallback(async () => {
    try {
      const read = await api.setupState()
      if (!read) {
        // Neither unclaimed nor signed in: the door is the server's to draw.
        window.location.assign("/")
        return
      }
      setState(read)
      setStep((current) => (read.claimed && current === "access" ? stepFrom(read, null) : current))
      if (read.claimed) void reread()
    } catch (error) {
      setFailed(why(error))
    }
  }, [reread])

  React.useEffect(() => {
    void api.setupState().then(
      async (read) => {
        if (!read) {
          window.location.assign("/")
          return
        }
        // Claimed, the summary decides where a bare `/setup` opens: on itself
        // when nothing is left to do, rather than on the language again.
        const asked = askedStep()
        const pending = read.claimed ? reread() : null
        const opened = pending && !asked ? await pending : null
        setState(read)
        setStep(stepFrom(read, asked, opened))
      },
      (error) => setFailed(why(error))
    )
  }, [reread])

  React.useEffect(() => {
    document.title = `${t("First connection")} · Ponos`
  }, [t])

  const go = (next: StepKey) => {
    remember(next)
    setWalked(true)
    setStep(next)
    window.scrollTo({ top: 0 })
  }

  if (failed)
    return (
      <Shell>
        <Alert variant="destructive" className="m-4 w-auto self-start sm:m-8">
          <AlertDescription>{failed}</AlertDescription>
        </Alert>
      </Shell>
    )
  if (!state)
    return (
      <Shell>
        <p className="text-muted-foreground p-4 text-base sm:p-8">{t("Reading the configuration…")}</p>
      </Shell>
    )

  const steps = stepsFor(state)
  const before = previousStep(state, step)
  const nav: Nav = {
    step,
    back: before ? () => go(before) : null,
    next: () => go(nextStep(state, step)),
    walked,
  }

  return (
    <KnownContext.Provider value={known}>
      <NavContext.Provider value={nav}>
        <Shell
          back={state.claimed}
          steps={
            <Stepper
              current={step}
              // Before the account there is nothing past it to open.
              reachable={(one) => steps.includes(one) && (state.claimed || one === "language" || one === "access")}
              marks={{
                language: step === "language" && !state.claimed ? undefined : "ok",
                ...(state.claimed ? { access: "ok" } : {}),
                ...(summary ? stepStates(summary) : {}),
              }}
              onStep={go}
            />
          }
        >
          <div className="flex min-w-0 flex-1 flex-col" data-testid={`setup-${step}`}>
            {step === "language" ? (
              <LanguageStep claimed={state.claimed} onNext={nav.next} />
            ) : step === "access" ? (
              <AccessStep
                state={state}
                onClaimed={async () => {
                  await load()
                  go("provider")
                }}
              />
            ) : step === "provider" ? (
              <ProviderStep container={state.container} onNext={nav.next} />
            ) : step === "github" ? (
              <GithubStep container={state.container} onNext={nav.next} />
            ) : step === "project" ? (
              <ProjectStep onNext={nav.next} />
            ) : step === "context" ? (
              <ContextStep onNext={nav.next} />
            ) : step === "channels" ? (
              <ChannelsStep container={state.container} onNext={nav.next} />
            ) : step === "demo" ? (
              <DemoStep onNext={nav.next} onStep={go} />
            ) : (
              <SummaryStep onStep={go} />
            )}
          </div>
        </Shell>
      </NavContext.Provider>
    </KnownContext.Provider>
  )
}

/** The page: the steps at its side — above it on a phone —, and once the
 * console is claimed the way back to it. */
function Shell({
  back = false,
  steps,
  children,
}: {
  back?: boolean
  steps?: React.ReactNode
  children: React.ReactNode
}) {
  const t = useT()
  return (
    <main className="bg-background text-foreground flex min-h-svh flex-col lg:flex-row">
      <div className="flex shrink-0 flex-col gap-2 px-4 pt-4 sm:px-8 lg:sticky lg:top-0 lg:h-svh lg:w-80 lg:gap-6 lg:overflow-y-auto lg:border-r lg:px-5 lg:py-8">
        <div className="flex flex-wrap-reverse items-center justify-between gap-x-4 lg:flex-col lg:flex-nowrap lg:items-start lg:gap-4 lg:px-3">
          <h1 className="text-lg font-semibold lg:order-last lg:text-xl">{t("First connection")}</h1>
          {back ? (
            <ButtonLink
              variant="ghost"
              className="-mx-3 h-11 px-3 text-base"
              render={
                <a href="/">
                  <ArrowLeft />
                  {t("Back to the console")}
                </a>
              }
            />
          ) : null}
        </div>
        {steps}
      </div>
      {children}
    </main>
  )
}
