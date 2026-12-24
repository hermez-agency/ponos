import { expect, test } from "vitest"

import { RealStateRefused, stateDir } from "../src/index.ts"

test("the installation's state is refused, unnamed or named, however it is spelled", () => {
  const home = "/home/somebody"
  expect(() => stateDir({}, home)).toThrow(RealStateRefused)
  for (const spelled of ["/home/somebody/.local/state", "/home/somebody/x/../.local/state/"]) {
    expect(() => stateDir({ XDG_STATE_HOME: spelled }, home)).toThrow(RealStateRefused)
  }
  expect(stateDir({ XDG_STATE_HOME: "/tmp/one" }, home)).toBe("/tmp/one/ponos")
})
