import * as React from "react"
import RFB from "@novnc/novnc"
import { ArrowLeft, ArrowLeftRight, Copy, Loader2, Maximize2, Minimize2, Pencil, Unplug, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useFrench, useT } from "@/lib/i18n"
import { doorUrl, machineWords } from "@/lib/machine"
import { cn } from "@/lib/utils"

/* The machine's desktop, in a page of the console: noVNC on the console's own
 * WebSocket.
 *
 * The console relays it to the VNC server of the container (machine.py): same
 * origin, same sign-in, no port of its own. What opens it is a pass — what the
 * confirmation got back, good once — so the component is given one and draws
 * the desktop until it is closed or the connection drops; another look is
 * another confirmation. Written to be dropped anywhere: the Machine page draws
 * it, and so does a ticket blocked on a captcha.
 *
 * The desktop is shared: the sessions' browsers are on it. So it is scaled to
 * the tab here, and the screen itself resized only when asked — a phone that
 * resized it would narrow the pages a session is reading. A phone types through
 * the field the keyboard button opens, key by key, since the canvas raises no
 * keyboard of its own; the clipboard goes both ways through its own box. */

// X11's keysyms for the keys a phone's field cannot type as characters.
const KEYS = {
  Enter: 0xff0d,
  Backspace: 0xff08,
  Tab: 0xff09,
  Escape: 0xff1b,
} as const

/** A character's keysym: Latin-1 is itself, the rest is Unicode's, offset as X11 says. */
export const keysymOf = (character: string): number => {
  if (character === "\n") return KEYS.Enter
  const code = character.codePointAt(0) ?? 0
  return code < 0x100 ? code : 0x01000000 + code
}

type Status = "connecting" | "connected" | "closed"

