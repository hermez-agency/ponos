import * as React from "react"
import { Maximize2, MessageSquare, Minimize2, MoreHorizontal, PanelsTopLeft, Pencil, Plus, SearchX, Trash2, X } from "lucide-react"
import { ActionList } from "react-data-form"
import {
  tilesDragType,
  useCurrentViewResourceContext,
  useListViewContext,
  type OpenFrameProps,
  type RowComponentPropsInterface,
  type TileComponentProps,
} from "react-resource-view"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { ConsolePane } from "@/components/console/console-pane"
import { EmptyState } from "@/components/console/empty-state"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useConsole } from "@/hooks/use-console"
import { ConversationScope } from "@/hooks/use-conversation"
import { useFullChat } from "@/hooks/use-full-chat"
import { hearChats } from "@/hooks/use-transcript"
import { api, why } from "@/lib/api"
import { openChatId } from "@/lib/open-chat"
import { counted, currentLanguage, t as translate, useT } from "@/lib/i18n"
import type { ChatSession } from "@/lib/types"
import { cn } from "@/lib/utils"
import { keepStarted, SESSIONS, sessions, sessionItem, type SessionItem } from "@/resources/sessions"

import { ChatId } from "./chat-id"
import { SessionFlag } from "./session-flag"

/* Every conversation the console has kept, the latest first, and beside them
 * the ones being had — the page `resources/sessions.tsx` declares.
 *
 * The drawer is where a conversation happens beside the board; this is where
 * one is found again, and where several are had at once. A row opens its
 * session in a panel — the whole transcript, and Claude Code resumes where it
 * stopped — and the search looks in the titles and, failing that, in what was
 * said, telling the two apart so that a row without the words in its title
 * does not read as a mistake.
 *
 * Deleting asks for the box to be ticked, as deleting a project does: the
 * session, its transcript and the files dropped in it go, and nothing brings
 * them back. Claude Code's own record of the session stays on the machine. */

/** The session a panel or a row is about, from the IRI the package hands round. */
const bare = (record: string) => record.split("/").pop() ?? record

/* -- the list ------------------------------------------------------------- */

/* The panels go down to the bottom of the page. react-resource-view 2.5 sizes
 * its tiles at `min(100dvh - 13rem, 44rem)`, so a tall screen shows a band of
 * nothing under them; until the package fills the height itself, the height is
 * what is left of the window below the tiles' top (and above the bottom bar on
 * a phone). Measured again twice a second and when the window is resized. */
function useTilesToTheBottom() {
  React.useEffect(() => {
    const fit = () => {
      const tiles = document.querySelector<HTMLElement>("[data-slot=tiles]")
      if (!tiles) return
      // The floor: the top of the bar along the bottom of a phone, where there is one
      // (its height is `--bottom-nav`, in rem, plus the safe area), the window's otherwise.
      const nav = document.querySelector("[data-slot=admin-mobile-nav]")?.getBoundingClientRect()
      const floor = nav && nav.height > 0 ? nav.top : window.innerHeight
      const room = Math.floor(floor - tiles.getBoundingClientRect().top)
      const height = `${Math.max(room, 420)}px`
      if (tiles.style.height !== height) tiles.style.height = height
    }
    // The tiles come and go with the list (an empty list has none) and what is
    // above them changes height: one lookup twice a second, written only on a
    // change, rather than a watch on every mutation of the page.
    const timer = window.setInterval(fit, 500)
    window.addEventListener("resize", fit)
    fit()
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("resize", fit)
    }
  }, [])
}

/* Read again when any conversation moves — a first message gave it a title,
 * an answer moved its date, a turn began or ended — here, in another tab or
 * on a phone. Drawn over the list, and nothing of it shows. */
export function SessionsLive() {
  useTilesToTheBottom()
  // What `index.css` knows the page by: its title is not drawn on a phone.
  React.useLayoutEffect(() => {
    document.body.setAttribute("data-conversations-page", "")
    return () => document.body.removeAttribute("data-conversations-page")
  }, [])
  const { fetchData } = useCurrentViewResourceContext()
  const again = React.useRef(fetchData)
  React.useLayoutEffect(() => {
    again.current = fetchData
  })
  React.useEffect(() => {
    let timer: number | undefined
    const stop = hearChats((heard) => {
      // A step moves ten times a second and changes nothing a row shows.
      if (!("chat" in heard) || heard.chat.stage === "step") return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void again.current?.(), 250)
    })
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [])
  return null
}

