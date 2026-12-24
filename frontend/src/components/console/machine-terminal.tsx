import * as React from "react"
import { FitAddon } from "@xterm/addon-fit"
import { Terminal } from "@xterm/xterm"
import styles from "@xterm/xterm/css/xterm.css?inline"
import { Loader2, Maximize2, Minimize2, SquareTerminal, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useShownTheme } from "@/hooks/use-theme"
import { useFrench, useT } from "@/lib/i18n"
import { doorUrl, machineWords } from "@/lib/machine"
import { cn } from "@/lib/utils"

/* A shell on the machine, in a page of the console: xterm.js on the console's
 * own WebSocket.
 *
 * The console starts the shell on a pseudo-terminal for this WebSocket and
 * hangs it up when it closes (machine.py): what is typed goes as bytes, the
 * size of the terminal as a line of JSON, and what the shell writes comes back
 * as bytes. The shell exited — `exit`, Ctrl-D — the terminal says so and stays
 * readable until it is closed. Its colours are the console's, read from the
 * page's tokens, so that it follows the theme. On a touch screen, a row of the
 * keys a phone's keyboard has not got. */

/* xterm.js's own stylesheet, put in the page when a terminal first opens:
 * imported as a file, the build would make it a second `console-*.css`. */
const styled = () => {
  if (document.getElementById("xterm-styles")) return
  const style = document.createElement("style")
  style.id = "xterm-styles"
  style.textContent = styles
  document.head.append(style)
}

// What those keys send, as a terminal sends them.
const SEQUENCES: [string, string][] = [
  ["Esc", "\x1b"],
  ["Tab", "\t"],
  ["Ctrl+C", "\x03"],
  ["Ctrl+D", "\x04"],
  ["↑", "\x1b[A"],
  ["↓", "\x1b[B"],
  ["←", "\x1b[D"],
  ["→", "\x1b[C"],
]

/** The page's colours, as xterm.js takes them. */
const themed = () => {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string) => style.getPropertyValue(name).trim()
  return {
    background: token("--card"),
    foreground: token("--card-foreground"),
    cursor: token("--primary"),
    cursorAccent: token("--card"),
    selectionBackground: token("--ring") + "55",
  }
}

export function MachineTerminal({
  pass,
  onClose,
  className,
}: {
  /** What the confirmation got back: spent by the connection. */
  pass: string
  onClose: () => void
  className?: string
}) {
  const t = useT()
  useFrench(machineWords)
  const theme = useShownTheme()
  const frame = React.useRef<HTMLDivElement>(null)
  const host = React.useRef<HTMLDivElement>(null)
  const terminal = React.useRef<Terminal | null>(null)
  const socket = React.useRef<WebSocket | null>(null)
  const [status, setStatus] = React.useState<"connecting" | "connected" | "closed">("connecting")
  const [full, setFull] = React.useState(false)

  React.useEffect(() => {
    const target = host.current
    if (!target) return
    styled()
    const term = new Terminal({
      cursorBlink: true,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontSize: 13,
      scrollback: 5000,
      theme: themed(),
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(target)
    fit.fit()
    terminal.current = term
    const encoder = new TextEncoder()
    const ws = new WebSocket(doorUrl("terminal", pass, `&columns=${term.cols}&rows=${term.rows}`))
    ws.binaryType = "arraybuffer"
    socket.current = ws
    ws.onopen = () => {
      setStatus("connected")
      term.focus()
    }
    ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) term.write(new Uint8Array(event.data))
      else term.write(String(event.data))
    }
    ws.onclose = () => {
      setStatus("closed")
      term.write(`\r\n\x1b[2m${t("— the shell is closed —")}\x1b[0m\r\n`)
    }
    const typed = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(encoder.encode(data))
    })
    const resized = term.onResize(({ cols, rows }) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ resize: [cols, rows] }))
    })
    const observer = new ResizeObserver(() => {
      try {
        fit.fit()
      } catch {
        // Hidden for a moment: measured again when it is shown.
      }
    })
    observer.observe(target)
    return () => {
      observer.disconnect()
      typed.dispose()
      resized.dispose()
      ws.onclose = null
      ws.close()
      term.dispose()
      terminal.current = null
      socket.current = null
    }
    // `t` is the language at the time of opening; a terminal is not rebuilt when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pass])

  React.useEffect(() => {
    if (terminal.current) terminal.current.options.theme = themed()
  }, [theme])

  React.useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === frame.current)
    document.addEventListener("fullscreenchange", changed)
    return () => document.removeEventListener("fullscreenchange", changed)
  }, [])

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void frame.current?.requestFullscreen?.().catch(() => undefined)
  }

  const send = (sequence: string) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(new TextEncoder().encode(sequence))
    terminal.current?.focus()
  }

  return (
    <div
      ref={frame}
      data-machine-terminal={status}
      className={cn(
        "bg-card flex min-h-0 flex-col overflow-hidden rounded-lg border",
        full && "rounded-none border-0",
        className
      )}
    >
      <div className="flex items-center gap-1 border-b px-2 py-1.5">
        <span className="text-muted-foreground mr-auto flex items-center gap-2 px-1 text-xs">
          {status === "connecting" ? <Loader2 className="size-3.5 animate-spin" /> : <SquareTerminal className="size-3.5" />}
          {status === "connecting"
            ? t("Starting the shell…")
            : status === "connected"
              ? t("Terminal")
              : t("Disconnected")}
        </span>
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
              <Button variant="ghost" size="icon-sm" aria-label={t("Close the terminal")} onClick={onClose}>
                <X />
              </Button>
            }
          />
          <TooltipContent>{t("Close the terminal")}</TooltipContent>
        </Tooltip>
      </div>
      <div className="pointer-fine:hidden scrollbar-none flex gap-1 overflow-x-auto border-b px-2 py-1.5">
        {SEQUENCES.map(([label, sequence]) => (
          <Button
            key={label}
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 font-mono"
            disabled={status !== "connected"}
            onClick={() => send(sequence)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="min-h-0 flex-1 p-2" style={{ background: "var(--card)" }}>
        <div ref={host} className="size-full" data-machine-shell />
      </div>
    </div>
  )
}
