import * as React from "react"

import { Held, HeldForm } from "@/components/console/held-form"
import { asked } from "@/components/console/setup/asked"
import { Onward, Said, StepCard } from "@/components/console/setup/bits"
import { api, why } from "@/lib/api"
import { useLanguage, useT } from "@/lib/i18n"
import { accessProblem } from "@/lib/setup"
import { useDraft } from "@/lib/setup-draft"
import type { SetupState } from "@/lib/types"

/* -- 1. access -------------------------------------------------------------- */

const ACCESS = {
  code: asked({
    id: "code",
    label: "Installation code",
    hint: "Printed by the console when it started — in a container, its logs (`docker compose logs ponos`, or the Logs tab in Dokploy). It is asked because this page is reached from outside the machine.",
    placeholder: "XXXX-XXXX",
  }),
  email: asked({ id: "email", label: "Email", type: "email", autoComplete: "username" }),
  password: asked({
    id: "password",
    label: "Password",
    type: "password",
    autoComplete: "new-password",
    hint: "8 characters at the least: behind this console sits a runner that runs code on its machine.",
  }),
  confirm: asked({
    id: "confirm",
    label: "The same password again",
    type: "password",
    autoComplete: "new-password",
  }),
}

type Access = { code: string; email: string; password: string; confirm: string }

export function AccessStep({ state, onClaimed }: { state: SetupState; onClaimed: () => Promise<void> }) {
  const t = useT()
  const language = useLanguage()
  // The one field that is no secret: kept through a reload, the others typed again.
  const [email, setEmail, forgetEmail] = useDraft("email", "")
  const [problem, setProblem] = React.useState("")

  const submit = async (typed: Access) => {
    const refused = accessProblem(typed, state.code)
    if (refused) {
      setProblem(t(refused))
      return
    }
    setProblem("")
    try {
      await api.claim({ ...typed, language })
      forgetEmail()
      await onClaimed()
    } catch (error) {
      setProblem(why(error))
    }
  }

  return (
    <HeldForm<Access>
      inputs={ACCESS}
      data={{ code: "", email, password: "", confirm: "" }}
      onChange={(typed) => typed.email !== email && setEmail(typed.email)}
      onSubmit={submit}
      className="flex flex-1 flex-col"
    >
      {({ busy }) => (
        <StepCard
          title={t("Who opens this console")}
          blurb={t("Choose the email and the password it will ask you for from now on.")}
          action={
            <Onward type="submit" disabled={busy || (state.code && !state.code_drawn)}>
              {busy ? t("Claiming…") : t("Claim the console")}
            </Onward>
          }
        >
          {state.code ? (
            state.code_drawn ? (
              <Held name="code" />
            ) : (
              <Said
                ok={false}
                text={t(
                  "This console is reached from outside its machine and was started without an installation code: restart it, and read the code in its logs."
                )}
              />
            )
          ) : null}
          <Held name="email" />
          <Held name="password" />
          <Held name="confirm" />
          <Said ok={false} text={problem} />
        </StepCard>
      )}
    </HeldForm>
  )
}
