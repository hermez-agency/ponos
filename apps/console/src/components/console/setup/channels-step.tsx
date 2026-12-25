import * as React from "react"

import { Held, HeldForm, type Holding } from "@/components/console/held-form"
import { asked } from "@/components/console/setup/asked"
import { Onward, OtherWays, Report, Said, StepCard } from "@/components/console/setup/bits"
import { useKnown } from "@/components/console/setup/known"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { useDraft } from "@/lib/setup-draft"
import type { ChannelsProvisioned } from "@/lib/types"

/* -- 6. channels ------------------------------------------------------------ */

const CHANNELS = {
  telegram_token: asked({
    id: "telegram-token",
    label: "Bot token",
    type: "password",
    hint: "@BotFather → `/newbot`, then say anything to your new bot: the chat id is read back from it.",
  }),
  slack_token: asked({ id: "slack-token", label: "Slack bot token", type: "password", placeholder: "xoxb-…" }),
  slack_channel: asked({
    id: "slack-channel",
    label: "Slack channel ID",
    hint: "Then `/invite @your-bot` in the channel — the step everyone forgets.",
  }),
  telegram_chat: asked({
    id: "telegram-chat",
    label: "Telegram chat id",
    hint: "Found on its own — leave it empty unless you know it.",
  }),
}

type Channels = { telegram_token: string; slack_token: string; telegram_chat: string; slack_channel: string }

const EMPTY: Channels = { telegram_token: "", slack_token: "", telegram_chat: "", slack_channel: "" }

const pending = (typed: Channels) => Object.values(typed).some((value) => value.trim())

export function ChannelsStep({ container, onNext }: { container: boolean; onNext: () => void }) {
  const t = useT()
  // The tokens are never written down in the browser; where to write is no secret.
  const [places, setPlaces, forgetPlaces] = useDraft("channels", { telegram_chat: "", slack_channel: "" })
  const [done, setDone] = React.useState<ChannelsProvisioned | null>(null)
  const [problem, setProblem] = React.useState("")
  const { summary, reread } = useKnown()
  const active = summary?.channels.active ?? []

  const save = async (typed: Channels, held: Holding<Channels>) => {
    if (!pending(typed)) {
      onNext()
      return
    }
    setProblem("")
    try {
      const answer = await api.saveChannels(typed)
      setDone(answer)
      if (!answer.problem) {
        held.set(EMPTY)
        forgetPlaces()
      }
      reread()
      if (!answer.problem && answer.channels.every((channel) => channel.ok)) onNext()
    } catch (error) {
      setProblem(why(error))
    }
  }

  return (
    <HeldForm
      inputs={CHANNELS}
      data={{ ...EMPTY, ...places }}
      onChange={({ telegram_chat, slack_channel }) => setPlaces({ telegram_chat, slack_channel })}
      onSubmit={save}
      className="flex flex-1 flex-col"
    >
      {({ data, busy }) => (
        <StepCard
          title={t("Being told, and answering")}
          blurb={
            container
              ? t(
                  "On a server, this is the only way to hear that a ticket is waiting for you. Answer in the chat, and the ticket carries on."
                )
              : t("A blocked ticket asks you its question on your phone. Answer in the chat, and it carries on.")
          }
          later={!active.length || pending(data)}
          action={
            <Onward type="submit" disabled={busy || (!pending(data) && !active.length)}>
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
            <Held name="telegram_token" />
          </fieldset>
          <fieldset className="flex flex-col gap-6">
            <legend className="mb-4 text-lg font-semibold">Slack</legend>
            <Held name="slack_token" />
            <Held name="slack_channel" />
          </fieldset>
          <OtherWays>
            <Held name="telegram_chat" />
          </OtherWays>
          <Report done={done} />
          {done?.channels.map((channel) => (
            <Said key={channel.name} ok={channel.ok} text={`${channel.name} — ${channel.said}`} />
          ))}
          <Said ok={false} text={problem} />
        </StepCard>
      )}
    </HeldForm>
  )
}