/* One row of the list: what the session is, and its menu. The package lays a
 * button over the whole row, which opens the session in a panel, and its own
 * "Open in a panel…" in the top corner; the menu sits in the bottom one, over
 * the button. */
export function SessionRow({ row }: RowComponentPropsInterface) {
  const t = useT()
  const session = row?.data as SessionItem
  const { fetchData } = useCurrentViewResourceContext()
  const [renaming, setRenaming] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const name = session.title || t("Untitled conversation")

  return (
    <div data-session={session.id} className="flex items-start gap-3 py-3 pr-10 pl-3">
      <MessageSquare className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{name}</span>
          <SessionFlag session={session} />
        </span>
        {/* Kept clear of the two buttons laid over the corner. */}
        <span className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 pr-8 text-xs">
          <span>{when(session.updated)}</span>
          <span className="font-mono">{session.model || t("Default model")}</span>
          {session.project ? <span>{session.project}</span> : null}
          <span>{counted(session.turns, "{{count}} exchange", "{{count}} exchanges")}</span>
          {session.matched === "content" ? <span className="italic">{t("found in the conversation")}</span> : null}
        </span>
      </span>
      <div className="absolute right-1 bottom-1 z-20 flex items-center">
        <ChatId id={session.id} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                aria-label={t("More actions on “{{name}}”", { name })}
                data-session-menu
              >
                <MoreHorizontal />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setRenaming(true)}>
              <Pencil />
              {t("Rename")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
              <Trash2 />
              {t("Delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <RenameDialog
        session={renaming ? session : null}
        onClose={() => setRenaming(false)}
        onDone={() => void fetchData?.()}
      />
      <DeleteDialog
        session={deleting ? session : null}
        onClose={() => setDeleting(false)}
        onDone={() => void fetchData?.()}
      />
    </div>
  )
}

/* No session yet, or none the search finds. */
export function NoSession() {
  const t = useT()
  const { filterContext } = useListViewContext()
  if (String(filterContext.filter?.q ?? "").trim())
    return (
      <EmptyState
        icon={SearchX}
        title={t("No conversation matches.")}
        action={
          <Button variant="outline" size="sm" onClick={() => filterContext.resetFilter({})}>
            <X />
            {t("Clear the search")}
          </Button>
        }
      >
        {t("Other words, and they will be back.")}
      </EmptyState>
    )
  return (
    <EmptyState
      robot="sleep"
      title={t("No conversation yet.")}
      action={
        <Button variant="outline" size="sm" onClick={() => void startSession()} data-new-session>
          <Plus />
          {t("New conversation")}
        </Button>
      }
    >
      {t("Every conversation with your workspace is kept here, to be carried on later.")}
    </EmptyState>
  )
}

/* -- a panel -------------------------------------------------------------- */

/* A panel showing nothing: react-resource-view's own frame, which it does not
 * export, with a button under its words. The package tells `emptyState` nothing
 * of its panel, so the panel is the one the frame is found in. */
export function EmptyPanel() {
  const t = useT()
  const frame = React.useRef<HTMLDivElement>(null)
  // Until the conversation is in the panel: a double click starts one.
  const [starting, setStarting] = React.useState(false)
  const start = async () => {
    setStarting(true)
    await startSession(frame.current?.closest<HTMLElement>("[data-tile]")?.dataset.tile)
    setStarting(false)
  }
  return (
    // Scrolls in a panel too short for it, as in a grid of three rows.
    <div ref={frame} data-empty-panel className="flex min-h-0 flex-1 overflow-y-auto p-6">
      <div className="m-auto flex max-w-56 flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center">
        <PanelsTopLeft className="text-muted-foreground size-6" aria-hidden />
        <p className="text-sm font-medium">{t("Drop an item here")}</p>
        <p className="text-muted-foreground text-xs">{t("Or pick one in the list: its menu opens it in a panel.")}</p>
        <Button variant="outline" size="sm" className="mt-1" disabled={starting} onClick={() => void start()}>
          <Plus />
          {t("New conversation")}
        </Button>
      </div>
    </div>
  )
}

/* Which panel shows which session, across the page: a session dropped on a
 * second panel — the drag goes where it is dropped, unlike the click, which
 * goes to the panel already showing it — closes that one, and says where it is. */
const shown = new Map<string, string>()

/** A panel: the console's conversation, following this session alone. */
export function SessionTile({ id, tileId, close }: TileComponentProps<SessionItem>) {
  const chat = bare(id)
  const t = useT()
  const [twice, setTwice] = React.useState(false)
  const inside = React.useRef<HTMLDivElement>(null)
  const { full, toggle } = useFullChat(inside)
  React.useLayoutEffect(() => {
    const holder = shown.get(chat)
    if (holder && holder !== tileId) {
      setTwice(true)
      return
    }
    shown.set(chat, tileId)
    return () => {
      if (shown.get(chat) === tileId) shown.delete(chat)
    }
  }, [chat, tileId])
  React.useEffect(() => {
    if (!twice) return
    toast.info(t("This conversation is already open in another panel"))
    close()
  }, [twice, close, t])

  if (twice) return null
  const label = full ? t("Leave full screen") : t("Full screen")
  return (
    <div ref={inside} data-session-tile={chat} className="flex min-h-0 flex-1 flex-col">
      {/* Beside the cross of the panel's header, which is the package's and takes
          no button: laid over the room `index.css` keeps there. The same button
          in full screen, in the bar of the conversation, so that it keeps the focus. */}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn(
                "absolute z-10",
                full
                  ? "top-[calc(0.5rem+env(safe-area-inset-top))] right-[calc(0.5rem+env(safe-area-inset-right))]"
                  : "top-1.5 right-11 size-7"
              )}
              aria-label={label}
              // The field keeps the focus, and a phone its keyboard.
              onMouseDown={(event) => event.preventDefault()}
              onClick={toggle}
              data-full-chat
            >
              {full ? <Minimize2 /> : <Maximize2 />}
            </Button>
          }
        />
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      <ConversationScope id={chat} onDeleted={close}>
        <ConsolePane full={full} />
      </ConversationScope>
    </div>
  )
}

