import { fileURLToPath } from "node:url"
import { createContext, runInContext } from "node:vm"

import { build } from "vite"
import { expect, test } from "vitest"

const ENTRY = fileURLToPath(new URL("../src/index.ts", import.meta.url))

// The shared half is what Ponos Chat puts in a page. Bundled for one, then run where
// there is no `process`, no `Buffer`, no `require`: only what the language itself has.
test("the shared package is bundled for a browser and runs without Node", async () => {
  const modules: string[] = []
  const built = await build({
    configFile: false,
    logLevel: "silent",
    plugins: [{ name: "listed", moduleParsed: ({ id }) => void modules.push(id) }],
    build: { write: false, minify: false, lib: { entry: ENTRY, formats: ["iife"], name: "core" } },
  })
  expect(modules.filter((id) => /browser-external|^node:|smol-toml|\/src\/agent\//.test(id))).toEqual([])
  const [output] = [built].flat()
  if (!output || !("output" in output)) throw new Error("nothing was built")
  const { code } = output.output[0]
  const said: unknown = runInContext(
    `${code}; [
      core.bare("ab-cd"),
      new core.Voice("fr").count(2, "step"),
      core.masked("password=hunter22"),
      core.Ticket.parse({ id: "a" }).status,
      core.parseTimestamp("2026-09-14T09:12").toISOString(),
      core.assembleContext({ standing: "Moi." }),
    ].join("|")`,
    createContext({}),
  )
  expect(said).toBe(
    "abcd|2 étapes|password=••••••|draft|2026-09-14T09:12:00.000Z|# Who you are working for\n\nMoi.\n\n",
  )
})
