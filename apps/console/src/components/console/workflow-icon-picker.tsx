import * as React from "react"
import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useLanguage, useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import {
  calledIn,
  EMOJI_THEMES,
  emojiIn,
  ICON_THEMES,
  searched,
  type Theme,
} from "@/lib/workflow-icon-words"

import { ICON_SET } from "./workflow-icon-set"

/* The icons and the emojis a node may be given, by theme, found in French or in English whatever the page
 * speaks. Fetched the first time it is opened, with its words (`workflow-icon-field.tsx`). */

type Show = "icons" | "emojis"
const isEmoji = (value: string) => value !== "" && !Object.hasOwn(ICON_SET, value)

const draw = (value: string) => {
  const Drawing = (ICON_SET as Partial<typeof ICON_SET>)[value as keyof typeof ICON_SET]
  return Drawing ? <Drawing aria-hidden="true" className="size-4.5" /> : <span className="text-lg leading-none">{value}</span>
}

function Grid({ themes, value, onChoose }: { themes: readonly Theme[]; value: string; onChoose: (value: string) => void }) {
  const t = useT()
  const language = useLanguage()
  return themes.map(({ title, choices }) => (
    <section key={title} aria-label={t(title)} className="flex flex-col gap-1">
      <h3 className="text-muted-foreground px-1 text-xs font-medium">{t(title)}</h3>
      <div className="grid grid-cols-8 gap-0.5">
        {choices.map((choice) => {
          const [icon, name] = [choice[0], calledIn(choice, language)]
          return (
            <button
              key={icon}
              type="button"
              aria-label={name}
              aria-pressed={icon === value}
              title={name}
              data-icon={icon}
              onClick={() => onChoose(icon)}
              className={cn(
                "hover:bg-muted focus-visible:ring-ring/50 grid aspect-square place-items-center rounded-md outline-none focus-visible:ring-[3px]",
                icon === value && "bg-primary/16 text-primary"
              )}
            >
              {draw(icon)}
            </button>
          )
        })}
      </div>
    </section>
  ))
}

export default function WorkflowIconPicker({ value, onChoose }: { value: string; onChoose: (value: string) => void }) {
  const t = useT()
  const [show, setShow] = React.useState<Show>(isEmoji(value) ? "emojis" : "icons")
  const [query, setQuery] = React.useState("")
  const looking = query.trim() !== ""
  const typed = emojiIn(query)
  // A search looks in both: whoever types « fusée » has no reason to know which of the two holds one.
  const icons = looking || show === "icons" ? searched(ICON_THEMES, query, t) : []
  const emojis = looking || show === "emojis" ? searched(EMOJI_THEMES, query, t) : []
  const first = typed || (icons[0] ?? emojis[0])?.choices[0]?.[0]

  return (
    <div className="flex flex-col gap-3" data-slot="workflow-icon-picker">
      <div className="relative">
        <Search aria-hidden="true" className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !looking || !first) return
            event.preventDefault()
            onChoose(first)
          }}
          aria-label={t("Search an icon")}
          placeholder={t("Search, or paste an emoji")}
          className="pl-9"
        />
      </div>
      {looking ? null : (
        <div className="flex items-center justify-between gap-2">
          <Tabs value={show} onValueChange={(next: Show) => setShow(next)}>
            <TabsList className="h-8">
              <TabsTrigger value="icons">{t("Icons")}</TabsTrigger>
              <TabsTrigger value="emojis">{t("Emojis")}</TabsTrigger>
            </TabsList>
          </Tabs>
          {value ? (
            <Button variant="ghost" size="sm" onClick={() => onChoose("")}>
              {t("Default icon")}
            </Button>
          ) : null}
        </div>
      )}
      <div className="-mx-1 flex h-64 flex-col gap-3 overflow-y-auto px-1">
        {typed ? (
          <Button variant="outline" className="justify-start" onClick={() => onChoose(typed)}>
            <span className="text-lg leading-none">{typed}</span>
            {t("Use this emoji")}
          </Button>
        ) : null}
        <Grid themes={icons} value={value} onChoose={onChoose} />
        <Grid themes={emojis} value={value} onChoose={onChoose} />
        {looking && !first ? <p className="text-muted-foreground m-auto">{t("No icon goes by that name.")}</p> : null}
      </div>
    </div>
  )
}