export function MachineDesktop({
  pass,
  onClose,
  className,
}: {
  /** What the confirmation got back: spent by the connection. */
  pass: string
  /** The desktop closed — by its button, or because the connection dropped and was acknowledged. */
  onClose: () => void
  className?: string
}) {
  const t = useT()
  useFrench(machineWords)
  const frame = React.useRef<HTMLDivElement>(null)
  const screen = React.useRef<HTMLDivElement>(null)
  const rfb = React.useRef<RFB | null>(null)
  const [status, setStatus] = React.useState<Status>("connecting")
  const [why, setWhy] = React.useState("")
  const [resize, setResize] = React.useState(false)
  const [full, setFull] = React.useState(false)
  const [received, setReceived] = React.useState("")
  const [toSend, setToSend] = React.useState("")
  const [typing, setTyping] = React.useState(false)
  const [typed, setTyped] = React.useState("")

  React.useEffect(() => {
    const target = screen.current
    if (!target) return
    const connection = new RFB(target, doorUrl("desktop", pass), { shared: true, wsProtocols: ["binary"] })
    connection.scaleViewport = true
    connection.resizeSession = false
    connection.background = "transparent"
    connection.qualityLevel = 6
    rfb.current = connection
    const connected = () => setStatus("connected")
    const disconnected = (event: Event) => {
      const clean = (event as CustomEvent<{ clean: boolean }>).detail?.clean
      setStatus("closed")
      setWhy(clean ? "" : "The connection to the desktop was lost.")
      rfb.current = null
    }
    const clipboard = (event: Event) => setReceived((event as CustomEvent<{ text: string }>).detail.text)
    connection.addEventListener("connect", connected)
    connection.addEventListener("disconnect", disconnected)
    connection.addEventListener("clipboard", clipboard)
    return () => {
      connection.removeEventListener("connect", connected)
      connection.removeEventListener("disconnect", disconnected)
      connection.removeEventListener("clipboard", clipboard)
      if (rfb.current === connection) {
        connection.disconnect()
        rfb.current = null
      }
    }
  }, [pass])

  React.useEffect(() => {
    if (rfb.current) rfb.current.resizeSession = resize
  }, [resize, status])

  React.useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === frame.current)
    document.addEventListener("fullscreenchange", changed)
    return () => document.removeEventListener("fullscreenchange", changed)
  }, [])

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void frame.current?.requestFullscreen?.().catch(() => undefined)
  }

  const send = () => {
    if (!rfb.current || !toSend) return
    rfb.current.clipboardPasteFrom(toSend)
    rfb.current.focus()
  }

  const type = (text: string) => {
    const connection = rfb.current
    if (!connection) return
    for (const character of Array.from(text)) connection.sendKey(keysymOf(character), null)
  }

  const press = (key: keyof typeof KEYS) => rfb.current?.sendKey(KEYS[key], key)

  const live = status === "connected"

  return (
    <div
      ref={frame}
      data-machine-desktop={status}
      className={cn(
        "bg-card flex min-h-0 flex-col overflow-hidden rounded-lg border",
        full && "rounded-none border-0",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5">
        <span className="text-muted-foreground mr-auto flex items-center gap-2 px-1 text-xs">
          {status === "connecting" ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {status === "connecting"
            ? t("Connecting to the desktop…")
            : status === "connected"
              ? t("Desktop")
              : t("Disconnected")}
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant={resize ? "secondary" : "ghost"}
                size="icon-sm"
                aria-pressed={resize}
                aria-label={t("Resize the desktop to this window")}
                disabled={!live}
                onClick={() => setResize((now) => !now)}
              >
                <ArrowLeftRight />
              </Button>
            }
          />
          <TooltipContent className="max-w-64">
            {t("Resize the desktop to this window — for everyone, the sessions' browsers included. Off, it is scaled to fit.")}
          </TooltipContent>
        </Tooltip>
        <Popover>
          <Tooltip>
            <TooltipTrigger
              render={
                <PopoverTrigger
                  render={
                    <Button variant="ghost" size="icon-sm" aria-label={t("Clipboard")} disabled={!live}>
                      <Copy />
                    </Button>
                  }
                />
              }
            />
            <TooltipContent>{t("Clipboard")}</TooltipContent>
          </Tooltip>
          <PopoverContent align="end" className="flex w-80 flex-col gap-2">
            <p className="text-muted-foreground text-xs">
              {t("Text copied on the desktop appears here; text put here is pasted on the desktop with its own Ctrl+V.")}
            </p>
            <Textarea
              aria-label={t("Copied on the desktop")}
              readOnly
              value={received}
              placeholder={t("Nothing copied on the desktop yet.")}
              rows={3}
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={!received}
              onClick={() => void navigator.clipboard?.writeText(received).catch(() => undefined)}
            >
              {t("Copy here")}
            </Button>
            <Textarea
              aria-label={t("To send to the desktop")}
              value={toSend}
              onChange={(event) => setToSend(event.target.value)}
              placeholder={t("Text for the desktop's clipboard")}
              rows={3}
              className="font-mono text-xs"
            />
            <Button size="sm" disabled={!toSend} onClick={send}>
              {t("Send to the desktop")}
            </Button>
          </PopoverContent>
        </Popover>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant={typing ? "secondary" : "ghost"}
                size="icon-sm"
                aria-pressed={typing}
                aria-label={t("Type on the desktop")}
                disabled={!live}
                onClick={() => setTyping((now) => !now)}
              >
                <Pencil />
              </Button>
            }
          />
          <TooltipContent>{t("Type on the desktop")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={full ? t("Leave full screen") : t("Full screen")}
                onClick={toggleFull}
              >
                {full ? <Minimize2 /> : <Maximize2 />}
              </Button>
            }
          />
          <TooltipContent>{full ? t("Leave full screen") : t("Full screen")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label={t("Close the desktop")} onClick={onClose}>
                <X />
              </Button>
            }
          />
          <TooltipContent>{t("Close the desktop")}</TooltipContent>
        </Tooltip>
      </div>

      {typing && live ? (
        <form
          className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            type(typed)
            setTyped("")
          }}
        >
          <Input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={t("Text to type where the cursor is")}
            aria-label={t("Text to type where the cursor is")}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-8 min-w-40 flex-1"
          />
          <Button type="submit" size="sm" disabled={!typed}>
            {t("Type it")}
          </Button>
          {(["Enter", "Backspace", "Tab", "Escape"] as const).map((key) => (
            <Button key={key} type="button" variant="outline" size="sm" onClick={() => press(key)}>
              {t(key === "Escape" ? "Esc" : key === "Backspace" ? "⌫" : key)}
            </Button>
          ))}
        </form>
      ) : null}

      <div className="relative min-h-0 flex-1 bg-black/90">
        <div ref={screen} className="absolute inset-0" data-machine-screen />
        {status === "closed" ? (
          <div className="bg-card/95 absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <Unplug className="text-muted-foreground size-8" />
            <p className="text-sm">{why ? t(why) : t("The desktop is closed.")}</p>
            <Button variant="outline" size="sm" onClick={onClose}>
              <ArrowLeft />
              {t("Back to the machine")}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
