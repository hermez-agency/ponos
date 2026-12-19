import { CopyIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { copy } from "@/lib/copy"
import { useT } from "@/lib/i18n"
import { Where, type ProjectItem } from "@/resources/projects"

import { Chip } from "./ticket-bits"

/* What a project is, rather than what it decides: its id and where this
 * machine keeps it.
 *
 * Both sat in the page's header and over its tickets, read once in a while —
 * the id to paste into a command or a ticket, the path to open a terminal in —
 * and, in the meantime, pushing the tickets off the first screen. They are the
 * first card of the project's settings now, each with its copy button. */

export function ProjectInfoCard({ project }: { project: ProjectItem }) {
  const t = useT()
  const id = project.id.replace(/-/g, "")
  return (
    <Card data-card="project-info" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-2 sm:px-6">
        <CardTitle className="text-base">{t("Project information")}</CardTitle>
        <CardDescription className="text-[13px] leading-relaxed">
          {t("Its id on the board, and where this machine keeps its repository.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 sm:px-6">
        <dl className="divide-y text-sm">
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-4">
            <dt className="text-muted-foreground w-32 shrink-0 text-[13px]">{t("Id")}</dt>
            <dd data-slot="project-id" className="flex min-w-0 items-center gap-1">
              <span className="font-mono text-xs break-all" title={id}>
                #{id.slice(-8)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => void copy(id, id)}
                title={t("Copy the full id")}
                aria-label={t("Copy the full id")}
              >
                <CopyIcon />
              </Button>
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-4">
            <dt className="text-muted-foreground w-32 shrink-0 text-[13px] first-letter:uppercase">{t("on this machine")}</dt>
            <dd data-slot="project-where" className="flex min-w-0 flex-wrap items-center gap-2">
              <Where path={project.where} kind={project.kind} />
              {project.configured ? <Chip>{t("path set in the configuration")}</Chip> : null}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
