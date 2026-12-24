import { join } from "node:path"

import { expect, test } from "vitest"

import { availableMb, freeDiskMb, isNetworkError, RESOURCES, share } from "../src/resources.ts"
import { folder, write } from "./support.ts"

test("what is available is read, and what cannot be is not known", () => {
  const at = folder()
  write(at, { meminfo: "MemTotal: 32000000 kB\nMemFree: 1 kB\nMemAvailable:    2097152 kB\n", empty: "" })
  expect([availableMb(join(at, "meminfo")), availableMb(join(at, "empty")), availableMb(join(at, "none"))]).toEqual([2048, null, null])
  // Asked of the nearest folder there is: the first ticket makes its own.
  expect(freeDiskMb(join(at, "not", "yet"))).toBe(freeDiskMb(at))
})

test("a threshold of zero switches its guard off", () => {
  const all = Number.MAX_SAFE_INTEGER
  expect([RESOURCES.shortOfMemory(0), RESOURCES.shortOfDisk(0, "/"), RESOURCES.overloaded(0)]).toEqual([null, null, null])
  expect([RESOURCES.shortOfMemory(all), RESOURCES.shortOfDisk(all, "/")]).toEqual([expect.any(Number), expect.any(Number)])
})

test.each([
  ["alone, it keeps a part for the next one", [0, 1, 4, { cores: 12, free: 64_000 }], 6],
  ["alone for good, it has them all, up to eight", [0, 1, 1, { cores: 12, free: 64_000 }], 8],
  ["side by side, they divide the cores", [0, 4, 4, { cores: 20, free: 64_000 }], 5],
  ["a small machine keeps one", [0, 4, 4, { cores: 2, free: 64_000 }], 1],
  ["short of memory, a worker a gigabyte", [0, 1, 2, { cores: 16, free: 3000 }], 2],
  ["a number written is the number given", [3, 4, 4, { cores: 20, free: 64_000 }], 3],
] as const)("test workers: %s", (_, [workers, running, concurrent, machine], given) => {
  expect(share(workers, running, concurrent, machine)).toBe(given)
})

test("a network that is away is told apart from a command that failed", () => {
  expect(isNetworkError("fatal: unable to access 'https://…': Could not resolve host: github.com")).toBe(true)
  expect(isNetworkError("error: pathspec 'x' did not match any file")).toBe(false)
})
