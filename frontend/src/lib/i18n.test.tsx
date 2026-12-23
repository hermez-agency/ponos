import { act, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"

import { useFrench, useT } from "./i18n"

/* French fetched for one part of the page is said by the parts beside it too:
 * the settings' « Show keys » stayed in English next to the search that had
 * fetched its French. */

// Before the import, which reads the language as it loads — and an import at the
// top, because its time there is not taken from the test's own five seconds.
vi.hoisted(() => localStorage.setItem("ponos-language", "fr"))

test("a part that asked for nothing is drawn again when another's words arrive", async () => {
  let arrive = (_: Record<string, string>) => {}
  const words = () => new Promise<Record<string, string>>((resolve) => (arrive = resolve))
  function Asks() {
    useFrench(words)
    return null
  }
  function Beside() {
    return <p>{useT()("A sentence fetched late")}</p>
  }
  render(
    <>
      <Asks />
      <Beside />
    </>
  )
  expect(screen.getByText("A sentence fetched late")).toBeTruthy()
  await act(async () => arrive({ "A sentence fetched late": "Une phrase arrivée après" }))
  expect(screen.getByText("Une phrase arrivée après")).toBeTruthy()
})
