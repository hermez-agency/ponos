import * as React from "react"
import { ModelList as List, ModelPicker as Picker, type ModelGroup, type ModelOption } from "@ponos/chat"
import { Link } from "react-resource-view"
import { toast } from "sonner"

import { api, why } from "@/lib/api"
import { t as translate, useT } from "@/lib/i18n"
import { closeTalk } from "@/lib/talk"
import type { ChatModels } from "@/lib/types"

import { ConsoleChat } from "./chat-kit"

/* The model a session runs on, chosen from the session itself.
 *
 * Two lists, and the second is only there when OpenRouter has a key: the Claude
 * models Claude Code names by family, and every model OpenRouter sells, searched
 * by name. The models the sessions last ran on come first, so the five you use
 * are not a scroll through four hundred. Without a key the picker says so and
 * leads to the setting, rather than hiding a list the person may not know exists.
 *
 * The choice belongs to the session and takes effect on the next message — the
 * one being answered keeps the model it started on. */

/** A model as the picker writes it: Claude's family capitalised, a slug as it is. */
export const modelName = (id: string, known?: ChatModels): string =>
  known?.claude.find((item) => item.id === id)?.name ??
  known?.openrouter.models.find((item) => item.id === id)?.name ??
  id

/** What the catalogue says of a model, read when a list is opened — not before:
 * it is a request to OpenRouter, and most pages are never going to show it. */
export function useModels(open: boolean) {
  const [models, setModels] = React.useState<ChatModels | null>(null)
  const [reading, setReading] = React.useState(false)
  React.useEffect(() => {
    if (!open) return
    setReading(true)
    api
      .chatModels()
      .then(setModels)
      .catch((error) => toast.error(why(error)))
      .finally(() => setReading(false))
  }, [open])
  return { models, reading }
}

/** A price per million tokens, as short as it reads: `$3 / $15`. */
export const priced = (input?: number | null, output?: number | null): string => {
  if (input == null || output == null) return ""
  const dollars = (value: number) => `$${Number(value.toFixed(value < 1 ? 3 : 2))}`
  return `${dollars(input)} / ${dollars(output)}`
}

/** What the list is made of, wherever it is drawn. `empty` is the line that
 * stands for "no model of its own", for the places where that is an answer. */
interface Listed {
  models: ChatModels | null
  empty: string
  settingsTo: string
  onSettings: () => void
  /** Values the board already holds, which no list above names: still choosable. */
  extra?: string[]
}

function useListed({ models, empty, settingsTo, onSettings, extra = [] }: Listed) {
  const t = useT()
  const claude = models?.claude ?? []
  const router = models?.openrouter
  const known = models ?? undefined
  const named = new Set([...claude.map((item) => item.id), ...(router?.models ?? []).map((item) => item.id)])

  // The price and the tools are OpenRouter's to say: a Claude model has neither.
  const option = (id: string): ModelOption => {
    const listed = router?.models.find((item) => item.id === id)
    const price = priced(listed?.input, listed?.output)
    return {
      id,
      name: modelName(id, known),
      detail: price
        ? { text: t("{{price}} per million tokens", { price }), title: t("Dollars per million tokens, read / written") }
        : undefined,
      warning:
        listed?.tools === false
          ? { text: t("no tools"), title: t("Cannot use tools, which Claude Code needs to work") }
          : undefined,
    }
  }

  const groups: ModelGroup[] = [
    { key: "recent", heading: t("Recently used"), models: (models?.recent ?? []).map(option) },
    { key: "claude", heading: "Claude", models: [{ id: "", name: empty }, ...claude] },
    {
      key: "board",
      heading: t("On the board"),
      models: extra.filter((id) => id && !named.has(id)).map((id) => ({ id, name: id })),
    },
    {
      key: "openrouter",
      heading: "OpenRouter",
      models: router?.configured ? router.models.map((item) => option(item.id)) : [],
    },
  ]

  const footer = (
    <>
      {router && !router.configured ? (
        <p className="text-muted-foreground border-t px-3 py-2 text-xs leading-relaxed">
          {t("Only the Claude models, until OpenRouter is configured.")}{" "}
          <Link to={settingsTo} className="text-foreground underline underline-offset-2" onClick={onSettings}>
            {t("Set up OpenRouter")}
          </Link>
        </p>
      ) : null}
      {router?.error ? (
        <p role="alert" className="text-destructive border-t px-3 py-2 text-xs">
          {router.error}
        </p>
      ) : null}
    </>
  )
  return { groups, footer }
}

/** The picker's list, shared by every place that chooses a model — the chat's,
 * a new ticket's, a recurrence's, a blocked ticket's. */
export function ModelList({
  model,
  reading,
  pick,
  ...listed
}: Listed & {
  model: string
  reading: boolean
  pick: (id: string) => void
}) {
  return (
    <ConsoleChat>
      <List value={model} reading={reading} onPick={pick} {...useListed(listed)} />
    </ConsoleChat>
  )
}

/** Whether a model cannot use tools, which Claude Code cannot work without. */
const toolless = (id: string, models?: ChatModels): boolean =>
  models?.openrouter.models.find((item) => item.id === id)?.tools === false

/** Said once, on the choice: a model that cannot use tools does not fail at once, it fails mid-ticket. */
export const warnToolless = (id: string, models: ChatModels | null) => {
  if (toolless(id, models ?? undefined)) {
    toast.warning(translate("This model cannot use tools, which Claude Code needs to work: the ticket will probably fail."))
  }
}

export function ModelPicker({
  chat,
  model,
  className,
  onChosen,
  settingsTo,
}: {
  /** The conversation the model is chosen for. */
  chat: string
  /** What the next turn runs on, as the server resolved it. */
  model: string
  className?: string
  onChosen?: () => void
  /** Where the OpenRouter key is set, for the line that leads there. */
  settingsTo: string
}) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  const { models, reading } = useModels(open)

  const pick = async (id: string) => {
    setOpen(false)
    if (id === model) return
    try {
      await api.setChatModel(chat, id)
      warnToolless(id, models)
      onChosen?.()
    } catch (error) {
      toast.error(why(error))
    }
  }

  const label = model ? modelName(model, models ?? undefined) : t("Default model")

  const listed = useListed({
    models,
    empty: t("Default model"),
    settingsTo,
    onSettings: () => {
      setOpen(false)
      closeTalk()
    },
  })

  return (
    <ConsoleChat>
      <Picker
        label={label}
        open={open}
        onOpenChange={setOpen}
        className={className}
        value={model}
        reading={reading}
        onPick={(id) => void pick(id)}
        {...listed}
      />
    </ConsoleChat>
  )
}
