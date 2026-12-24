import * as React from "react"

import themeDark from "@/assets/theme-dark.webp"
import themeLight from "@/assets/theme-light.webp"
import { Robot } from "@/components/console/robot"
import { Onward, Said, StepCard } from "@/components/console/setup/bits"
import { Choices } from "@/components/console/setup/choices"
import { useTheme, type Theme } from "@/hooks/use-theme"
import { api, why } from "@/lib/api"
import { LANGUAGES, setLanguage, useLanguage, useT, type Language } from "@/lib/i18n"

/* -- 0. the language and the theme ------------------------------------------ */

/* The board in each theme, as `scripts/shoot-console.mjs` takes it: a picture,
 * because a page is in one theme at a time and cannot draw the other. */
const THEMES: { key: Theme; label: string; picture: string }[] = [
  { key: "light", label: "Light", picture: themeLight },
  { key: "dark", label: "Dark", picture: themeDark },
]

/** The language, first: every step after it is read in it. And the theme,
 * which every step after it is seen in.
 *
 * Both are taken in this browser the moment they are clicked, like the
 * console's own switches. The language is also written to the file, for the
 * reports and the console — at once when somebody is signed in, with the
 * account otherwise; the theme is this browser's alone (`useTheme`).
 *
 * No form: a card clicked is taken at once, there is nothing left to send. */
export function LanguageStep({ claimed, onNext }: { claimed: boolean; onNext: () => void }) {
  const t = useT()
  const language = useLanguage()
  const { theme, setTheme } = useTheme()
  const [problem, setProblem] = React.useState("")

  const choose = async (code: Language) => {
    void setLanguage(code)
    setProblem("")
    if (!claimed) return
    try {
      await api.saveSettings({ settings: { "runner.language": code, "runner.app_language": code } })
    } catch (error) {
      setProblem(why(error))
    }
  }

  return (
    <StepCard
      above={<Robot state="idle" size={88} className="mb-2" />}
      title={t("Language and appearance")}
      blurb={t("Hello, I am Ponos. Choose the language I write in and how the console looks: both can be changed later.")}
      action={<Onward onClick={onNext} />}
    >
      <Choices
        label={t("Language")}
        chosen={language}
        testId="language"
        className="sm:grid-cols-2"
        onChoose={(code) => void choose(code)}
        options={LANGUAGES.map((item) => ({
          key: item.code,
          title: (
            <>
              <span aria-hidden className="text-2xl leading-none">
                {item.flag}
              </span>
              <span lang={item.code}>{item.name}</span>
            </>
          ),
        }))}
      />
      <Said ok={false} text={problem} />
      <Choices
        label={t("Theme")}
        chosen={theme}
        testId="theme"
        className="grid-cols-2"
        onChoose={setTheme}
        options={THEMES.map((item) => ({
          key: item.key,
          title: t(item.label),
          above: <img src={item.picture} alt="" width={640} height={400} className="h-auto w-full rounded-lg border" />,
        }))}
      />
    </StepCard>
  )
}
