import * as React from "react"
import { Workflow as WorkflowIcon } from "lucide-react"
import { ActionList, SelectInputController, type FormDecoratorPropsInterface, type FormInterface } from "react-data-form"
import {
  createResourceCollection,
  createViewResource,
  generateLinkByResource,
  layout,
} from "react-resource-view"

import { addressWith } from "@/lib/address"
import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import { readOnly } from "@/lib/role"
import type { Workflow, WorkflowRun } from "@/lib/types"
import { projectsOnce } from "@/resources/projects"

/* The workflows — a graph of prompts — and their executions, declared for
 * react-resource-view as the goals are.
 *
 * The graph is the package's `workflowView()` (`workflow-editor.tsx`): the form of a
 * new workflow or of one being changed saves it with the name and the project; an
 * execution shows the same view over the copy it was launched with, each node wearing
 * where it stands (`workflow-run.tsx`). Running it is the daemon's (`workflow-runs.ts`):
 * the page only asks, and reads again when the stream says that it moved.
 */

export const WORKFLOWS = "workflows"
export const WORKFLOW_RUNS = "workflow-runs"

export type WorkflowItem = Workflow & { "@id": string; "@type": string; runs?: unknown }
export type WorkflowRunItem = WorkflowRun & { "@id": string; "@type": string }

export interface WorkflowWrite {
  id?: string
  name?: string
  project?: string
  nodes?: unknown[]
  edges?: unknown[]
}

const item = (workflow: Workflow): WorkflowItem => ({ ...workflow, "@id": `/api/workflows/${workflow.id}`, "@type": WORKFLOWS })

const sent = (patch: WorkflowWrite) => ({
  ...(patch.name === undefined ? {} : { name: patch.name }),
  ...(patch.project === undefined ? {} : { project: patch.project ?? "" }),
  ...(patch.nodes === undefined ? {} : { nodes: patch.nodes }),
  ...(patch.edges === undefined ? {} : { edges: patch.edges }),
})

/** A refusal of the server, thrown again in the page's language. */
const told = <T,>(pending: Promise<T>): Promise<T> =>
  pending.catch(async (error) => {
    // Their words are kept off the first load, with the pages that meet them.
    const { toldWorkflow } = await import("@/lib/workflow-words")
    throw new Error(toldWorkflow(error))
  })

/* The pages, kept out of the first load. */
const views = () => import("@/components/console/workflow-views")
const lazy = (name: "WorkflowCards" | "NoWorkflow" | "WorkflowPage" | "WorkflowForm" | "WorkflowRunPage" | "EditorBar") => {
  const View = React.lazy(() => views().then((module) => ({ default: module[name] as React.ComponentType<object> })))
  return function Lazy(props: object) {
    return (
      <React.Suspense fallback={null}>
        <View {...props} />
      </React.Suspense>
    )
  }
}

/** Which node of the graph is opened, in the address. */
export const OPENED_NODE = "node"

/* The page has one bar, the form's: where it is, its name, its project, « Save » and « Launch »
 * (`workflow-editor.tsx`). The package's header would say the first two again, and its form's column the rest. */
const NoHeader = () => null
const Plain = ({ children }: FormDecoratorPropsInterface) => <>{children}</>

const form: FormInterface = {
  label: {
    submit: "Save",
  },
  components: { formDecorator: Plain, formInputs: lazy("EditorBar") },
  inputs: {
    name: {
      label: "Name",
      required: true,
      get placeholder() {
        return t("Release notes")
      },
      validator: (value: unknown) => {
        if (!String(value ?? "").trim()) throw new Error(t("A workflow needs a name"))
        return value
      },
    },
    project: {
      label: "Project",
      controller: SelectInputController,
      getValueOptions: async () => {
        const every = await projectsOnce()
        return every.projects
          .filter((project) => project.id && !project.shelved)
          .map((project) => ({ value: project.id, label: project.name }))
      },
    },
  },
}

export const workflows = createViewResource<WorkflowItem, WorkflowWrite>(WORKFLOWS, {
  name: "Workflows",
  path: "/api/workflows",
  icon: WorkflowIcon,
  titleField: "name",
  permissions: { export: false, ...readOnly() },
  repository: {
    getCollection: async () => {
      const { workflows: every } = await api.workflows()
      return { data: createResourceCollection({ id: "/api/workflows", items: every.map(item) }) } as never
    },
    getItem: async ({ id }) => ({ data: item(await api.workflow(String(id))) as never }),
    createItem: async (fresh) => ({ data: item(await told(api.createWorkflow(sent(fresh)))) as never }),
    updateItem: async (patch) => ({
      data: item(await told(api.saveWorkflow(String(patch.id ?? ""), sent(patch)))) as never,
    }),
    removeItem: async ({ id }) => {
      await told(api.deleteWorkflow(String(id)))
    },
  },
  views: {
    list: {
      description: "Prompts chained into tickets, each handed the result of the one before.",
      layouts: [layout.cards({ label: "Cards", fullWidth: true, components: { list: lazy("WorkflowCards") } })],
      rowActions: [],
      components: { empty: lazy("NoWorkflow") },
    },
    read: { fullWidth: true, form, components: { view: lazy("WorkflowPage"), navigation: NoHeader } },
    create: {
      title: "New workflow",
      buttonLabel: "New workflow",
      fullWidth: true,
      form,
      components: { view: lazy("WorkflowForm"), navigation: NoHeader },
      // The node being written stays opened on the workflow's own page.
      afterSave: {
        redirect: (saved: WorkflowItem): string => {
          const [path = "", query = ""] = workflowUpdateHref(saved.id).split("?")
          const node = new URLSearchParams(window.location.search).get(OPENED_NODE) ?? ""
          return addressWith(path, query, { [OPENED_NODE]: node })
        },
      },
    },
    update: {
      title: "Edit the workflow",
      buttonLabel: "Edit",
      fullWidth: true,
      form,
      components: { view: lazy("WorkflowForm"), navigation: NoHeader },
    },
    delete: { title: "Delete the workflow", description: "Its executions go with it; the tickets they made stay." },
  },
})

/** The graph has no word for a node stopped under way: drawn as one at work, which the page then corrects. */
const drawnRun = (run: WorkflowRun): WorkflowRunItem => {
  const stopped = run.steps.find(({ status }) => status === "stopped")?.node
  const nodes = run.nodes.map((node) => (node.id === stopped ? { ...node, status: "running" as const } : node))
  return { ...run, nodes, "@id": `/api/workflow-runs/${run.id}`, "@type": WORKFLOW_RUNS }
}

export const workflowRuns = createViewResource<WorkflowRunItem>(WORKFLOW_RUNS, {
  name: "Executions",
  path: "/api/workflow-runs",
  icon: WorkflowIcon,
  titleField: "name",
  permissions: { export: false, create: false, update: false, delete: false },
  repository: {
    getItem: async ({ id }) => ({ data: drawnRun(await api.workflowRun(String(id))) as never }),
  },
  views: { read: { fullWidth: true, components: { view: lazy("WorkflowRunPage"), navigation: NoHeader } } },
})

export const workflowsHref = () => generateLinkByResource({ resource: workflows, resourceAction: ActionList.list })
export const workflowHref = (id: string) => generateLinkByResource({ resource: workflows, resourceAction: ActionList.read, id })
export const workflowUpdateHref = (id: string): string =>
  generateLinkByResource({ resource: workflows, resourceAction: ActionList.update, id })
export const workflowRunHref = (id: string) =>
  generateLinkByResource({ resource: workflowRuns, resourceAction: ActionList.read, id })
