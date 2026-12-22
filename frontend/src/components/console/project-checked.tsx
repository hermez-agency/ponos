import * as React from "react"

import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import type { ProjectCheck } from "@/lib/types"

/* What a repository and a folder turn out to be, said as they are typed: in
 * the "New project" window (`project-form.tsx`) and in the « Code » card of a
 * project's settings (`project-identity.tsx`), in the same words. */

/** Where a repository is said to be: on GitHub, or in a folder of this machine. */
export type Source = "github" | "folder"

/** What the server says of a repository and a folder, asked a moment after the last key. */
export function useChecked(repository: string, path: string, wanted: boolean): ProjectCheck | null {
  const [checked, setChecked] = React.useState<ProjectCheck | null>(null)
  React.useEffect(() => {
    if (!wanted || (!repository.trim() && !path.trim())) {
      setChecked(null)
      return
    }
    let alive = true
    const timer = window.setTimeout(() => {
      api
        .checkProject(repository, path)
        .then((said) => alive && setChecked(said))
        .catch(() => alive && setChecked(null))
    }, 400)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [repository, path, wanted])
  return checked
}

/** What the server said of what was typed, in a line: where the clone is, or why it will not do. */
export function Checked({ checked, source }: { checked: ProjectCheck | null; source: Source }) {
  if (!checked) return null
  if (source === "github") {
    if (checked.repository_error) return <span className="text-destructive">{checked.repository_error}</span>
    if (!checked.repository) return null
    return (
      <span className="flex flex-col gap-0.5">
        <span className="font-mono">{checked.repository}</span>
        <span>
          {checked.cloned
            ? t("Already cloned on this machine, at {{path}}.", { path: checked.cloned })
            : t("Not cloned on this machine yet: it will be at the first ticket.")}
        </span>
      </span>
    )
  }
  if (checked.path_error) return <span className="text-destructive">{checked.path_error}</span>
  if (!checked.path) return null
  return checked.origin
    ? t("A git repository, whose origin is {{origin}}.", { origin: checked.origin })
    : t("A git repository, with no origin remote.")
}
