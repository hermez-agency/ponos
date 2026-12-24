import { RefreshCw } from "lucide-react"

import { Command, Field, OtherWays } from "@/components/console/setup/bits"
import { Rich } from "@/components/console/text"
import { Button } from "@/components/ui/button"
import { useT } from "@/lib/i18n"

/** What `claude` answered last: installed or not, and the commands that follow. */
export interface Login {
  installed: boolean
  install: string
  command: string
}

/** The CLI, chosen: how to install it or sign it in, here or in the container. */
export function CliLogin({
  container,
  login,
  signed,
  busy,
  onCheck,
  onKey,
}: {
  container: boolean
  login: Login | null
  signed: boolean
  busy: boolean
  onCheck: () => void
  onKey: () => void
}) {
  const t = useT()
  // Signed in, there is nothing to type — and until it has answered, nothing is known.
  if (signed || !login) return null
  return (
    <div className="flex flex-col gap-4" data-testid="provider-cli-login">
      <p className="leading-relaxed">
        <Rich
          text={
            login.installed
              ? container
                ? t(
                    "Open a terminal in the container — Dokploy's Terminal tab on the service, or `docker compose exec ponos bash` — and sign in there. The sign-in is kept in the `~/.claude` volume."
                  )
                : t("In a terminal on this machine, sign Claude Code in:")
              : container
                ? t(
                    "Claude Code is not installed in the container. In its terminal — Dokploy's Terminal tab on the service, or `docker compose exec ponos bash` — install it, then sign it in:"
                  )
                : t("Claude Code is not installed on this machine. In a terminal, install it, then sign it in:")
          }
        />
      </p>
      {login.installed ? null : <Command text={login.install} />}
      <Command text={login.command || "claude auth login"} />
      <div>
        <Button type="button" variant="outline" disabled={busy} onClick={onCheck}>
          <RefreshCw />
          {t("Check again")}
        </Button>
      </div>
      <p className="text-muted-foreground leading-relaxed">
        {t("Rather not install the CLI? An API key needs nothing on this machine.")}{" "}
        <button
          type="button"
          className="text-foreground inline-flex min-h-11 items-center underline underline-offset-2"
          onClick={onKey}
        >
          {t("Use an Anthropic API key")}
        </button>
      </p>
    </div>
  )
}

/** A key, chosen: Anthropic's or OpenRouter's, checked against its provider before it is written. */
export function KeyForm({
  chosen,
  value,
  onType,
  onSave,
}: {
  chosen: "api_key" | "openrouter"
  value: string
  onType: (value: string) => void
  onSave: () => void
}) {
  const t = useT()
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <Field
        id="provider-key"
        label={chosen === "api_key" ? t("Anthropic API key") : t("OpenRouter key")}
        type="password"
        placeholder={chosen === "api_key" ? "sk-ant-…" : "sk-or-…"}
        value={value}
        onChange={(event) => onType(event.target.value)}
        hint={t("It is tried before it is saved.")}
      />
      <OtherWays>
        <p className="text-muted-foreground leading-relaxed">
          {t(
            "Left empty, the key already in the configuration — or in the container's environment — is the one checked."
          )}
        </p>
      </OtherWays>
    </form>
  )
}
