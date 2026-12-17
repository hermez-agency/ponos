import {
  FolderPlusIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  RepeatIcon,
  SquarePlusIcon,
  StethoscopeIcon,
  type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { useT } from "@/lib/i18n"
import { SUGGESTIONS, blankIn, runs } from "@/lib/suggestions"

/* Under the welcome of an empty conversation, the ways in (`lib/suggestions.ts`).
 * A command says the line it runs, in the bar's mono face, so the next time it
 * can be typed. */

const ICONS: Record<string, LucideIcon> = {
  "Create a project": FolderPlusIcon,
  "Create a task": SquarePlusIcon,
  "Create a recurring task": RepeatIcon,
  "See the board's status": LayoutDashboardIcon,
  "List the ready tickets": ListChecksIcon,
  "Run a diagnostic": StethoscopeIcon,
}

export function Suggestions({
  onFill,
  onRun,
}: {
  /** A sentence to finish, and where its caret goes. */
  onFill: (words: string, selection: [number, number]) => void
  /** A `>` command, to run now. */
  onRun: (line: string) => void
}) {
  const t = useT()
  return (
    <ul data-slot="suggestions" aria-label={t("Suggestions")} className="flex flex-wrap gap-2">
      {SUGGESTIONS.map(({ label, line }) => {
        const Icon = ICONS[label]
        const command = runs(line)
        return (
          <li key={label}>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              data-suggestion={command ? "command" : "sentence"}
              onClick={() => {
                if (command) return onRun(line)
                const words = t(line)
                onFill(words, blankIn(words))
              }}
            >
              {Icon ? <Icon /> : null}
              {t(label)}
              {command ? <span className="text-muted-foreground font-mono text-xs">{line}</span> : null}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
