import { expect, test } from "vitest"

import { bare } from "../src/index.ts"

// tests/test_ids.py, `a_page_identifier_is_bare_however_it_was_given`.
test("a page identifier is bare however it was given", () => {
  const id = "402451680af48192b424d96f83aa3e7b"
  expect(bare("40245168-0af4-8192-b424-d96f83aa3e7b")).toBe(id)
  expect(bare(` ${id}\n`)).toBe(id)
  expect(bare(id)).toBe(id)
  expect(bare(null)).toBe("")
  expect(bare("")).toBe("")
})