/* -- a new session -------------------------------------------------------- */

/* A new session, on the model of the one the drawer follows, opened in a panel.
 *
 * The package opens a record in a panel from its row — a click, which picks the
 * panel already showing it, else the first empty one, else the one in use — or
 * from a row dropped on a panel, and offers no other way in. So the session is
 * listed (`keepStarted`: the server lists it from its first message), the list
 * read again, and the new row clicked once it is there; on a phone, from the
 * list's tab. Asked into one panel (`tile`), it is dropped on that one. */
export async function startSession(tile?: string) {
  try {
    const fresh = await api.newChat(openChatId())
    const id = fresh.id ?? ""
    const item = sessionItem({
      id,
      title: fresh.title ?? "",
      model: fresh.model ?? "",
      project: "",
      turns: 0,
      updated: new Date().toISOString(),
      busy: false,
      waiting: false,
      unread: false,
    })
    if (id) keepStarted(item)
    sessions.onChange.publish({ data: item, action: ActionList.create })
    if (id) await openInPanel(item, tile)
  } catch (error) {
    toast.error(translate("The conversation could not be opened"), { description: why(error) })
  }
}

/** Resolves once the session is in a panel, or given up on. */
function openInPanel(item: SessionItem, tile: string | undefined) {
  const ends = Date.now() + 5000
  // How long a drop waits for the row, which names the panel: a search that
  // does not find the new session never lists it.
  const unnamed = Date.now() + 1000
  return new Promise<void>((done) => {
    const look = () => {
      const row = document.querySelector<HTMLElement>(`[data-tiles-row$="${CSS.escape(item.id)}"]`)
      // Closed or filled meanwhile, the panel asked for is left alone: the row then.
      const panel = tile
        ? document.querySelector<HTMLElement>(`[data-tile="${CSS.escape(tile)}"]:has([data-empty-panel])`)
        : null
      if (panel) {
        // A phone draws no list beside its panel: nothing to wait for.
        if (row || Date.now() > unnamed || !document.querySelector("[data-slot=tiles] aside")) {
          dropOn(panel, item["@id"])
          return done()
        }
      } else {
        const button = row?.querySelector<HTMLButtonElement>(":scope > button")
        if (button) {
          button.click()
          return done()
        }
        // On a phone the rows are behind the first tab, the list's.
        if (!row) document.querySelector<HTMLElement>("[data-slot=tiles] [role=tab]")?.click()
      }
      if (Date.now() < ends) window.setTimeout(look, 50)
      else done()
    }
    look()
  })
}

/* What the package does of a row dragged to the middle of a panel: the one way
 * it has, from outside, to say which panel. */
function dropOn(panel: HTMLElement, record: string) {
  const dataTransfer = new DataTransfer()
  dataTransfer.setData(tilesDragType(SESSIONS), record)
  const { left, top, width, height } = panel.getBoundingClientRect()
  panel.dispatchEvent(
    new DragEvent("drop", {
      bubbles: true,
      cancelable: true,
      dataTransfer,
      clientX: left + width / 2,
      clientY: top + height / 2,
    })
  )
}

