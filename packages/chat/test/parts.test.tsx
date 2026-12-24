import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"

import {
  ChatConversation,
  ChatMessage,
  ThinkingPartView,
  ToolCallPartView,
  ToolResultPartView,
  type ChatMessageData,
  type ToolCallPart,
  type ToolResultPart,
} from "../src/index.ts"
import { draw } from "./kit.tsx"

/* What a message is made of. A step is one folded line for a call and its
 * result together, its title in the application's plain words, the technical
 * name only once it is opened. */

const describeTool = (part: ToolCallPart) => ({
  title: part.name === "Read" ? "Reads a file" : "Does something",
  subtitle: part.name === "Bash" ? "Lists the folder" : undefined,
})


function call(
  name: string,
  args: object,
  state: ToolCallPart["state"] = "input-complete"
): ToolCallPart {
  return {
    type: "tool-call",
    id: "c1",
    name,
    arguments: JSON.stringify(args),
    state,
  }
}

const answered: ToolResultPart = {
  type: "tool-result",
  toolCallId: "c1",
  content: "ok",
  state: "complete",
}

describe("a step", () => {
  test("is closed by default, with a plain title and no technical name", () => {
    draw(<ToolCallPartView part={call("Read", { file_path: "a.py" })} result={answered} />, { describeTool })
    const toggle = screen.getByRole("button", { name: /Reads a file/ })
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByText("Read")).toBeNull()
    expect(screen.queryByText(/file_path/)).toBeNull()
  })

  test("shows the arguments then the result once opened, in one item", async () => {
    draw(<ToolCallPartView part={call("Read", { file_path: "a.py" })} result={answered} />, { describeTool })
    await userEvent.click(screen.getByRole("button", { name: /Reads a file/ }))
    expect(screen.getByText("Read")).toBeTruthy()
    expect(screen.getByLabelText("Arguments of Read").textContent).toContain("a.py")
    expect(screen.getByLabelText("Result of Read").textContent).toContain("ok")
  })

  test("without anybody to describe it, a tool has a generic title, its name only once opened", async () => {
    draw(<ToolCallPartView part={call("mcp__acme__frobnicate", {})} />)
    expect(screen.getByRole("button", { name: /Uses a tool/ })).toBeTruthy()
    expect(screen.queryByText("mcp__acme__frobnicate")).toBeNull()
    await userEvent.click(screen.getByRole("button"))
    expect(screen.getByText("mcp__acme__frobnicate")).toBeTruthy()
  })

  test("wears the title and the description the application gives it", () => {
    draw(<ToolCallPartView part={call("Bash", { command: "ls" })} />, { describeTool })
    expect(screen.getByText("Does something")).toBeTruthy()
    expect(screen.getByText("Lists the folder")).toBeTruthy()
  })

  test("a failed step stays closed, with its failed badge", () => {
    const failed: ToolResultPart = {
      ...answered,
      state: "error",
      error: "boom",
    }
    draw(<ToolCallPartView part={call("Bash", { command: "false" }, "error")} result={failed} />)
    expect(screen.getByRole("button", { expanded: false })).toBeTruthy()
    expect(screen.getByText("Failed")).toBeTruthy()
    expect(screen.queryByText("boom")).toBeNull()
  })

  test("a call and its result in a message make one step", () => {
    const message: ChatMessageData = {
      id: "m",
      role: "assistant",
      parts: [call("Grep", { pattern: "x" }), answered],
    }
    const { container } = draw(<ChatMessage message={message} />)
    expect(container.querySelectorAll("[data-slot=chat-tool-call]")).toHaveLength(1)
    expect(container.querySelectorAll("[data-slot=chat-tool-result]")).toHaveLength(0)
    expect(screen.getByText("Uses a tool")).toBeTruthy()
  })
})

describe("a tool that asks", () => {
  test("is approved or denied, under the id of its request", async () => {
    const onApprove = vi.fn()
    const asking: ToolCallPart = {
      ...call("Delete", {}, "approval-requested"),
      approval: { id: "ask-1", needsApproval: true },
    }
    draw(<ToolCallPartView part={asking} onApprove={onApprove} />)
    expect(screen.getByText("Approval needed")).toBeTruthy()
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await userEvent.click(screen.getByRole("button", { name: "Deny" }))
    expect(onApprove.mock.calls).toEqual([
      ["ask-1", true],
      ["ask-1", false],
    ])
  })
})

test("a thought is folded, and said to be arriving while it does", async () => {
  draw(<ThinkingPartView part={{ type: "thinking", content: "Let me see" }} streaming />)
  const toggle = screen.getByRole("button", { name: "Thinking…" })
  expect(screen.queryByText(/Let me see/)).toBeNull()
  await userEvent.click(toggle)
  expect(screen.getByText(/Let me see/)).toBeTruthy()
})

test("a result whose content is pieces shows its words", () => {
  draw(<ToolResultPartView part={{ ...answered, content: [{ type: "text", content: "two words" }] }} toolName="Read" />)
  expect(screen.getByLabelText("Result of Read").textContent).toContain("two words")
})

test("a conversation shows what the application has for an empty one, then its messages", () => {
  const { rerender } = draw(<ChatConversation empty={<p>Nothing yet</p>} />)
  expect(screen.getByRole("log", { name: "Conversation" }).textContent).toContain("Nothing yet")
  rerender(
    <ChatConversation empty={<p>Nothing yet</p>}>
      <ChatMessage message={{ id: "u", role: "user", parts: [{ type: "text", content: "Hello" }] }} />
    </ChatConversation>
  )
  expect(screen.queryByText("Nothing yet")).toBeNull()
  expect(screen.getByLabelText("You").textContent).toContain("Hello")
})
