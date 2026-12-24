import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, test, vi } from "vitest"

import { ContextStep } from "./context-step"

/* The context step: the questions only over nothing, the text shown before it
 * is saved, and nothing that looks like a key kept in the browser. */

const world = vi.hoisted(() => ({ text: "", sent: [] as string[] }))

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    context: async () => ({ text: world.text, page: "context", editable: true }),
    saveContext: async (text: string) => {
      world.sent.push(text)
      return { ok: true, text }
    },
  },
}))

beforeEach(() => {
  world.text = ""
  world.sent = []
  sessionStorage.clear()
})

const who = () => screen.findByLabelText("Who are you, and what do you do?")
const button = (name: string) => screen.getByRole("button", { name })

test("the answers are shown as one text, changed by hand, and only then saved", async () => {
  const onNext = vi.fn()
  render(<ContextStep onNext={onNext} />)
  expect(((await who()) as HTMLTextAreaElement).value).toBe("")
  expect(button("Continue")).toHaveProperty("disabled", true)
  await userEvent.type(await who(), "A baker.")
  await userEvent.click(button("Continue"))
  expect(world.sent).toEqual([])
  await userEvent.type(screen.getByLabelText("The text Ponos will read"), " Early.")
  // Going back would lose what was added by hand: it is asked first.
  await userEvent.click(button("Back to the questions"))
  await userEvent.click(screen.getByRole("button", { name: /Cancel/ }))
  await userEvent.click(button("Save"))
  expect(world.sent).toEqual(["## Who I am and what I do\n\nA baker. Early."])
  expect(onNext).toHaveBeenCalledOnce()
  expect(sessionStorage.length).toBe(0)
})

test("a context that exists is shown to be changed, and left as it is when nothing changed", async () => {
  world.text = "Already here."
  const onNext = vi.fn()
  render(<ContextStep onNext={onNext} />)
  expect(((await screen.findByLabelText("The text Ponos will read")) as HTMLTextAreaElement).value).toBe("Already here.")
  expect(screen.queryByText("Who are you, and what do you do?")).toBeNull()
  await userEvent.click(button("Continue"))
  expect(world.sent).toEqual([])
  expect(onNext).toHaveBeenCalledOnce()
})

test("what looks like a key is said, and not kept in the browser", async () => {
  render(<ContextStep onNext={() => undefined} />)
  await userEvent.type(await who(), "Hello")
  expect(sessionStorage.length).toBe(1)
  await userEvent.type(await who(), " password: hunter22")
  expect(screen.getByRole("alert").textContent).toContain("looks like a password")
  expect(sessionStorage.length).toBe(0)
})
