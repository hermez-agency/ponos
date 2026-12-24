import * as React from "react"

import { Field, Onward, OtherWays, Report, Said, StepCard } from "@/components/console/setup/bits"
import { useKnown } from "@/components/console/setup/known"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { useDraft } from "@/lib/setup-draft"
import type { ChannelsProvisioned } from "@/lib/types"

/* -- 6. channels ------------------------------------------------------------ */

export function ChannelsStep({ container, onNext }: { container: boolean; onNext: () => void }) {
  const t = useT()
  // The tokens are never written down in the browser; where to write is no secret.
  const [tokens, setTokens] = React.useState({ telegram_token: "", slack_token: "" })
  const [places, setPlaces, forgetPlaces] = useDraft("channels", { telegram_chat: "", slack_channel: "" })
  const [busy, setBusy] = React.useState(false)
  const [done, setDone] = React.useState<ChannelsProvisioned | null>(null)
  const [problem, setProblem] = React.useState("")
  const { summary, reread } = useKnown()
  const setToken = (key: keyof typeof tokens) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setTokens({ ...tokens, [key]: event.target.value })
  const setPlace = (key: keyof typeof places) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setPlaces({ ...places, [key]: event.target.value })
  const typed = { ...tokens, ...places }
  const pending = Object.values(typed).some((value) => value.trim())
  const active = summary?.channels.active ?? []

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!pending) {
      onNext()
      return
    }
    setBusy(true)
    setProblem("")
    try {
      const answer = await api.saveChannels(typed)
      setDone(answer)
      if (!answer.problem) {
        setTokens({ telegram_token: "", slack_token: "" })
        setPlaces({ telegram_chat: "", slack_channel: "" })
        forgetPlaces()
      }
      reread()
      if (!answer.problem && answer.channels.every((channel) => channel.ok)) onNext()
    } catch (error) {
      setProblem(why(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <StepCard
        onSubmit={(event) => void save(event)}
        title={t("Being told, and answering")}
        blurb={
          container
            ? t(
                "On a server, this is the only way to hear that a ticket is waiting for you. Answer in the chat, and the ticket carries on."
              )
            : t("A blocked ticket asks you its question on your phone. Answer in the chat, and it carries on.")
        }
        later={!active.length || pending}
        action={
          <Onward type="submit" disabled={busy || (!pending && !active.length)}>
            {busy ? t("Checking…") : t("Continue")}
          </Onward>
        }
      >
        {active.length ? (
          <Said
            ok
            text={t("Already connected: {{names}}", {
              names: active.map((one) => one[0].toUpperCase() + one.slice(1)).join(", "),
            })}
          />
        ) : null}
        <fieldset className="flex flex-col gap-6">
          <legend className="mb-4 text-lg font-semibold">Telegram</legend>
          <Field
            id="telegram-token"
            label={t("Bot token")}
            type="password"
            value={typed.telegram_token}
            onChange={setToken("telegram_token")}
            hint={t(
              "@BotFather → `/newbot`, then say anything to your new bot: the chat id is read back from it."
            )}
          />
        </fieldset>
        <fieldset className="flex flex-col gap-6">
          <legend className="mb-4 text-lg font-semibold">Slack</legend>
          <Field
            id="slack-token"
            label={t("Slack bot token")}
            type="password"
            placeholder="xoxb-…"
            value={typed.slack_token}
            onChange={setToken("slack_token")}
          />
          <Field
            id="slack-channel"
            label={t("Slack channel ID")}
            value={typed.slack_channel}
            onChange={setPlace("slack_channel")}
            hint={t("Then `/invite @your-bot` in the channel — the step everyone forgets.")}
          />
        </fieldset>
        <OtherWays>
          <Field
            id="telegram-chat"
            label={t("Telegram chat id")}
            value={typed.telegram_chat}
            onChange={setPlace("telegram_chat")}
            hint={t("Found on its own — leave it empty unless you know it.")}
          />
        </OtherWays>
        <Report done={done} />
        {done?.channels.map((channel) => (
          <Said key={channel.name} ok={channel.ok} text={`${channel.name} — ${channel.said}`} />
        ))}
        <Said ok={false} text={problem} />
    </StepCard>
  )
}
