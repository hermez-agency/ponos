/* The line an imported page names a file with, told from any other.
 *
 *     pnpm test         (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { attachedLine } from "./attached-line.ts"

const block = "0123456789abcdef0123456789abcdef"

test("a file a page carried is read as its block", () => {
  assert.deepEqual(attachedLine(`[image attached to the ticket: capture.png (block ${block})]`), {
    file: "image",
    label: "capture.png",
    block,
  })
  // With the word that says where the page came from, and without a caption.
  assert.deepEqual(attachedLine(`[pdf attached to the ticket (old block ${block})]`), {
    file: "pdf",
    label: "",
    block,
  })
})

test("anything else is a line like any other", () => {
  assert.equal(attachedLine("[image attached to the ticket: capture.png (block 12)]"), null)
  assert.equal(attachedLine(`See [image attached to the ticket: a.png (block ${block})]`), null)
  assert.equal(attachedLine("[a link](https://x.dev)"), null)
})
