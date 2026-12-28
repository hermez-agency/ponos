import * as React from "react"

import { Onward, Said, StepCard } from "@/components/console/setup/bits"
import { useKnown } from "@/components/console/setup/known"
import { ProviderChoices } from "@/components/console/setup/provider-choices"
import { CliLogin, KeyForm, type Login } from "@/components/console/setup/provider-forms"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { useDraft } from "@/lib/setup-draft"
import type { Provider } from "@/lib/types"

/* -- 2. the provider -------------------------------------------------------- */

/* The choice itself is no form: a card clicked opens what goes with it, and the
 * key, which is typed, is one (`KeyForm`). */

export function ProviderStep({ container, onNext }: { container: boolean; onNext: () => void }) {
  const t = useT()
  // A card clicked and not saved yet; without one, what the file already says.
  const [picked, setPicked, forgetPicked] = useDraft<Provider | null>("provider", null)
  const [key, setKey] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  // Each answer is about one provider: another card clicked meanwhile does not show it.
  const [said, setSaid] = React.useState<{ of: Provider; ok: boolean; text: string } | null>(null)
  // The provider that keeps answering, when the CLI was asked for and nobody is signed in to it.
  const [kept, setKept] = React.useState("")
  // What `claude` answered last: installed or not, and the commands that follow.
  const [login, setLogin] = React.useState<Login | null>(null)
  const { summary, reread } = useKnown()

  const written = summary?.provider.stated ? summary.provider.provider : null
  const chosen = picked ?? written
  const holds = chosen !== null && chosen === written && summary?.provider.state === "ok"
  const answer = said?.of === chosen ? said : null

  // Asked on its own when the CLI is chosen, the summary is not read again: it
  // asked `claude` the same question. A click may follow a sign-in, and does.
  const checkLogin = async (again = true) => {
    setBusy(true)
    try {
      const read = await api.claudeLogin()
      setLogin(read)
      setSaid({
        of: "cli",
        ok: read.ok,
        text: read.ok ? t("Claude Code is signed in as {{who}}.", { who: read.said }) : read.said,
      })
      if (again) reread()
    } catch (error) {
      setSaid({ of: "cli", ok: false, text: why(error) })
    } finally {
      setBusy(false)
    }
  }

  React.useEffect(() => {
    // The CLI is asked at once: installed? signed in? — not at the summary.
    if (chosen === "cli") void checkLogin(false)
    // Once per choice: a new `checkLogin` each render is no reason to look again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen])

  /** On: saved and tried first when it is not yet, and only past it when it answers. */
  const go = async () => {
    if (!chosen || busy) return
    if (holds && !key.trim()) {
      onNext()
      return
    }
    setBusy(true)
    setSaid(null)
    setKept("")
    try {
      const saved = await api.saveProvider({ provider: chosen, key: key.trim() })
      if (saved.command)
        setLogin({ installed: saved.installed ?? true, install: saved.install ?? "", command: saved.command })
      if (saved.ok) forgetPicked()
      reread()
      if (saved.ok) onNext()
      else {
        setSaid({ of: chosen, ok: false, text: saved.said })
        setKept(saved.kept ?? "")
      }
    } catch (error) {
      setSaid({ of: chosen, ok: false, text: why(error) })
    } finally {
      setBusy(false)
    }
  }

  const choose = (choice: Provider) => {
    setPicked(choice)
    setSaid(null)
    setKept("")
    setKey("")
  }

  return (
    <StepCard
      title={t("Who answers the sessions")}
      blurb={t("It decides who bills the work, and which models your tickets can use. You can change it later in the settings.")}
      later={!holds}
      action={
        <Onward disabled={!chosen || busy} onClick={() => void go()}>
          {busy ? t("Checking…") : t("Continue")}
        </Onward>
      }
    >
      <ProviderChoices chosen={chosen} onChoose={choose} />
      {answer ? <Said ok={answer.ok} text={answer.text} /> : null}
      {kept && !answer?.ok ? (
        <p className="text-base font-medium" data-testid="provider-kept">
          {t("The sessions stay on {{provider}}, which works, until Claude Code is signed in. Sign in, then continue.", {
            provider: kept,
          })}
        </p>
      ) : null}
      {chosen === "cli" ? (
        <CliLogin
          container={container}
          login={login}
          signed={Boolean(answer?.ok)}
          busy={busy}
          onCheck={() => void checkLogin()}
          onKey={() => choose("api_key")}
        />
      ) : chosen ? (
        <KeyForm chosen={chosen} value={key} onType={setKey} onSave={() => void go()} />
      ) : null}
    </StepCard>
  )
}
