import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { ToolCallPartView, type ToolCallPart } from "@ponos/chat"
import { afterEach, describe, expect, test, vi } from "vitest"

import { setLanguage } from "@/lib/i18n"

import { AttachedGallery } from "./attachments"
import { ConsoleChat } from "./chat-kit"
import { Markdown } from "./markdown"

/* What the console gives the conversation's package: the plain words of a
 * step, the language, the clipboard, the line of an imported page, the library.
 * How any of it is drawn is the package's own tests' (`packages/chat/test`). */

const clipboard = vi.hoisted(() => ({ copied: [] as string[] }))
vi.mock("@/lib/clipboard", () => ({
  toClipboard: (text: string) => {
    clipboard.copied.push(text)
    return Promise.resolve(true)
  },
}))

afterEach(() => act(() => setLanguage("en")))

const call = (name: string, args: object = {}): ToolCallPart => ({
  type: "tool-call",
  id: "c1",
  name,
  arguments: JSON.stringify(args),
  state: "input-complete",
})
const step = (name: string, args?: object) => (
  <ConsoleChat>
    <ToolCallPartView part={call(name, args)} />
  </ConsoleChat>
)

describe("a step", () => {
  test("titles a file read, a browser tool, a ponos command, a plain command and an unknown tool", () => {
    const { rerender } = render(step("Read", { file_path: "a.py" }))
    expect(screen.getByText("Reads a file")).toBeTruthy()
    rerender(step("mcp__claude-in-chrome__javascript_tool"))
    expect(screen.getByText("Looks in the browser")).toBeTruthy()
    rerender(step("Bash", { command: "ponos tickets list" }))
    expect(screen.getByText("Looks in the tickets")).toBeTruthy()
    rerender(step("Bash", { command: "ls", description: "Lists the folder" }))
    expect(screen.getByText("Looks at the disk")).toBeTruthy()
    expect(screen.getByText("Lists the folder")).toBeTruthy()
    rerender(step("Grep"))
    expect(screen.getByText("Searches the code")).toBeTruthy()
    rerender(step("mcp__acme__frobnicate"))
    expect(screen.getByText("Uses a tool")).toBeTruthy()
  })

  test("is said in French once the console is", async () => {
    render(step("Read"))
    await act(() => setLanguage("fr"))
    await waitFor(() => expect(screen.getByText("Lit un fichier")).toBeTruthy())
    expect(screen.getByText("En cours")).toBeTruthy()
  })
})

describe("a page's Markdown", () => {
  test("copies its code to the console's clipboard", async () => {
    render(<Markdown text={"```sh\nls\n```"} />)
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy the code" })))
    expect(clipboard.copied).toEqual(["ls"])
  })

  test("draws the image an imported page names, and its caption alone when the board has it no more", () => {
    const block = "0123456789abcdef0123456789abcdef"
    render(<Markdown text={`Before\n[image attached to the ticket: capture.png (block ${block})]`} />)
    const image = screen.getByAltText("capture.png")
    expect(image.getAttribute("src")).toBe(`/api/files/${block}`)
    fireEvent.error(image)
    expect(screen.queryByAltText("capture.png")).toBeNull()
    expect(screen.getByText("capture.png")).toBeTruthy()
  })
})

test("a file of the conversation can be kept in the library", () => {
  render(<AttachedGallery items={[{ id: "f1", name: "spec.pdf", kind: "document", size: 2048 }] as never} align="end" />)
  expect(screen.getByRole("button", { name: "Keep in the library: spec.pdf" })).toBeTruthy()
})
