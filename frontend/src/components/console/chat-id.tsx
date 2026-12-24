import { CopyIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { copy } from "@/lib/copy"
import { t, useT } from "@/lib/i18n"

/* What a conversation is called to another one. `ponos chat <id>` reads a
 * conversation from its identifier, so the identifier is shown and copied:
 * alone, or as the sentence that makes the assistant read it. */

/** The sentence to paste in another conversation. */
export const readPhrase = (id: string) =>
  t("Read the conversation {{id}} (ponos chat {{id}})", { id })

/** The copy button of a conversation's id: the id alone, or a sentence ready to paste. */
export function ChatId({ id, label = false }: { id: string; label?: boolean }) {
  const tt = useT()
  if (!id) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size={label ? "xs" : "icon-sm"}
            className="text-muted-foreground font-mono"
            aria-label={tt("Copy the identifier of this conversation")}
            title={id}
            data-chat-id={id}
          >
            <CopyIcon />
            {label ? id : null}
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => void copy(id, id)} data-copy-id>
          {tt("Copy the identifier")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copy(readPhrase(id), tt("the sentence"))} data-copy-phrase>
          {tt("Copy a sentence to read it")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
