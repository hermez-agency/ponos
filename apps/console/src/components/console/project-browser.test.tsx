import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, test, vi } from "vitest"

import { api } from "@/lib/api"
import type { BrowserLive, ProjectSettings } from "@/lib/types"

import { BrowserCard } from "./project-browser"

/* The page opened on the project's profile, and what is typed into it. */

const BROWSER = { value: "ponos", own: false, missing: "", project: "Website", sites: [] } as unknown as ProjectSettings["browser"]
const LIVE = { id: "b1", project: "Website", person: true, ticket: "", waiting: "", title: "Sign in", url: "" } as unknown as BrowserLive

const draw = (browser = BROWSER) =>
  render(<BrowserCard browser={browser} saving={false} onSave={async () => {}} onChanged={() => {}} />)

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(api, "browser").mockResolvedValue({ live: [LIVE] } as never)
})

test("an address opens the browser, and a text is typed in it then emptied", async () => {
  const opened = vi.spyOn(api, "openBrowser").mockResolvedValue({} as never)
  const acted = vi.spyOn(api, "browserAct").mockResolvedValue({} as never)
  draw()
  await userEvent.type(screen.getByLabelText("Sign in here"), " https://example.com/login {Enter}")
  await waitFor(() => expect(opened).toHaveBeenCalledWith("Website", "https://example.com/login"))

  const text = () => screen.getByPlaceholderText<HTMLInputElement>("Text to type where the cursor is")
  await waitFor(() => expect(text()).toBeTruthy())
  await userEvent.type(text(), "123456{Enter}")
  await waitFor(() => expect(acted).toHaveBeenCalledWith("b1", { action: "type", text: "123456" }))
  // Emptied, and still the field the keyboard types in: the next code goes there.
  await waitFor(() => expect(text().value).toBe(""))
  await waitFor(() => expect(document.activeElement).toBe(text()))
})

test("with no browser installed, no address is taken", () => {
  draw({ ...BROWSER, missing: "no Chromium" })
  expect(screen.getByLabelText("Sign in here").matches(":disabled")).toBe(true)
})
