import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { KeyRound } from "lucide-react"
import { beforeEach, expect, test } from "vitest"

import { renderRouted } from "@/test/routed"

import { Held, choice, searched } from "./held-form"
import { Listed, listing, reread, together } from "./listed"

/* A list inside a page: read by the package, drawn by the page. */

interface Key {
  id: number
  name: string
}

const world = { asked: [] as Record<string, string>[], keys: [] as Key[], failing: false }

const keys = listing<Key, { keys: Key[]; total: number }>("test-keys", {
  name: "Keys",
  path: "/api/keys",
  icon: KeyRound,
  read: async (filter) => {
    world.asked.push(filter)
    if (world.failing) throw new Error("the vault is shut")
    return { keys: world.keys.filter((key) => !filter.name || key.name === filter.name), total: world.keys.length }
  },
  rows: (answer) => answer.keys,
  filters: { name: { controller: choice({ said: "Filter by name" }) } },
  bar: () => (
    <Held
      name="name"
      valueOptions={[
        { value: "", label: "Every name" },
        { value: "one", label: "One" },
      ]}
    />
  ),
})

const draw = () =>
  renderRouted(
    <Listed
      of={keys}
      filter={{ project: "p1" }}
      draw={(rows) =>
        rows.length ? (
          <ul>
            {rows.map((key) => (
              <li key={key.id}>{key.name}</li>
            ))}
          </ul>
        ) : (
          <p>nothing</p>
        )
      }
      bottom={(answer) => <p>{answer.total} in all</p>}
    />
  )

const names = () => screen.queryAllByRole("listitem").map((item) => item.textContent)

beforeEach(() => {
  world.asked = []
  world.failing = false
  world.keys = [
    { id: 1, name: "one" },
    { id: 2, name: "two" },
  ]
})

test("the rows are the page's to draw, with what the answer says beside them", async () => {
  draw()
  await waitFor(() => expect(names()).toEqual(["one", "two"]))
  expect(screen.getByText("2 in all")).toBeTruthy()
  expect(world.asked[0]).toMatchObject({ project: "p1" })
})

test("a filter is asked of the server, what the list is held to with it", async () => {
  draw()
  await waitFor(() => expect(names()).toHaveLength(2))
  await userEvent.selectOptions(screen.getByLabelText("Filter by name"), "one")
  await waitFor(() => expect(names()).toEqual(["one"]))
  expect(world.asked.at(-1)).toMatchObject({ project: "p1", name: "one" })
})

test("a write asks again, and an empty list is the page's to say", async () => {
  draw()
  await waitFor(() => expect(names()).toHaveLength(2))
  world.keys = []
  act(() => reread(keys))
  expect(await screen.findByText("nothing")).toBeTruthy()
})

test("a list that cannot be read says why, and is asked again", async () => {
  world.failing = true
  draw()
  expect((await screen.findByRole("alert")).textContent).toContain("the vault is shut")
  world.failing = false
  await userEvent.click(screen.getByRole("button", { name: "Try again" }))
  await waitFor(() => expect(names()).toHaveLength(2))
})

test("two lists of one answer make one request, and a later read another", async () => {
  let asked = 0
  const read = together(async () => ++asked)
  expect(await Promise.all([read(), read()])).toEqual([1, 1])
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(await read()).toBe(2)
})

test("the answer to an earlier filter is not drawn while a search is typed", async () => {
  const answers: { asked: Record<string, string>; give: (names: string[]) => void }[] = []
  const slow = listing<Key, { keys: Key[] }>("test-slow", {
    name: "Slow",
    path: "/api/slow",
    icon: KeyRound,
    read: (asked) =>
      new Promise((resolve) => {
        answers.push({ asked, give: (given) => resolve({ keys: given.map((name, id) => ({ id, name })) }) })
      }),
    rows: (answer) => answer.keys,
    filters: { search: { controller: searched({ said: "Search the keys" }) } },
    bar: () => <Held name="search" />,
  })
  renderRouted(<Listed of={slow} draw={(rows) => rows.map((key) => <li key={key.id}>{key.name}</li>)} />)
  await waitFor(() => expect(answers).toHaveLength(1))
  await act(async () => answers[0].give(["one"]))
  await waitFor(() => expect(names()).toEqual(["one"]))

  act(() => reread(slow))
  await waitFor(() => expect(answers).toHaveLength(2))
  await userEvent.type(await screen.findByLabelText("Search the keys"), "o")
  await act(async () => answers[1].give(["another", "one"]))
  expect(names()).toEqual(["one"])

  await waitFor(() => expect(answers).toHaveLength(3))
  expect(answers[2].asked).toMatchObject({ search: "o" })
  expect(names()).toEqual(["one"])
  await act(async () => answers[2].give(["two"]))
  await waitFor(() => expect(names()).toEqual(["two"]))
})
