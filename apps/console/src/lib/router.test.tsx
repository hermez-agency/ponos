import * as React from "react"
import { useRouter } from "@tanstack/react-router"
import { act, screen } from "@testing-library/react"
import { expect, test } from "vitest"

import { renderRouted } from "@/test/routed"
import { ShownPage, pageAt, useLocation, useShownPage } from "./router"

const BOARD = "/?view=console/tickets/list"

test("a page is its resource, its action and its record, not what its address says of it", () => {
  expect(pageAt(`${BOARD}&q=late`)).toBe(pageAt(BOARD))
  expect(pageAt("/?view=console/projects/list")).not.toBe(pageAt(BOARD))
  expect(pageAt("/?view=console/tickets/read/1")).not.toBe(pageAt("/?view=console/tickets/read/2"))
})

let go: (href: string) => void

function Reads({ name }: { name: string }) {
  return <p data-testid={name}>{useLocation(({ searchStr }) => searchStr)}</p>
}

/** The menu, and a page that stays the board whatever the address: the next one is not made yet. */
function Kept() {
  const { history } = useRouter()
  go = (href) => history.push(href)
  const [shown] = React.useState(() => ({ page: pageAt(BOARD), last: { pathname: "/", searchStr: BOARD.slice(1) } }))
  return (
    <>
      <Reads name="menu" />
      <ShownPage value={shown}>
        <Reads name="page" />
      </ShownPage>
    </>
  )
}

const said = (name: string) => decodeURIComponent(screen.getByTestId(name).textContent ?? "")

test("the menu follows the address, the page on screen keeps its own until the next is made", async () => {
  renderRouted(<Kept />, BOARD)
  await screen.findByTestId("page")

  await act(async () => go(`${BOARD}&q=late`))
  expect(said("page")).toContain("q=late")

  await act(async () => go("/?view=console/projects/list"))
  expect(said("menu")).toContain("projects/list")
  expect(said("page")).toContain("tickets/list")
  expect(said("page")).toContain("q=late")
})

function Follows() {
  const { history } = useRouter()
  go = (href) => history.push(href)
  const { params } = useShownPage()
  return <p data-testid="drawn">{params.resourceId}</p>
}

test("the page drawn catches up with the address", async () => {
  renderRouted(<Follows />, BOARD)
  expect((await screen.findByTestId("drawn")).textContent).toBe("tickets")
  await act(async () => go("/?view=console/projects/list"))
  expect(screen.getByTestId("drawn").textContent).toBe("projects")
})
