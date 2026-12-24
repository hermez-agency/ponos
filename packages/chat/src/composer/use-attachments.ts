import * as React from "react"

import { carried, kindOf, nameFor, screen, settled, withAdded, without, type Pending } from "../lib/composer.ts"
import { explained, useKit } from "../provider.tsx"
import type { ChatFile } from "../types.ts"

/* The files of a message bar, from the moment they are added.
 *
 * Files are uploaded the moment they are added, not when the message goes: a
 * video takes a while, and the time to take it is the time spent writing the
 * sentence that comes with it. What the server keeps is held here, by the key
 * of its tile, until the message carries it away.
 */

let counter = 0

export function useAttachments<T extends ChatFile>({
  upload,
  discard,
  limitMb,
}: {
  upload?: ((file: File, name: string) => Promise<T>) | undefined
  discard?: ((id: string) => void) | undefined
  limitMb: number
}) {
  const kit = useKit()
  const [pending, setPending] = React.useState<Pending[]>([])
  const kept = React.useRef(new Map<string, T>())
  // The list as it stands, for the callbacks that outlive the render they were
  // made in: an upload that ends, the page that closes.
  const current = React.useRef(pending)
  React.useLayoutEffect(() => {
    current.current = pending
  })

  const add = React.useCallback(
    (files: File[], pasted = false) => {
      if (!upload || !files.length) return
      const { taken, refused } = screen(files, limitMb)
      const words = kit.words.files
      for (const refusal of refused)
        if (refusal.why === "size") kit.notify?.("error", words.tooBig(refusal.name, limitMb), words.limit)
        else kit.notify?.("error", words.refused(refusal.name), words.kinds)
      const added = taken.map((file) => {
        const kind = kindOf(file) ?? "document"
        const item: Pending = {
          key: `file-${++counter}`,
          name: nameFor(file, pasted),
          kind,
          size: file.size,
          state: "uploading",
          preview: kind === "document" ? undefined : URL.createObjectURL(file),
        }
        return { file, item }
      })
      setPending((list) => withAdded(list, added.map(({ item }) => item)))
      for (const { file, item } of added) {
        upload(file, item.name)
          .then((attached) => {
            // Removed while it was on its way: the server's copy goes too.
            if (!current.current.some((entry) => entry.key === item.key)) {
              discard?.(attached.id)
              return
            }
            kept.current.set(item.key, attached)
            setPending((list) => settled(list, item.key, { state: "done", id: attached.id }))
          })
          .catch((error) => {
            setPending((list) => settled(list, item.key, { state: "error", error: explained(kit, error) }))
            kit.notify?.("error", words.failed(item.name), explained(kit, error))
          })
      }
    },
    [upload, discard, limitMb, kit]
  )

  const remove = (item: Pending) => {
    if (item.preview) URL.revokeObjectURL(item.preview)
    if (item.id) discard?.(item.id)
    kept.current.delete(item.key)
    setPending((list) => without(list, item.key))
  }

  /** The files kept, as a message would carry them with these words. */
  const carriedWith = (text: string, command: boolean) => carried(text, pending, kept.current, command)

  /** Gone with the message that carried them. */
  const clear = (sent: Pending[]) => {
    sent.forEach((item) => item.preview && URL.revokeObjectURL(item.preview))
    kept.current.clear()
    setPending([])
  }

  // The previews are object URLs, which the page keeps until told otherwise.
  React.useEffect(
    () => () => current.current.forEach((item) => item.preview && URL.revokeObjectURL(item.preview)),
    []
  )

  return { pending, add, remove, carriedWith, clear }
}
