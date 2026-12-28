import * as React from "react"

import type { WorkflowEdge, WorkflowNode } from "@/lib/types"
import { cn } from "@/lib/utils"
import { previewOf } from "@/lib/workflow-preview"
import { ICON_SET } from "./workflow-icon-set"
import { drawingOf, nodeAccent, ownIcon } from "./workflow-look"

/* The graph of a workflow in small: a badge per step, in the shape and the colour the editor gives it, and the
 * links between them. One SVG and nothing else — no canvas of the package's, nothing measured, nothing listened
 * to — for a list of many to stay as light as its text. Drawn, not said: the card says how many steps there are. */

/** What a small graph is drawn in, in its own size rather than blown up; a larger one shrinks to it. */
const [WIDTH, HEIGHT] = [280, 88]

/** A square, a diamond, a disc: the badges of the editor. */
const SHAPES = {
  prompt: { accent: "text-primary", shape: <rect x={-12} y={-12} width={24} height={24} rx={6} /> },
  if: { accent: "text-glory", shape: <rect x={-9} y={-9} width={18} height={18} rx={4} transform="rotate(45)" /> },
  switch: { accent: "text-chart-3", shape: <circle r={12} /> },
} as const

const ICON = 14

function Step({ node, x, y }: { node: WorkflowNode; x: number; y: number }) {
  const { accent, shape } = SHAPES[node.type]
  const Drawing = drawingOf(node.icon ?? "", ICON_SET[ownIcon(node)])
  return (
    <g transform={`translate(${x} ${y})`} className={accent} style={{ color: nodeAccent(node) }} data-preview-node={node.id}>
      <g className="fill-current/12 stroke-current/40">{shape}</g>
      {typeof Drawing === "string" ? (
        <text textAnchor="middle" dominantBaseline="central" fontSize={ICON - 1}>
          {Drawing}
        </text>
      ) : (
        <Drawing x={-ICON / 2} y={-ICON / 2} size={ICON} />
      )}
    </g>
  )
}

export const WorkflowPreview = React.memo(function WorkflowPreview({
  nodes,
  edges,
  className,
}: {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  className?: string
}) {
  const { width, height, nodes: places, links } = previewOf(nodes, edges)
  const [wide, high] = [Math.max(WIDTH, width + 4), Math.max(HEIGHT, height + 4)]
  return (
    <svg
      aria-hidden="true"
      data-slot="workflow-preview"
      viewBox={`${(width - wide) / 2} ${(height - high) / 2} ${wide} ${high}`}
      className={cn("h-24 w-full", className)}
    >
      <g className="stroke-muted-foreground/50 fill-none" strokeWidth={1.5}>
        {links.map((link) => (
          <path key={link} d={link} />
        ))}
      </g>
      {nodes.map((node) => {
        const at = places.get(node.id)
        return at ? <Step key={node.id} node={node} {...at} /> : null
      })}
    </svg>
  )
})
