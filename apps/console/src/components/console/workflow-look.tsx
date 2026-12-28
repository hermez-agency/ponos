import * as React from "react"
import type { WorkflowNodeData } from "react-resource-view"

import { effortChoice } from "@/lib/effort"
import { useFrench, useT } from "@/lib/i18n"
import type { WorkflowColor, WorkflowIcon } from "@/lib/types"

import { effortWords } from "./effort-input"
import { ICON_SET } from "./workflow-icon-set"

/* What a node of a workflow looks like: its icon, its colour and the line at its foot, on the graph, in the list
 * of its steps and at the head of its window. The graph holds two words, `icon` and `color`; a node from before
 * them has neither, and is drawn by what it does. */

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

/** An icon by its name, or an emoji as it is — and the node's own for a name this version does not know. */
export function NodeIcon({ icon, node }: { icon?: string; node: WorkflowNodeData }) {
  const chosen = icon ?? String(node.icon ?? "")
  if (chosen && !isDrawn(chosen) && !/^[a-z0-9-]+$/.test(chosen)) {
    return <span className="text-lg leading-none">{chosen}</span>
  }
  const Drawing = ICON_SET[isDrawn(chosen) ? chosen : ownIcon(node)]
  return <Drawing aria-hidden="true" />
}

export const nodeAccent = (node: WorkflowNodeData): string | undefined =>
  COLORS[String(node.color ?? "") as WorkflowColor]?.token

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