/* The header's "New conversation": a frame with nothing in it, which starts the
 * session and closes. Started once, whatever React mounts twice. */
export function StartSession({ close }: OpenFrameProps) {
  const started = React.useRef(false)
  React.useEffect(() => {
    if (started.current) return
    started.current = true
    close()
    void startSession()
  }, [close])
  return null
}

/** The date of a session's last message, in the language of the page. */
function when(stamp: string): string {
  const date = new Date(stamp)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString(currentLanguage(), { dateStyle: "medium", timeStyle: "short" })
}

/* A select takes no empty value: this stands for “no project”. */
const NO_PROJECT = "__none__"

/* The title, and the project the session is about: the two words a person
 * gives a conversation to find it again. */
function RenameDialog({
  session,
  onClose,
  onDone,
}: {
  session: ChatSession | null
  onClose: () => void
  onDone: () => void
}) {
  const t = useT()
  const { projects } = useConsole()
  const [title, setTitle] = React.useState("")
  const [project, setProject] = React.useState(NO_PROJECT)
  const [refused, setRefused] = React.useState("")

  React.useEffect(() => {
    setTitle(session?.title ?? "")
    setProject(session?.project || NO_PROJECT)
    setRefused("")
  }, [session])

  const confirm = async () => {
    if (!session) return false
    try {
      if (title.trim() !== session.title) await api.renameSession(session.id, title)
      if (project !== (session.project || NO_PROJECT))
        await api.linkSession(session.id, project === NO_PROJECT ? "" : project)
      onDone()
    } catch (error) {
      setRefused(why(error))
      return false
    }
  }

  return (
    <ConfirmDialog
      open={session !== null}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={t("Rename")}
      confirm={t("Save")}
      disabled={!title.trim()}
      onConfirm={confirm}
    >
      <Input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={200}
        data-session-title
      />
      <Label className="flex-col items-start gap-1.5 text-sm font-normal">
        {t("Project")}
        <Select value={project} items={{ [NO_PROJECT]: t("No project") }} onValueChange={setProject}>
          <SelectTrigger className="w-full" data-session-project>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PROJECT}>{t("No project")}</SelectItem>
            {session?.project && !projects.some((item) => item.name === session.project) ? (
              <SelectItem value={session.project}>{session.project}</SelectItem>
            ) : null}
            {projects.map((item) => (
              <SelectItem key={item.id || item.name} value={item.name}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Label>
      {refused ? (
        <p role="alert" className="text-destructive text-sm">
          {refused}
        </p>
      ) : null}
    </ConfirmDialog>
  )
}

function DeleteDialog({
  session,
  onClose,
  onDone,
}: {
  session: ChatSession | null
  onClose: () => void
  onDone: () => void
}) {
  const t = useT()
  const [sure, setSure] = React.useState(false)
  const [refused, setRefused] = React.useState("")

  React.useEffect(() => {
    setSure(false)
    setRefused("")
  }, [session])

  const confirm = async () => {
    if (!session || !sure) return false
    try {
      await api.deleteSession(session.id)
      toast.success(t("Conversation “{{name}}” deleted", { name: session.title || t("Untitled conversation") }))
      onDone()
    } catch (error) {
      setRefused(why(error))
      return false
    }
  }

  return (
    <ConfirmDialog
      open={session !== null}
      onOpenChange={(next) => (next ? undefined : onClose())}
      contentProps={{ "data-delete-session": true } as React.ComponentProps<"div">}
      title={t("Delete “{{name}}”?", { name: session?.title || t("Untitled conversation") })}
      description={
        t("Its conversation and the files sent in it are deleted for good.") +
        (session?.busy ? ` ${t("Its turn in progress is stopped first.")}` : "")
      }
      destructive
      disabled={!sure}
      confirm={
        <>
          <Trash2 />
          {t("Delete the conversation")}
        </>
      }
      onConfirm={confirm}
    >
      <Label className="border-destructive/40 bg-destructive/5 items-start gap-2.5 rounded-md border p-3 text-sm font-medium">
        <Checkbox
          checked={sure}
          onCheckedChange={(next) => setSure(next === true)}
          className="mt-0.5"
          data-confirm-delete
        />
        <span>{t("Yes, I am sure I want to delete this conversation")}</span>
      </Label>
      {refused ? (
        <p role="alert" className="text-destructive text-sm">
          {refused}
        </p>
      ) : null}
    </ConfirmDialog>
  )
}
