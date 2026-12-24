import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"

import { Markdown } from "../src/index.ts"
import { copy, draw } from "./kit.tsx"

/* A fenced block, as every Markdown draws it: what it is written
 * in over it, a button that copies it, and its words coloured once the
 * highlighter has come — never held back waiting for it. */

const fence = (language: string, code: string) => `Before\n\n\`\`\`${language}\n${code}\n\`\`\`\n\nAfter`

beforeEach(() => vi.clearAllMocks())

describe("a code block", () => {
  test("says its language, and copies its code to the character", async () => {
    draw(<Markdown text={fence("ts", 'const a = "b"\n  return a')} />)
    expect(screen.getByText("ts")).toBeTruthy()
    const button = screen.getByRole("button", { name: "Copy the code" })
    await act(async () => fireEvent.click(button))
    expect(copy).toHaveBeenCalledWith('const a = "b"\n  return a')
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy()
  })

  test("a refused clipboard does not say Copied", async () => {
    copy.mockResolvedValueOnce(false)
    draw(<Markdown text={fence("", "ls")} />)
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy the code" })))
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull()
  })

  test("its words are there at once, then coloured", async () => {
    const { container } = draw(<Markdown text={fence("python", "def f():\n    return None  # x")} />)
    const code = container.querySelector("pre code") as HTMLElement
    expect(code.textContent).toBe("def f():\n    return None  # x")
    await waitFor(() => expect(code.querySelector(".text-glory")?.textContent).toBe("def"))
    expect(code.textContent).toBe("def f():\n    return None  # x")
    expect(code.querySelector(".italic")?.textContent).toBe("# x")
  })

  test("without a language, nothing is said over it and nothing is coloured", async () => {
    const { container } = draw(<Markdown text={fence("", "plain text")} />)
    const block = container.querySelector("[data-slot=code-block]") as HTMLElement
    expect(block.getAttribute("data-language")).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(block.querySelectorAll("pre span")).toHaveLength(0)
  })

  test("the text around it is drawn as before", () => {
    draw(<Markdown text={fence("sh", "ls")} />)
    expect(screen.getByText("Before")).toBeTruthy()
    expect(screen.getByText("After")).toBeTruthy()
  })

  test("offers no copy where the application has no clipboard to give", () => {
    draw(<Markdown text={fence("sh", "ls")} />, { copy: undefined })
    expect(screen.queryByRole("button")).toBeNull()
  })
})

const reads = (line: string) => line.startsWith("[capture")

test("a line of the application's own is drawn by it, among the rest", () => {
  draw(<Markdown text={"Before\n\n[capture 12]"} />, { ownLine: { reads, draw: (line) => <em>{line.slice(1, -1)}</em> } })
  expect(screen.getByText("capture 12").tagName).toBe("EM")
  expect(screen.getByText("Before")).toBeTruthy()
})

test("outside a provider, a component says what it lacks", () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  expect(() => render(<Markdown text="Hello" />)).toThrow(/ChatProvider/)
})
