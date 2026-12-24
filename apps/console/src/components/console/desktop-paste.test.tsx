import { readFileSync } from "node:fs"

import { Composer } from "@ponos/chat"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import type { Attached, Project } from "@/lib/types"

import { ConsoleChat } from "./chat-kit"
import { PictureDialog } from "./project-picture"

/* A screenshot pasted in the desktop app, whose webview (WebKitGTK) announces
 * the paste and hands the page nothing of it: the app's script asks the app
 * for the image, and the console takes it as it takes a browser's.
 *
 * jsdom has neither `DataTransfer` nor `ClipboardEvent`, and no script can make
 * a trusted event: the script is handed a window that keeps its listener, and
 * the listener is told what WebKitGTK tells it.
 */

// As it ships; Vitest runs from `apps/console/`.
const script = readFileSync("../../desktop/tauri/src-tauri/src/paste.js", "utf8")
const invoke = vi.fn(async (_command: string): Promise<string | null> => btoa("png!"))
let listener: (event: unknown) => Promise<void>

class Transfer {
  files: File[] = []
  items = { add: (file: File) => this.files.push(file) }
  getData = () => ""
}

class Paste extends Event {
  clipboardData: Transfer
  constructor(type: string, { clipboardData, ...init }: EventInit & { clipboardData: Transfer }) {
    super(type, init)
    this.clipboardData = clipboardData
  }
}

const pasted = (target: Element, given: { files?: File[]; text?: string; isTrusted?: boolean } = {}) =>
  listener({
    target,
    isTrusted: given.isTrusted ?? true,
    clipboardData: { files: given.files ?? [], getData: () => given.text ?? "" },
  })

beforeEach(() => {
  invoke.mockClear()
  vi.stubGlobal("DataTransfer", Transfer)
  vi.stubGlobal("ClipboardEvent", Paste)
  URL.createObjectURL = vi.fn(() => "blob:pasted")
  URL.revokeObjectURL = vi.fn()
  new Function("window", script)({
    addEventListener: (_type: string, heard: typeof listener) => (listener = heard),
    __TAURI_INTERNALS__: { invoke },
  })
})
afterEach(() => vi.unstubAllGlobals())

function draw() {
  const onSend = vi.fn(async () => true)
  const upload = vi.fn(
    async (_file: File, name: string): Promise<Attached> =>
      ({ id: `id-${name}`, name, kind: "image", size: 4 }) as Attached
  )
  render(
    <ConsoleChat>
      <Composer busy={false} placeholder="Write" upload={upload} onSend={onSend} />
    </ConsoleChat>
  )
  return { onSend, upload, field: screen.getByRole("textbox", { name: "Write" }) as HTMLTextAreaElement }
}

test("an empty paste is the screenshot the app gives, sent with the message", async () => {
  const user = userEvent.setup()
  const { field, upload, onSend } = draw()
  await pasted(field)

  expect(invoke).toHaveBeenCalledExactlyOnceWith("pasted_image")
  expect(upload).toHaveBeenCalledOnce()
  const [image, name] = upload.mock.calls[0]
  expect(image.type).toBe("image/png")
  expect(await image.text()).toBe("png!")
  expect(name).toMatch(/^screenshot-\d{6}\.png$/)
  const arrow = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement
  await waitFor(() => expect(arrow.disabled).toBe(false))
  await user.type(field, "Look{Enter}")
  expect(onSend).toHaveBeenCalledWith("Look", [expect.objectContaining({ id: `id-${name}` })])
})

test("text, a file the page was given, or an event no gesture made never asks the app", async () => {
  const { field, upload } = draw()
  await pasted(field, { text: "words" })
  await pasted(field, { files: [new File(["png!"], "image.png", { type: "image/png" })] })
  await pasted(field, { isTrusted: false })
  expect(invoke).not.toHaveBeenCalled()
  expect(upload).not.toHaveBeenCalled()
})

test("a clipboard without an image attaches nothing", async () => {
  invoke.mockResolvedValueOnce(null)
  const { field, upload } = draw()
  await pasted(field)
  expect(upload).not.toHaveBeenCalled()
})

test("a project's picture takes the app's image too", async () => {
  const none = { kind: "", src: "" } as never
  render(
    <PictureDialog
      open
      onOpenChange={vi.fn()}
      project={{ id: "p1", name: "Ponos" } as Project}
      pictures={{ cover: none, icon: none }}
      onChange={vi.fn()}
    />
  )
  await pasted(screen.getByRole("dialog"))
  await waitFor(() => expect(document.querySelector('[role="dialog"] img')?.getAttribute("src")).toBe("blob:pasted"))
})
