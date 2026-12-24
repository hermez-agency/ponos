import * as React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect, test, vi } from "vitest"

import { ButtonLink } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/* What the console asks of its components beyond what Base UI gives: see
 * `layer.ts` and the comments of each. */

function Window({ title, children }: { title: string; children?: React.ReactNode }) {
  const [open, setOpen] = React.useState(true)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  )
}

function Drawer() {
  const [open, setOpen] = React.useState(false)
  React.useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener("drawer", show)
    return () => window.removeEventListener("drawer", show)
  }, [])
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent>
        <SheetTitle>The drawer</SheetTitle>
      </SheetContent>
    </Sheet>
  )
}

test("Escape closes the window on top, not the stranger under it", async () => {
  const user = userEvent.setup()
  // The drawer is drawn first and opened last: the order on the page is what counts.
  render(
    <>
      <Drawer />
      <Window title="The ticket" />
    </>
  )
  await screen.findByText("The ticket")
  React.act(() => void window.dispatchEvent(new Event("drawer")))
  await screen.findByText("The drawer")

  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByText("The drawer")).toBeNull())
  expect(screen.getByText("The ticket")).toBeTruthy()

  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByText("The ticket")).toBeNull())
})

test("an Escape somebody already used leaves the window open", async () => {
  const user = userEvent.setup()
  render(
    <Window title="The ticket">
      <input aria-label="Field" onKeyDown={(event) => event.key === "Escape" && event.preventDefault()} />
    </Window>
  )
  await user.click(await screen.findByLabelText("Field"))
  await user.keyboard("{Escape}")
  expect(screen.getByText("The ticket")).toBeTruthy()
})

test("a menu in a window takes Escape before it, and stops at its ends", async () => {
  const user = userEvent.setup()
  const chosen = vi.fn()
  render(
    <Window title="The ticket">
      <DropdownMenu>
        <DropdownMenuTrigger>More</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => chosen("first")}>First</DropdownMenuItem>
          <DropdownMenuItem onClick={() => chosen("last")}>Last</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Window>
  )
  const more = await screen.findByRole("button", { name: "More" })
  await user.click(more)
  await screen.findByRole("menu")
  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
  expect(screen.getByText("The ticket")).toBeTruthy()

  await user.click(more)
  await screen.findByRole("menu")
  await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}")
  expect(chosen).toHaveBeenCalledExactlyOnceWith("last")
})

test("a select says the words of what is chosen, and nothing else", () => {
  render(
    <Select value="a1" items={[{ value: "a1", label: "Website" }]}>
      <SelectTrigger aria-label="Project">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="a1">Website</SelectItem>
      </SelectContent>
    </Select>
  )
  expect(screen.getByRole("combobox", { name: "Project" }).textContent).toBe("Website")
})

test("an arrow opens the tab it goes to", async () => {
  const user = userEvent.setup()
  const onValueChange = vi.fn()
  render(
    <Tabs defaultValue="mission" onValueChange={onValueChange}>
      <TabsList>
        <TabsTrigger value="mission">Mission</TabsTrigger>
        <TabsTrigger value="result">Result</TabsTrigger>
      </TabsList>
    </Tabs>
  )
  await user.click(screen.getByRole("tab", { name: "Mission" }))
  await user.keyboard("{ArrowRight}")
  await waitFor(() => expect(onValueChange.mock.calls.map(([value]) => value)).toEqual(["result"]))
})

test("a tooltip describes its button while it is open", async () => {
  const user = userEvent.setup()
  render(
    <Tooltip>
      <TooltipTrigger render={<button type="button">Journal</button>} />
      <TooltipContent>What Ponos did</TooltipContent>
    </Tooltip>
  )
  const button = screen.getByRole("button", { name: "Journal" })
  expect(button.getAttribute("aria-describedby")).toBeNull()
  await user.hover(button)
  const bubble = await screen.findByRole("tooltip")
  expect(button.getAttribute("aria-describedby")).toBe(bubble.id)
})

test("a link that looks like a button is still a link", () => {
  render(<ButtonLink variant="outline" render={<a href="/journal">Journal</a>} />)
  const link = screen.getByRole("link", { name: "Journal" })
  expect(link.getAttribute("data-slot")).toBe("button")
  expect(screen.queryByRole("button")).toBeNull()
})

test("a window has the keyboard as soon as it is there", async () => {
  render(
    <Window title="The palette">
      <button type="button" disabled>
        Off
      </button>
      <input aria-label="Search" />
    </Window>
  )
  // Before any frame: only what React and a microtask do.
  await React.act(async () => undefined)
  expect(document.activeElement).toBe(screen.getByLabelText("Search"))
})

test("an arrow pressed in a window reaches the page", async () => {
  const user = userEvent.setup()
  const heard = vi.fn()
  document.addEventListener("keydown", heard)
  render(<Window title="The panel" />)
  await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true))
  await user.keyboard("{ArrowUp}")
  document.removeEventListener("keydown", heard)
  expect(heard).toHaveBeenCalledTimes(1)
})

test("Escape in a panel beside the page is for the window over it", async () => {
  const user = userEvent.setup()
  render(
    <>
      <Window title="The ticket" />
      <Sheet open modal={false}>
        <SheetContent role="complementary">
          <SheetTitle>The panel</SheetTitle>
          <button type="button">In the panel</button>
        </SheetContent>
      </Sheet>
    </>
  )
  screen.getByText("In the panel").focus()
  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByText("The ticket")).toBeNull())
  expect(screen.getByText("The panel")).toBeTruthy()
})
