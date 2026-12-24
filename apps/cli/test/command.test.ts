import { expect, test } from "vitest"

import { run } from "../src/command.ts"

test("a command says its version, and a mistyped one exits as argparse does", () => {
  expect(run(["--version"])).toEqual({ code: 0, out: "ponos 0.0.0 (TypeScript)" })
  expect(run(["--versoin"]).code).toBe(2)
  expect(run(["launch"]).code).toBe(2)
})
