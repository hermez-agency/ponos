import * as React from "react"
import { ArrowRight } from "lucide-react"

import { Robot } from "@/components/console/robot"
import { StepCard, WAY } from "@/components/console/setup/bits"
import { Diagnosis } from "@/components/console/setup/diagnosis"
import { useKnown } from "@/components/console/setup/known"
import { TITLES } from "@/components/console/setup/stepper"
import { SetupSummary } from "@/components/console/setup/summary"
import { ButtonLink } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { ready, type StepKey } from "@/lib/setup"
import { cn } from "@/lib/utils"

/* -- 9. the summary --------------------------------------------------------- */

/* Read, not filled in: no form. */

export function SummaryStep({ onStep }: { onStep: (step: StepKey) => void }) {
  const t = useT()
  const { summary } = useKnown()
  // Reaching the summary is going through the steps: the bare address of the
  // console stops leading here (see `setup.pending`).
  React.useEffect(() => {
    void api.setupDone().catch(() => undefined)
  }, [])
  const works = summary ? ready(summary) : null
  return (
    <StepCard
      above={<Robot state={works ? "success" : works === null ? "thinking" : "idle"} size={88} className="mb-2" />}
      title={works ? t("Ponos is ready") : works === null ? t("One last look") : t("Ponos is almost ready")}
      blurb={
        works
          ? t("Write a ticket, move it to Ready: Ponos does the rest, and tells you when it is your turn.")
          : works === null
            ? t("Ponos is checking what it needs to work.")
            : t("Your tickets cannot run yet: something below is still missing. You can finish now, or come back here from the settings.")
      }
      action={
        <ButtonLink
          className={cn(WAY, "px-5")}
          render={
            <a href="/?view=console/tickets/list">
              {t("Open the board")}
              <ArrowRight />
            </a>
          }
        />
      }
    >
      <SetupSummary
        change={(row) =>
          row.step === "summary" ? (
            <a className="inline-flex min-h-11 items-center" href={`/?view=console/settings/read/config/${row.section}`}>
              {t("Settings")}
            </a>
          ) : (
            <button type="button" className="min-h-11 text-right" onClick={() => onStep(row.step)}>
              {t(TITLES[row.step])}
            </button>
          )
        }
      />
      <Diagnosis />
    </StepCard>
  )
}
