import { render, screen } from "@testing-library/react"
import { expect, test } from "vitest"

import { Conversation } from "../src/index.ts"

test("a conversation says its words and what the application adds, in the application's language", () => {
  render(
    <Conversation
      messages={[
        { id: "1", role: "user", text: "Bonjour" },
        { id: "2", role: "assistant", text: "Oui ?" },
      ]}
      labels={{ conversation: "Conversation", user: "Vous", assistant: "Ponos" }}
      extra={(message) => message.role === "assistant" && <em>PON-1</em>}
    />,
  )
  expect(screen.getByRole("list", { name: "Conversation" }).children).toHaveLength(2)
  expect(screen.getByRole("listitem", { name: "Vous" }).textContent).toBe("Bonjour")
  expect(screen.getByRole("listitem", { name: "Ponos" }).textContent).toBe("Oui ?PON-1")
})
