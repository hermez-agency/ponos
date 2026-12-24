import * as React from "react"
import { CircleCheck, Clock, RefreshCw } from "lucide-react"

import { ConnectGithub, TokenForm } from "@/components/console/github-page"
import { Command, Explaining, Onward, OtherWays, Said, StepCard } from "@/components/console/setup/bits"
import { useKnown } from "@/components/console/setup/known"
import { Rich } from "@/components/console/text"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { api, why } from "@/lib/api"
import { useFrench, useT } from "@/lib/i18n"
import { explain } from "@/lib/said"
import { settingsFrench } from "@/lib/settings-store"
import type { Summary } from "@/lib/types"

/* -- 4. github -------------------------------------------------------------- */

/** Who the pull requests are opened as, by the way GitHub is reached. */
const OPENED: Record<Summary["github"]["via"], string> = {
  app: "Pull requests are opened as {{account}}, through the GitHub App.",
  token: "Pull requests are opened as {{account}}, with the access token.",
  GH_TOKEN: "Pull requests are opened as {{account}}, with the token in `GH_TOKEN`.",
  gh: "Pull requests are opened as {{account}}.",
}

export function GithubStep({ container, onNext }: { container: boolean; onNext: () => void }) {
  const t = useT()
  const [github, setGithub] = React.useState<Summary["github"] | null>(null)
  const [busy, setBusy] = React.useState(false)
  const { reread } = useKnown()
  // The button and the token's form are the GitHub tab's, and say its words.
  const worded = useFrench(settingsFrench)
  // What GitHub's way back says, when this step is where the trip ends.
  const [arrived] = React.useState(() => new URLSearchParams(window.location.search).get("github"))
  // Ponos's own way in, made here — rather than the `gh` a machine already had.
  const ours = github?.via === "app" || github?.via === "token"
  const account = Boolean(github?.account)

  const check = React.useCallback(async () => {
    setBusy(true)
    try {
      setGithub(await api.github())
    } catch (error) {
      setGithub({ state: "error", account: "", via: "gh", said: why(error), command: "", create_url: "" })
    } finally {
      setBusy(false)
    }
  }, [])

  React.useEffect(() => {
    void check()
  }, [check])

  const again = () => {
    void check()
    reread()
  }

  const recheck = (
    <div>
      <Button type="button" variant="outline" disabled={busy} onClick={again}>
        <RefreshCw />
        {t("Check again")}
      </Button>
    </div>
  )
  const connect = worded && github && !ours ? <ConnectGithub origin="setup" /> : null

  return (
    <StepCard
      title={t("GitHub, for the pull requests")}
      blurb={t("A code ticket comes back as a pull request. Connect GitHub, and choose the repositories Ponos may reach.")}
      later={!account && !(arrived && ours)}
      action={<Onward disabled={!account && !(arrived && ours)} onClick={onNext} />}
    >
      {arrived && arrived !== "request" && ours ? (
        <Alert variant="success" data-testid="github-arrived">
          <CircleCheck />
          <AlertDescription>{t("GitHub is connected.")}</AlertDescription>
        </Alert>
      ) : arrived === "request" && github && github.via !== "app" ? (
        <>
          <Alert data-testid="github-requested">
            <Clock />
            <AlertDescription>
              {t("The installation is waiting for an owner of the organisation to approve it. Check again once it is done, or continue and come back later.")}
            </AlertDescription>
          </Alert>
          {recheck}
        </>
      ) : null}

      {!github ? (
        <p className="text-muted-foreground">{t("Asking gh…")}</p>
      ) : account ? (
        <Said ok text={t(OPENED[github.via], { account: github.account })} />
      ) : ours ? (
        // Connected, and it does not answer: that one is an error.
        <>
          <Said ok={false} text={github.said || t("gh is not signed in.")} />
          {recheck}
        </>
      ) : (
        connect
      )}

      {worded && github && !ours ? (
        <OtherWays data-testid="github-other-ways">
          {/* The machine's `gh` already answers: Ponos's own app is then the other way. */}
          {account ? connect : null}
          <section className="flex flex-col gap-4">
            <h3 className="font-semibold">{t("With an access token")}</h3>
            <TokenForm createUrl={github.create_url} onSaved={again} />
          </section>
          {account ? null : (
            <section className="flex flex-col gap-4">
              <h3 className="font-semibold">{t("With the gh command")}</h3>
              <p className="text-muted-foreground leading-relaxed">
                <Rich
                  text={
                    container
                      ? t("Set `GH_TOKEN` in the service's environment and redeploy — or sign in from its terminal:")
                      : t("In a terminal on this machine:")
                  }
                />
              </p>
              <Command text={github.command || "gh auth login"} />
              <div className="text-muted-foreground text-sm">
                <Explaining note={explain(github.said || "gh is not signed in.")} />
              </div>
              {arrived === "request" ? null : recheck}
            </section>
          )}
        </OtherWays>
      ) : null}
    </StepCard>
  )
}
