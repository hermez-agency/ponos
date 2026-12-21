import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"

import { Markdown } from "./markdown"

/* A fenced block, as every Markdown of the console draws it: what it is written
 * in over it, a button that copies it, and its words coloured once the
 * highlighter has come — never held back waiting for it. */

const clipboard = vi.hoisted(() => ({ copied: [] as string[], works: true }))
vi.mock("@/lib/clipboard", () => ({
  toClipboard: (text: string) => {
    if (clipboard.works) clipboard.copied.push(text)
    return Promise.resolve(clipboard.works)
  },
}))

const fence = (language: string, code: string) => `Before\n\n\`\`\`${language}\n${code}\n\`\`\`\n\nAfter`

describe("a code block", () => {
  test("says its language, and copies its code to the character", async () => {
    clipboard.copied = []
    render(<Markdown text={fence("ts", 'const a = "b"\n  return a')} />)
    expect(screen.getByText("ts")).toBeTruthy()
    const button = screen.getByRole("button", { name: "Copy the code" })
    await act(async () => fireEvent.click(button))
    expect(clipboard.copied).toEqual(['const a = "b"\n  return a'])
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy()
  })

  test("a refused clipboard does not say Copied", async () => {
    clipboard.works = false
    render(<Markdown text={fence("", "ls")} />)
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy the code" })))
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull()
    clipboard.works = true
  })

  test("its words are there at once, then coloured", async () => {
    const { container } = render(<Markdown text={fence("python", "def f():\n    return None  # x")} />)
    const code = container.querySelector("pre code")!
    expect(code.textContent).toBe("def f():\n    return None  # x")
    await waitFor(() => expect(code.querySelector(".text-glory")?.textContent).toBe("def"))
    expect(code.textContent).toBe("def f():\n    return None  # x")
    expect(code.querySelector(".italic")?.textContent).toBe("# x")
  })

  test("without a language, nothing is said over it and nothing is coloured", async () => {
    const { container } = render(<Markdown text={fence("", "plain text")} />)
    const block = container.querySelector("[data-slot=code-block]")!
    expect(block.getAttribute("data-language")).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(block.querySelectorAll("pre span")).toHaveLength(0)
  })

  test("the text around it is drawn as before", () => {
    render(<Markdown text={fence("sh", "ls")} />)
    expect(screen.getByText("Before")).toBeTruthy()
    expect(screen.getByText("After")).toBeTruthy()
  })
})
