import * as React from "react"

import type { AttachedLine } from "@/lib/attached-line"
import { useT } from "@/lib/i18n"

/* A picture drawn where the brief has it, its caption under it, and opened
 * full size in a tab of its own. A picture the board will not hand over is its
 * caption alone — never a broken image, never a link that answers 403. */
export function AttachedFile({ named }: { named: AttachedLine }) {
  const t = useT()
  const [broken, setBroken] = React.useState(false)
  const source = `/api/files/${named.block}`
  if (named.file === "image" && !broken)
    return (
      <figure className="flex flex-col items-start gap-1">
        <a href={source} target="_blank" rel="noreferrer noopener" title={t("Open full size")}>
          <img
            src={source}
            alt={named.label || t("Image attached to the ticket")}
            loading="lazy"
            onError={() => setBroken(true)}
            className="max-h-96 max-w-full cursor-zoom-in rounded-lg border object-contain"
          />
        </a>
        {named.label ? (
          <figcaption className="text-muted-foreground text-xs">{named.label}</figcaption>
        ) : null}
      </figure>
    )
  const label =
    named.label ||
    (named.file === "image" ? t("Image attached to the ticket") : t("File attached to the ticket"))
  if (broken) return <p className="text-muted-foreground">{label}</p>
  return (
    <p>
      <a
        href={source}
        target="_blank"
        rel="noreferrer noopener"
        className="text-primary underline underline-offset-2 hover:opacity-80"
      >
        📎 {label}
      </a>
    </p>
  )
}
