import * as React from "react"
import { Workflow as Unchosen, type LucideIcon } from "lucide-react"
import type { WorkflowNodeData } from "react-resource-view"

import { effortChoice } from "@/lib/effort"
import { useFrench, useT } from "@/lib/i18n"
import type { Workflow, WorkflowColor, WorkflowIcon } from "@/lib/types"
import { cn } from "@/lib/utils"

import { effortWords } from "./effort-input"
import { ICON_SET } from "./workflow-icon-set"

/* What a node of a workflow looks like: its icon, its colour and the line at its foot, on the graph, in the list
 * of its steps and at the head of its window. The graph holds two words, `icon` and `color`; a node from before
 * them has neither, and is drawn by what it does. The workflow itself holds the same two, for its card. */

/** A chosen colour is a token of the theme: legible in light and in dark, and never a value of its own. */
export const COLORS: Record<WorkflowColor, { token: string; name: string }> = {
  orange: { token: "var(--chart-1)", name: "Orange" },
  yellow: { token: "var(--chart-5)", name: "Yellow" },
  green: { token: "var(--success)", name: "Green" },
  blue: { token: "var(--chart-3)", name: "Blue" },
  purple: { token: "var(--glory)", name: "Purple" },
  red: { token: "var(--destructive)", name: "Red" },
  gray: { token: "var(--muted-foreground)", name: "Gray" },
}

const KINDS: Record<string, WorkflowIcon> = {
  code: "code",
  writing: "pen-line",
  external: "globe",
  publication: "megaphone",
  diagnostic: "stethoscope",
}

/** Without a choice: the icon of a condition, or of the kind of ticket a prompt makes. */
export const ownIcon = (node: WorkflowNodeData): WorkflowIcon =>
  node.type === "if"
    ? "git-branch"
    : node.type === "switch"
      ? "split"
      : (KINDS[String(node.kind ?? "")] ?? "message-square-text")

const isDrawn = (icon: string): icon is WorkflowIcon => Object.hasOwn(ICON_SET, icon)

/** What draws an icon: the drawing of its name, or the emoji itself — and `own` for none, or for a name this version does not know. */
export function drawingOf(chosen: string, own: LucideIcon): LucideIcon | string {
  if (isDrawn(chosen)) return ICON_SET[chosen]
  return chosen && !/^[a-z0-9-]+$/.test(chosen) ? chosen : own
}

function Drawn({ icon: Drawing }: { icon: LucideIcon | string }) {
  return typeof Drawing === "string" ? <span className="text-lg leading-none">{Drawing}</span> : <Drawing aria-hidden="true" />
}

/** An icon by its name, or an emoji as it is — and the node's own without one. */
export const NodeIcon = ({ icon, node }: { icon?: string; node: WorkflowNodeData }) => (
  <Drawn icon={drawingOf(icon ?? String(node.icon ?? ""), ICON_SET[ownIcon(node)])} />
)

const accentOf = (color: unknown): string | undefined => COLORS[String(color ?? "") as WorkflowColor]?.token

export const nodeAccent = (node: WorkflowNodeData): string | undefined => accentOf(node.color)

/** The icon of a workflow on a square of its colour; one that was given neither is a grey graph. */
export function WorkflowBadge({ of: { icon = "", color }, className }: { of: Pick<Workflow, "icon" | "color">; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="workflow-badge"
      style={{ color: accentOf(color) }}
      className={cn(
        "text-muted-foreground grid size-10 shrink-0 place-items-center rounded-lg border border-current/25 bg-current/12 [&_svg]:size-5",
        className
      )}
    >
      <Drawn icon={drawingOf(icon, Unchosen)} />
    </span>
  )
}

const REVIEWS: Record<string, string> = { forced: "No review", free: "Review" }

/** What was chosen for the ticket of a prompt, small; nothing where nothing was, for the card to stay short. */
export function nodeFooter(node: WorkflowNodeData): React.ReactNode {
  const empty = !String(node.text ?? "").trim()
  const chosen = node.type === "prompt" && (node.model || node.effort || REVIEWS[String(node.validation ?? "")])
  return empty || chosen ? <NodeChips node={node} empty={empty} /> : null
}

const CHIP = "bg-muted max-w-full truncate rounded-md px-1.5 py-0.5 leading-4"

function NodeChips({ node, empty }: { node: WorkflowNodeData; empty: boolean }) {
  const t = useT()
  useFrench(effortWords)
  const [model, effort, review] = [String(node.model ?? ""), String(node.effort ?? ""), REVIEWS[String(node.validation ?? "")]]
  const settings =
    node.type === "prompt"
      ? [
          { of: "model", said: model },
          { of: "effort", said: effort && t(effortChoice(effort)) },
          { of: "review", said: review && t(review) },
        ].filter(({ said }) => said)
      : []
  return (
    <>
      {empty ? <span className="text-destructive font-medium">{t("Nothing written yet")}</span> : null}
      {settings.map(({ of, said }) => (
        <span key={of} data-setting={of} title={said} className={CHIP}>
          {said}
        </span>
      ))}
    </>
  )
}
