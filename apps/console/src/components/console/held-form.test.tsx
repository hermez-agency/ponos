import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect, test } from "vitest"

import { Held, HeldForm, area, choice, line } from "./held-form"

/* The console's small forms: the page lays the fields out, the package holds
 * what is typed. What is asked here is what each of those forms counts on. */

interface Draft {
  name: string
  kind: string
  body: string
}

const FIELDS = {
  name: { label: "Name", controller: line() },
  kind: { label: null, controller: choice({ said: "Kind" }) },
  body: { label: "Body", controller: area() },
}

const KINDS = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
]

const EMPTY: Draft = { name: "", kind: "a", body: "" }

function draw(send: (data: Draft) => Promise<void> | void) {
  render(
    <HeldForm<Draft>
      data-slot="small"
      inputs={FIELDS}
      data={EMPTY}
      onSubmit={async (data, held) => {
        await send(data)
        held.set({ name: "", body: "" })
      }}
    >
      {({ data, busy }) => (
        <>
          <Held name="name" />
          <Held name="kind" valueOptions={KINDS} />
          {data.kind === "b" ? <Held name="body" /> : null}
          <button type="submit" disabled={busy || !data.name}>
            Send
          </button>
        </>
      )}
    </HeldForm>
  )
}

test("what is typed is sent, and the form is emptied of what the page empties", async () => {
  const sent: Draft[] = []
  draw((data) => void sent.push(data))
  const button = screen.getByRole<HTMLButtonElement>("button")
  expect(button.disabled).toBe(true)
  await userEvent.type(screen.getByLabelText("Name"), "one")
  await userEvent.selectOptions(screen.getByLabelText("Kind"), "b")
  await userEvent.type(screen.getByLabelText("Body"), "two")
  await userEvent.click(button)
  await waitFor(() => expect(sent).toEqual([{ name: "one", kind: "b", body: "two" }]))
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe(""))
  expect(screen.getByLabelText<HTMLSelectElement>("Kind").value).toBe("b")
})

test("Enter in a field sends, and a refusal is said under the field it is about", async () => {
  draw(() => Promise.reject({ violations: [{ propertyPath: "name", message: "Taken." }] }))
  await userEvent.type(screen.getByLabelText("Name"), "one{Enter}")
  expect((await screen.findByRole("alert")).textContent).toBe("Taken.")
  // Typed again, the refusal is about a value that is no more.
  await userEvent.type(screen.getByLabelText("Name"), "x")
  expect(screen.queryByRole("alert")).toBeNull()
  expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("onex")
})
