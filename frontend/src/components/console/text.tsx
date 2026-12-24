import * as React from "react"

/* An address in a line of text becomes a link: the package's, which its Markdown reads too. */
export { Flow } from "@ponos/chat"

/** Backticked words become <code>, and nothing else becomes markup. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {String(text ?? "")
        .split("`")
        .map((part, index) =>
          index % 2 ? (
            <code
              key={index}
              className="bg-muted rounded px-1 py-0.5 font-mono text-[0.88em]"
            >
              {part}
            </code>
          ) : (
            <React.Fragment key={index}>{part}</React.Fragment>
          )
        )}
    </>
  )
}
