import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect, test } from "vitest"

import { App } from "../example/app.tsx"
import { WORDS } from "../example/words.ts"

/* The example, in the two languages: empty, then with every shape a message
 * has. A word left in the other language is a word written in a component. */

const SAID = {
  en: { empty: "Nothing here yet. Write something.", field: "Write a message", step: /Reads a file/ },
  fr: { empty: "Rien ici pour l'instant. Écrivez quelque chose.", field: "Écrire un message", step: /Lit un fichier/ },
}

for (const language of ["en", "fr"] as const) {
  test(`the example is shown empty, then answers, in « ${language} »`, async () => {
    const words = WORDS[language]
    const said = SAID[language]
    const { container } = render(<App initial={language} />)
    expect(screen.getByRole("log", { name: words.conversation.label }).textContent).toBe(said.empty)
    expect(screen.getByRole("combobox", { name: words.models.label })).toBeTruthy()
    expect(screen.getByRole("button", { name: words.history.label })).toBeTruthy()
    expect(screen.getByRole("button", { name: words.composer.attach })).toBeTruthy()

    await userEvent.type(screen.getByRole("textbox", { name: said.field }), "Hello{Enter}")
    await waitFor(() => expect(screen.queryByText(said.empty)).toBeNull())
    expect(screen.getByLabelText(words.message.user).textContent).toBe("Hello")
    expect(screen.getByRole("button", { name: words.thinking.done })).toBeTruthy()
    expect(screen.getByRole("button", { name: said.step }).textContent).toContain(words.tool.status.done)
    expect(screen.getByRole("button", { name: words.markdown.copyCode })).toBeTruthy()

    const other = WORDS[language === "en" ? "fr" : "en"]
    for (const word of [other.composer.send, other.thinking.done, other.tool.status.done, other.markdown.copyCode])
      expect(container.innerHTML).not.toContain(word)
  })
}

test("the language is changed from the header, the conversation kept", async () => {
  render(<App />)
  await userEvent.type(screen.getByRole("textbox"), "Hello{Enter}")
  await userEvent.click(screen.getByRole("button", { name: "fr" }))
  expect(screen.getByRole("button", { name: "Réflexion" })).toBeTruthy()
  expect(screen.getByText("Hello")).toBeTruthy()
})
