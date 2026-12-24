import * as React from "react"
import { History } from "@ponos/chat"
import { Link } from "react-resource-view"

import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useConsole } from "@/hooks/use-console"
import { api, why } from "@/lib/api"
import { currentLanguage, useT } from "@/lib/i18n"
import { setOpenChat, useOpenChat } from "@/lib/open-chat"
import { closeTalk } from "@/lib/talk"
import type { ChatSession } from "@/lib/types"
import { sessionsHref } from "@/resources/sessions"

import { ConsoleChat } from "./chat-kit"
import { SessionFlag } from "./session-flag"

/* The latest conversations, one click from the one that is open.
 *
 * Read when the menu opens and not before: the list is only wanted by whoever
 * asks for it, and the sessions page, a click away at the bottom, is where the
 * rest are searched, renamed and deleted. Opening one swaps the transcript
 * through the stream, as it does from that page. */

const LATEST = 12

/** The date of a conversation's last message, short enough for a menu. */
function when({ updated }: ChatSession): string {
  const date = new Date(updated)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString(currentLanguage(), { dateStyle: "medium", timeStyle: "short" })
}

export function TalkHistory() {
  const t = useT()
  const openId = useOpenChat()
  const { elsewhere, activity } = useConsole()
  const [sessions, setSessions] = React.useState<ChatSession[] | null>(null)
  const [problem, setProblem] = React.useState("")
  const [shown, setShown] = React.useState(false)

  const read = async (open: boolean) => {
    setShown(open)
    if (!open) return
    try {
      setSessions((await api.sessions("")).sessions)
      setProblem("")
    } catch (error) {
      setProblem(why(error))
    }
  }

  // The menu is open while a conversation answers: its flags follow.
  React.useEffect(() => {
    if (shown) void read(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `read` is the menu's own, changed by every render
  }, [activity])

  return (
    <ConsoleChat>
      <History
        conversations={sessions && sessions.slice(0, LATEST)}
        current={openId}
        problem={problem}
        when={when}
        onOpenChange={(open) => void read(open)}
        // Following another conversation is this tab's own business: the one
        // left goes on answering, and the list says so.
        onPick={(session) => setOpenChat(session.id)}
        mark={(session) => <SessionFlag session={session} />}
        elsewhere={elsewhere.busy ? "busy" : elsewhere.unread ? "unread" : undefined}
        footer={
          <DropdownMenuItem
            render={
              <Link to={sessionsHref()} onClick={closeTalk}>
                {t("Conversations")}
              </Link>
            }
          />
        }
      />
    </ConsoleChat>
  )
}
