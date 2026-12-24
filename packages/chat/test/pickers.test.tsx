import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect, test, vi } from "vitest"

import { AttachedGallery, History, ModelPicker, type ChatFile } from "../src/index.ts"
import { draw } from "./kit.tsx"

/* What is chosen or opened from a list: a model, a conversation, a file. */

const groups = [
  { key: "own", heading: "Ours", models: [{ id: "", name: "Default" }] },
  {
    key: "sold",
    heading: "Sold",
    models: [
      {
        id: "acme/large",
        name: "Large",
        detail: { text: "$3 / $15", title: "Read / written" },
        warning: { text: "no tools", title: "Cannot use tools" },
      },
    ],
  },
  { key: "none", heading: "Nobody's", models: [] },
]

test("a model is shown by its name, with its id, its price and what it lacks, and picked by its id", async () => {
  const onPick = vi.fn()
  draw(
    <ModelPicker
      label="Default"
      open
      onOpenChange={() => {}}
      value=""
      groups={groups}
      reading={false}
      onPick={onPick}
      footer={<p>More of them</p>}
    />
  )
  const large = screen.getByRole("option", { name: /Large/ })
  expect(within(large).getByText("acme/large").getAttribute("title")).toBe("acme/large")
  expect(within(large).getByText("$3 / $15").getAttribute("title")).toBe("Read / written")
  expect(within(large).getByText("no tools")).toBeTruthy()
  expect(screen.queryByText("Nobody's")).toBeNull()
  expect(screen.getByText("More of them")).toBeTruthy()

  await userEvent.click(large)
  await userEvent.click(screen.getByRole("option", { name: "Default" }))
  expect(onPick.mock.calls).toEqual([["acme/large"], [""]])
})

test("the list says when it is being read, and when nothing is called that", async () => {
  const list = { label: "Default", open: true, onOpenChange: () => {}, value: "", onPick: () => {} }
  const { rerender } = draw(<ModelPicker {...list} groups={[]} reading />)
  expect(screen.getByText("Reading the models…")).toBeTruthy()
  rerender(<ModelPicker {...list} groups={groups} reading={false} />)
  await userEvent.type(screen.getByPlaceholderText("Search a model…"), "zzz")
  expect(screen.getByText("No such model")).toBeTruthy()
})

const history = {
  current: "a",
  when: ({ id }: { id: string }) => `the day of ${id}`,
  onPick: () => {},
}

test("the conversations are asked for when the menu opens, and the one on the screen is told apart", async () => {
  const onOpenChange = vi.fn()
  const onPick = vi.fn()
  draw(
    <History
      {...history}
      conversations={[
        { id: "a", title: "" },
        { id: "b", title: "The other" },
      ]}
      onOpenChange={onOpenChange}
      onPick={onPick}
      mark={({ id }) => <i>{`mark of ${id}`}</i>}
      footer={<a href="/all">All of them</a>}
    />
  )
  expect(onOpenChange).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole("button", { name: "Conversations" }))
  const [here, other] = await screen.findAllByRole("menuitem")
  expect(onOpenChange).toHaveBeenCalledWith(true)
  expect(here?.textContent).toBe("Untitled conversationthe day of a · open")
  expect(here?.getAttribute("aria-current")).toBe("true")
  expect(other?.textContent).toBe("The othermark of bthe day of b")
  expect(screen.getByText("All of them")).toBeTruthy()
  if (other) await userEvent.click(other)
  expect(onPick).toHaveBeenCalledWith({ id: "b", title: "The other" })
})

test("the history says it is being read, that it is empty, or why it could not be", async () => {
  const { rerender } = draw(<History {...history} conversations={null} elsewhere="busy" />)
  const button = screen.getByRole("button", { name: "Conversations" })
  expect(button.dataset.elsewhere).toBe("true")
  await userEvent.click(button)
  expect(await screen.findByText("Reading the conversations…")).toBeTruthy()
  rerender(<History {...history} conversations={[]} />)
  expect(screen.getByText("No conversation yet.")).toBeTruthy()
  rerender(<History {...history} conversations={null} problem="The server is gone" />)
  expect(screen.getByRole("alert").textContent).toBe("The server is gone")
})

test("the files of a message are served from where the application says, an image opened in full", async () => {
  const items: ChatFile[] = [
    { id: "1", name: "photo.png", kind: "image", size: 2048 },
    { id: "2", name: "notes.pdf", kind: "document", size: 2048 },
  ]
  const { container } = draw(
    <AttachedGallery
      items={items}
      align="end"
      url={({ id }) => `/files/${id}`}
      action={({ name }) => <button type="button">{`Keep ${name}`}</button>}
    />
  )
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/files/1")
  expect(container.querySelector('a[href="/files/2"]')).toBeTruthy()
  expect(screen.getAllByRole("button", { name: /^Keep/ })).toHaveLength(2)
  await userEvent.click(screen.getByRole("button", { name: "Open photo.png" }))
  expect((await screen.findByRole("dialog")).querySelector("img")?.getAttribute("src")).toBe("/files/1")
})
