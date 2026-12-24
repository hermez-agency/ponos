import * as React from "react"
import { AttachedGallery as Gallery } from "@ponos/chat"
import { BookmarkPlusIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { api, attachmentUrl, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { openChatId } from "@/lib/open-chat"
import type { Attached } from "@/lib/types"

import { ConsoleChat } from "./chat-kit"

/** The files of a message already said, served by the console, each with its way into the library. */
export function AttachedGallery({ items, align }: { items: Attached[]; align: "start" | "end" }) {
  return (
    <ConsoleChat>
      <Gallery
        items={items}
        align={align}
        url={(item) => attachmentUrl(item.id)}
        action={(item) => <KeepButton item={item} />}
      />
    </ConsoleChat>
  )
}

/** One click to keep a file of the conversation in the library, where it does not expire. */
function KeepButton({ item }: { item: Attached }) {
  const t = useT()
  const [kept, setKept] = React.useState(false)
  const label = kept ? t("Kept in the library") : t("Keep in the library")
  return (
    <button
      type="button"
      data-slot="keep-in-library"
      aria-label={`${label}: ${item.name}`}
      title={label}
      disabled={kept}
      onClick={() => {
        api
          .keepAttachment(openChatId(), item.id)
          .then(() => setKept(true))
          .catch((error) => toast.error(t("The file could not be kept"), { description: why(error) }))
      }}
      className="bg-background/90 text-foreground absolute -top-2 -right-2 z-10 flex size-6 items-center justify-center rounded-full border opacity-0 shadow-xs transition-opacity group-focus-within/file:opacity-100 group-hover/file:opacity-100 focus-visible:opacity-100"
    >
      {kept ? <CheckIcon className="size-3.5" /> : <BookmarkPlusIcon className="size-3.5" />}
    </button>
  )
}
