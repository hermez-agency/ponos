import * as React from "react"
import { ActionList } from "react-data-form"
import { Link, ViewResourceContextProvider } from "react-resource-view"

import { useT } from "@/lib/i18n"
import { usePhone } from "@/lib/phone"
import { pickedLayout } from "@/lib/picked-layout"
import { carrying, layoutOf } from "@/lib/resource-view"
import { TICKETS, projectTickets, ticketsHeld } from "@/resources/tickets"
import { newProjectHref, type ProjectItem } from "@/resources/projects"

/* The first tab of a project: its tickets, as the dashboard draws them.
 *
 * The list is the dashboard's own, declared once (see `projectTickets`) and
 * kept to the tickets that name this project — a ticket carries its project's
 * name, which is also how the cards count them. It opens on the layout the
 * dashboard was last worked in, and remembers the one picked here for it.
 *
 * A ticket made here is made *for* the project: the page's id is the default
 * of the form's project field. The list draws no "New ticket" of its own: the
 * project's header has it, the dashboard's dialog prefilled the same way
 * (`NewTicket`), and two of them on one screen were one too many — so the
 * list's toolbar, its search and its filters, sit right under the tabs.
 *
 * A project the configuration alone names has no "New ticket" at all, and says
 * why over the list rather than leaving a button missing: a ticket points at a
 * page. The way out is its page, made with the name and the path the
 * configuration already gives it — the line of `config.toml` then is that
 * page's path.
 *
 * Its head is its own, not the package's: the name of the list and its
 * display, apart from the projects' (see `project-board.tsx`).
 */

/** A quota already reached: what hides the list's own "New ticket". */
const ONE_BUTTON = { get: () => ({ current: 1, max: 1 }) }

export function ProjectTickets({ project }: { project: ProjectItem }) {
  const t = useT()
  const phone = usePhone()
  // On a phone the list is what is read at a glance: the board's columns are a
  // swipe from the title of the ticket running now. A layout somebody picked
  // is kept over that default, here and at every width.
  const layout = pickedLayout(TICKETS) ?? (phone ? "table" : layoutOf(TICKETS))
  const data = React.useMemo(() => ticketsHeld({ project: project.name }), [project.name])
  return (
    <section
      data-slot="project-ticket-list"
      aria-label={t("Project tickets")}
      className="flex min-w-0 flex-col gap-3"
      // The rules that keep a phone's list to its title and status (`index.css`).
      data-phone-list={phone ? "" : undefined}
    >
      {project.source === "config" ? (
        <p data-slot="project-no-page" className="text-muted-foreground text-sm">
          {t("This project has no page: create it to attach tickets to it.")}{" "}
          <Link
            to={carrying(newProjectHref(), { name: project.name, path: project.configured ?? "" })}
            className="underline underline-offset-2"
          >
            {t("Create its page")}
          </Link>
        </p>
      ) : null}
      <ViewResourceContextProvider
        // The filter is read once, as the context is born: a rename is a new list.
        key={`${project.id}:${project.name}`}
        resource={projectTickets}
        resourceAction={ActionList.list}
        filter={{ project: project.name }}
        data={data}
        defaultData={{ project: project.id }}
        viewVariantId={layout}
        // The header's "New ticket" is the one: the list's button is hidden.
        quota={ONE_BUTTON}
      />
    </section>
  )
}
