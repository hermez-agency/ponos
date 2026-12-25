import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect, test, vi } from "vitest"

import { DiagnosticAccess, type DiagnosticSaved } from "./project-diagnostic"

/* What a diagnostic may reach: two lines written as lists, and the machines, a list in one field. */

const SAVED = {
  mcp: ["lead-finder"],
  urls: [],
  hosts: [{ address: "deck@steamdeck.local", entry: "DECK_SSH_KEY", label: "" }],
  ready: true,
  entries: ["DECK_SSH_KEY"],
}

test("the accesses are typed, a host added and another removed, then saved whole", async () => {
  const save = vi.fn<(value: DiagnosticSaved) => Promise<void>>(async () => {})
  render(<DiagnosticAccess diagnostic={SAVED} saving={false} onSave={save} />)
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save" })
  expect(button.disabled).toBe(true)

  await userEvent.type(screen.getByLabelText("Production addresses"), "https://a.example, https://b.example")
  // Two more, one left empty: a host without an address is not written.
  await userEvent.click(screen.getByRole("button", { name: "Add a host" }))
  await userEvent.click(screen.getByRole("button", { name: "Add a host" }))
  await userEvent.type(screen.getAllByLabelText("SSH address")[1], " root@server ")
  await userEvent.type(screen.getAllByLabelText("What it is")[1], "the server")
  await userEvent.click(screen.getAllByRole("button", { name: "Remove this host" })[0])
  await userEvent.click(button)

  await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
  expect(save).toHaveBeenCalledWith({
    mcp: ["lead-finder"],
    urls: ["https://a.example", "https://b.example"],
    hosts: [{ address: "root@server", entry: "", label: "the server" }],
    ready: true,
  })
})
