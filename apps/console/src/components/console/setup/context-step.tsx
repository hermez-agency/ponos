import * as React from "react"
import { ShieldAlert, TriangleAlert } from "lucide-react"

import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { Onward, Said, StepCard } from "@/components/console/setup/bits"
import { useKnown } from "@/components/console/setup/known"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { secretsIn } from "@/lib/secrets"
import { useDraft } from "@/lib/setup-draft"
import {
  answered,
  assemble,
  clash,
  NO_DRAFT,
  QUESTIONS,
  unsaved,
  type ContextDraft,
  type QuestionKey,
} from "@/lib/standing-context"

/* -- 6. the context --------------------------------------------------------- */

/* Four questions, made into the text every ticket is told.
 *
 * The answers are put under headings, shown, and only then saved: no model
 * writes any of it. What is saved **replaces** the whole context (see
 * `context-block.tsx`), so a context that already exists is what this step
 * opens on, the questions are not asked over it, and one that changed while
 * this was being written is shown before anything is sent. */

const ASKED: Record<QuestionKey, { label: string; example: string; heading: string }> = {
  who: {
    label: "Who are you, and what do you do?",
    example: "For example: I run a small web agency, and I write the code myself.",
    heading: "Who I am and what I do",
  },
  tools: {
    label: "Which tools and services do you use?",
    example: "For example: GitHub for the code, Vercel to publish, Figma for the designs.",
    heading: "My tools and services",
  },
  manner: {
    label: "How should Ponos work, and talk to you?",
    example: "For example: in English, briefly, and with tests for every change.",
    heading: "How to work and talk to me",
  },
  never: {
    label: "What must it never do without you?",
    example: "For example: spend money, write to a customer, delete data.",
    heading: "Never without asking me",
  },
}

/** Nothing that looks like a password or a key is written down in this browser. */
const harmless = (draft: ContextDraft) =>
  ![draft.text ?? "", ...Object.values(draft.answers)].some((text) => secretsIn(text).length)

