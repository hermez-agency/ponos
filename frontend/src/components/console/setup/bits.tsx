import * as React from "react"
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleAlert, CircleCheck, Copy, Terminal } from "lucide-react"

import { useNav } from "@/components/console/setup/nav"
import { Rich } from "@/components/console/text"
import { explain, type Explained } from "@/lib/said"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { copy } from "@/lib/copy"
import { useT } from "@/lib/i18n"
import { NEEDS } from "@/lib/setup"
import type { Provisioned } from "@/lib/types"
import { cn } from "@/lib/utils"

/* The room every step is given: fields and buttons a thumb can press (44 px),
 * text at 16 px. Said once, on what is around the content, because the GitHub
 * step borrows its forms from the settings, where they are drawn smaller. The
 * margin is the footer's height: what the keyboard reaches is not under it. */
const ROOM =
  "text-base [&_[data-slot=button]]:min-h-11 [&_[data-slot=button]]:min-w-11 [&_[data-slot=button]]:px-4 [&_[data-slot=button]]:text-base " +
  "[&_[data-slot=input]]:h-11 [&_[data-slot=input]]:text-base [&_[data-slot=textarea]]:text-base [&_[data-slot=label]]:text-base " +
  "[&_[data-slot=alert]]:text-base [&_[data-slot=alert-description]]:text-base " +
  "[&_:is(a,button,input,textarea,summary)]:scroll-mb-28"

/** One step: a question, one sentence about it, the fields — and the three
 * ways out, always at the same place: back on the left, on on the right, and
 * "Later" beside it, quiet, for what can wait. */
export function StepCard({
  title,
  blurb,
  above,
  children,
  action,
  later = false,
  onSubmit,
}: {
  title: string
  blurb: string
  /** What is drawn over the title: the robot, on the first step and the last. */
  above?: React.ReactNode
  children: React.ReactNode
  /** The step's one main action. */
  action: React.ReactNode
  /** Can it be left for later — because it is not done yet. */
  later?: boolean
  /** The step is one form, and its main action submits it. */
  onSubmit?: (event: React.FormEvent) => void
}) {
  const t = useT()
  const nav = useNav()
  const heading = React.useRef<HTMLHeadingElement>(null)
  const { walked } = nav
  React.useEffect(() => {
    // Read out where somebody just arrived; a page opened here is left alone.
    if (walked) heading.current?.focus({ preventScroll: true })
    // Once, as the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const need = NEEDS[nav.step]
  const inside = (
    <>
      <div className={cn("mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 pt-8 pb-12 sm:px-8 lg:pt-16", ROOM)}>
        <header className="flex flex-col gap-3">
          {above}
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-[1.75rem] leading-tight font-bold tracking-[-0.03em] text-balance outline-none sm:text-4xl"
          >
            {title}
          </h2>
          <p className="text-muted-foreground text-base leading-relaxed text-pretty sm:text-lg">
            <Rich text={blurb} />
          </p>
          {need ? (
            <p className="text-sm font-medium" data-testid="setup-need">
              {t(need)}
            </p>
          ) : null}
        </header>
        {children}
      </div>
      <footer className="bg-background sticky bottom-0 z-10 border-t">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2 px-4 py-4 sm:px-8">
          {nav.back ? (
            <Button type="button" variant="ghost" className={cn(WAY, "-ml-3 px-3")} onClick={nav.back}>
              <ArrowLeft />
              {t("Back")}
            </Button>
          ) : null}
          <span className="ml-auto" />
          {later ? (
            <Button type="button" variant="ghost" className={cn(WAY, "text-muted-foreground px-3")} onClick={nav.next}>
              {t("Later")}
            </Button>
          ) : null}
          {action}
        </div>
      </footer>
    </>
  )
  return onSubmit ? (
    <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col">
      {inside}
    </form>
  ) : (
    <div className="flex flex-1 flex-col">{inside}</div>
  )
}

/** The size of the footer's buttons. */
export const WAY = "h-11 text-base"

/** The main action of a step: on, once there is something to go on with. */
export function Onward({
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "asChild" | "size" | "variant">) {
  const t = useT()
  return (
    <Button type="button" {...props} className={cn(WAY, "px-5")}>
      {children ?? t("Continue")}
      <ArrowRight />
    </Button>
  )
}

/** What only somebody at ease in a terminal needs, folded. */
export function OtherWays({ children, ...props }: { children: React.ReactNode } & React.ComponentProps<"details">) {
  const t = useT()
  return (
    <details className="group border-t pt-2" {...props}>
      <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-base font-medium outline-none focus-visible:ring-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        {t("Other ways to do it")}
      </summary>
      <div className="flex flex-col gap-8 pt-4">{children}</div>
    </details>
  )
}

export function Field({
  id,
  label,
  hint,
  ...props
}: { id: string; label: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...props}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm leading-relaxed">
          <Rich text={hint} />
        </p>
      ) : null}
    </div>
  )
}

/** A sentence that went well or did not, said where the gesture was made. */
export function Said({ ok, text }: { ok: boolean; text: string }) {
  if (!text) return null
  return (
    <Alert variant={ok ? "success" : "destructive"} role="status">
      {ok ? <CircleCheck /> : <CircleAlert />}
      <AlertDescription>
        {ok ? <Rich text={text} /> : <Explaining note={explain(text)} />}
      </AlertDescription>
    </Alert>
  )
}

/** What the server said, in the page's language — its technical words behind a "Details". */
export function Explaining({ note }: { note: Explained }) {
  const t = useT()
  const said = Object.keys(note.params).length ? t(note.key, note.params) : t(note.key)
  return (
    <>
      <Rich text={said} />
      {note.detail ? (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer">{t("Details")}</summary>
          <code className="font-mono break-all whitespace-pre-wrap">{note.detail}</code>
        </details>
      ) : null}
    </>
  )
}

/** A command to type somewhere else, with the button that copies it. */
export function Command({ text }: { text: string }) {
  const t = useT()
  const [copied, setCopied] = React.useState(false)
  return (
    <div className="bg-muted flex items-center gap-2 rounded-lg border px-3 py-2">
      <Terminal className="text-muted-foreground size-4 shrink-0" />
      <code className="min-w-0 flex-1 font-mono text-base break-all">{text}</code>
      <Button
        type="button"
        size="xs"
        variant="ghost"
        onClick={() => {
          void copy(text).then(setCopied)
        }}
        aria-label={t("Copy")}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  )
}

/** What a step that built something did, one line each. */
export function Report({ done }: { done: Provisioned | null }) {
  if (!done) return null
  return (
    <>
      {done.steps.length ? (
        <ul className="text-muted-foreground list-disc pl-5 text-sm leading-relaxed">
          {done.steps.map(([verb, what], index) => (
            <li key={index}>
              <span className="text-success font-medium">{verb}</span> {what}
            </li>
          ))}
        </ul>
      ) : null}
      {done.problem ? <Said ok={false} text={done.problem} /> : null}
    </>
  )
}
