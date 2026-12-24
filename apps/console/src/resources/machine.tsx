import * as React from "react"
import { Cpu } from "lucide-react"
import { ActionList } from "react-data-form"
import { createResourceCollection, createViewResource, generateLink } from "react-resource-view"

import { SCOPE } from "@/lib/resource-view"

/* The machine Ponos runs on — its desktop and a shell — as a page of the menu.
 *
 * Declared as a list, as the conversations are, so that the bar names it as it
 * names them; the page itself is drawn by `MachinePage`, from its own
 * endpoint. An admin's page: the guard refuses the rest, and the menu does not
 * offer it to them. */

export const MACHINE = "machine"

/* A page opened now and then, with noVNC and xterm.js behind it: kept out of
 * the first load, which has a budget. */
const MachinePage = React.lazy(() =>
  import("@/components/console/machine-page").then((module) => ({ default: module.MachinePage }))
)

const LazyMachine = () => (
  <React.Suspense fallback={null}>
    <MachinePage />
  </React.Suspense>
)

interface MachineItem {
  "@id": string
  "@type": string
  id: string
}

const refused = async (): Promise<never> => {
  throw new Error("the machine is opened from its page")
}

export const machine = createViewResource<MachineItem>(MACHINE, {
  name: "Machine",
  path: "/api/machine",
  icon: Cpu,
  permissions: ["list"],
  repository: {
    getItem: refused,
    // Asked for as every list is when its view opens: an empty one, so the
    // opening leaves no "Fetch Error" in the browser's console.
    getCollection: async () =>
      ({ data: createResourceCollection({ id: "/api/machine", items: [] }) }) as never,
    createItem: refused,
    updateItem: refused,
    removeItem: refused,
  },
  views: {
    list: {
      fullWidth: true,
      components: { view: LazyMachine },
    },
  },
})

/** Where the machine is. */
export const machineHref = () =>
  generateLink({
    scope: SCOPE,
    resourceId: MACHINE,
    resourceAction: ActionList.list,
  })