export function ContextStep({ onNext }: { onNext: () => void }) {
  const t = useT()
  const [saved, setSaved] = React.useState<string | null>(null)
  const [editable, setEditable] = React.useState(true)
  const [draft, setDraft, forget] = useDraft<ContextDraft>("context", NO_DRAFT, harmless)
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState("")
  const { reread } = useKnown()

  React.useEffect(() => {
    let live = true
    api.context().then(
      (read) => {
        if (!live) return
        setSaved(read.text)
        setEditable(read.editable)
      },
      (error) => live && setProblem(why(error))
    )
    return () => {
      live = false
    }
  }, [])

  const title = t("What Ponos should know about you")
  const blurb = t("Ponos reads this text before every ticket. The more it knows, the less you have to repeat.")

  if (saved === null || !editable)
    return (
      <StepCard title={title} blurb={blurb} later action={<Onward disabled />}>
        {problem ? (
          <Said ok={false} text={problem} />
        ) : (
          <p className="text-muted-foreground">
            {saved === null ? t("Reading the context…") : t("This board has no context page, so there is nowhere to write.")}
          </p>
        )}
      </StepCard>
    )

  const asking = draft.text === null && !saved.trim()
  const text = draft.text ?? saved
  const headings = Object.fromEntries(QUESTIONS.map((key) => [key, t(ASKED[key].heading)])) as Record<QuestionKey, string>
  const clashing = clash(draft, saved)
  const changed = unsaved(draft, saved)
  // Edited by hand since it was assembled: going back to the questions loses that.
  const reworked = draft.text !== null && draft.text.trim() !== assemble(draft.answers, headings)

  const save = async () => {
    setBusy(true)
    setProblem("")
    try {
      // Read again right before: what is about to be replaced is what was shown.
      const now = (await api.context()).text
      if (clash({ ...draft, base: saved }, now)) {
        setDraft({ ...draft, base: saved })
        setSaved(now)
        return
      }
      await api.saveContext(text.trim())
      forget()
      reread()
      onNext()
    } catch (error) {
      setProblem(why(error))
    } finally {
      setBusy(false)
    }
  }

  const secret = secretsIn(asking ? Object.values(draft.answers).join("\n") : text).length > 0
  const caution = (
    <Alert variant={secret ? "destructive" : "default"} role={secret ? "alert" : "note"}>
      <ShieldAlert />
      <AlertDescription>
        {secret
          ? t("This looks like a password or a key. Take it out: every ticket would read it. The vault is made for that.")
          : t("No password and no key here: every ticket reads this text.")}
      </AlertDescription>
    </Alert>
  )

  if (asking)
    return (
      <StepCard
        title={title}
        blurb={blurb}
        later
        action={
          <Onward
            disabled={!answered(draft.answers)}
            onClick={() => {
              setDraft({ ...draft, text: assemble(draft.answers, headings), base: saved })
              window.scrollTo({ top: 0 })
            }}
          />
        }
      >
        {QUESTIONS.map((key) => (
          <div key={key} className="flex flex-col gap-2">
            <Label htmlFor={`context-${key}`}>{t(ASKED[key].label)}</Label>
            <p id={`context-${key}-example`} className="text-muted-foreground text-sm leading-relaxed">
              {t(ASKED[key].example)}
            </p>
            <Textarea
              id={`context-${key}`}
              aria-describedby={`context-${key}-example`}
              className="min-h-24"
              value={draft.answers[key]}
              onChange={(event) =>
                setDraft({ ...draft, answers: { ...draft.answers, [key]: event.target.value } })
              }
            />
          </div>
        ))}
        {caution}
      </StepCard>
    )

  const again = () => {
    setDraft({ ...draft, text: null, base: "" })
    window.scrollTo({ top: 0 })
  }

  return (
    <StepCard
      title={title}
      blurb={blurb}
      later={changed}
      action={
        <Onward
          disabled={busy || clashing || !text.trim()}
          onClick={() => (changed ? void save() : onNext())}
        >
          {busy ? t("Saving…") : changed ? t("Save") : t("Continue")}
        </Onward>
      }
    >
      {clashing ? (
        <Alert variant="destructive" data-testid="context-clash">
          <TriangleAlert />
          <AlertDescription className="gap-4">
            <span>
              {t("A context was saved elsewhere while you were writing this one. Here is what it says; saving yours would replace it.")}
            </span>
            <pre
              tabIndex={0}
              className="bg-background text-foreground max-h-64 w-full overflow-auto rounded-lg border p-4 font-mono text-sm whitespace-pre-wrap"
            >
              {saved}
            </pre>
            <span className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(NO_DRAFT)
                  forget()
                }}
              >
                {t("Keep the saved one")}
              </Button>
              <Button type="button" variant="outline" onClick={() => setDraft({ ...draft, base: saved })}>
                {t("Replace it with mine")}
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="context-text">{t("The text Ponos will read")}</Label>
        <p id="context-text-hint" className="text-muted-foreground text-sm leading-relaxed">
          {saved.trim()
            ? t("This context already exists. What you change here replaces it once you save.")
            : t("Made from your answers. Change anything you like before saving it.")}{" "}
          {t("The Context page of the console lets you change it at any time.")}
        </p>
        <Textarea
          id="context-text"
          aria-describedby="context-text-hint"
          className="min-h-80 leading-relaxed"
          value={text}
          onChange={(event) =>
            setDraft({ ...draft, text: event.target.value, base: draft.text === null ? saved : draft.base })
          }
        />
      </div>
      {!saved.trim() ? (
        <div>
          {reworked ? (
            <ConfirmDialog
              title={t("Go back to the questions?")}
              description={t("The text will be made again from your answers: what you changed in it by hand is lost.")}
              confirm={t("Back to the questions")}
              focusCancel
              onConfirm={again}
              trigger={
                <Button type="button" variant="outline">
                  {t("Back to the questions")}
                </Button>
              }
            />
          ) : (
            <Button type="button" variant="outline" onClick={again}>
              {t("Back to the questions")}
            </Button>
          )}
        </div>
      ) : null}
      {caution}
      <Said ok={false} text={problem} />
    </StepCard>
  )
}
