import { Choices } from "@/components/console/setup/choices"
import { useT } from "@/lib/i18n"
import type { Provider } from "@/lib/types"

const CHOICES: { key: Provider; title: string; body: string }[] = [
  {
    key: "cli",
    title: "Claude Code CLI",
    body: "Your Claude subscription. The only one that can use your browser, and that waits when your credits run out.",
  },
  {
    key: "api_key",
    title: "Anthropic API key",
    body: "A key from console.anthropic.com, billed by the token. Nothing to install.",
  },
  {
    key: "openrouter",
    title: "OpenRouter",
    body: "One key for the models of every provider, billed by OpenRouter.",
  },
]

/** The three ways to answer the sessions, one under the other, one of them chosen. */
export function ProviderChoices({ chosen, onChoose }: { chosen: Provider | null; onChoose: (key: Provider) => void }) {
  const t = useT()
  return (
    <Choices
      label={t("Claude provider")}
      chosen={chosen}
      testId="provider"
      onChoose={onChoose}
      options={CHOICES.map((choice) => ({ key: choice.key, title: t(choice.title), body: t(choice.body) }))}
    />
  )
}
