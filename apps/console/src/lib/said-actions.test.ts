/* What a message of the conversation offers, held to the end of the conversation.
 *
 *     pnpm test         (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  askedBefore,
  attachedTo,
  conversationLink,
  endsOf,
  markdownOf,
  ticketFrom,
  titleFrom,
  TITLE,
  type SaidMessage,
} from "./said-actions.ts"

const you = (id: string, text: string, files: string[] = []): SaidMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", content: text }],
  metadata: { ponos: { role: "you", attachments: files.map((file) => ({ id: file })) } },
})
const ponos = (id: string, role = "workspace", text = "Done."): SaidMessage => ({
  id,
  role: "assistant",
  parts: [
    { type: "thinking", content: "hmm" },
    { type: "text", content: text },
    { type: "tool-call", content: "ls" },
    { type: "text", content: "## And then" },
  ],
  metadata: { ponos: { role } },
})

test("an answer is copied as its Markdown, its steps and thoughts left out", () => {
  assert.equal(markdownOf(ponos("a")), "Done.\n\n## And then")
  assert.equal(markdownOf(you("u", "  hello  ")), "hello")
})

test("only your last message is edited, and only a last turn that went wrong is tried again", () => {
  assert.deepEqual(endsOf([]), { editable: "", retryable: "" })
  assert.deepEqual(endsOf([you("u1", "a"), ponos("a1"), you("u2", "b"), ponos("a2")]), {
    editable: "u2",
    retryable: "",
  })
  assert.deepEqual(endsOf([you("u1", "a"), ponos("a1", "error")]), { editable: "u1", retryable: "a1" })
  assert.deepEqual(endsOf([you("u1", "a"), ponos("a1", "stopped")]), { editable: "u1", retryable: "a1" })
  // A failed turn under an earlier message is not the end any more.
  assert.deepEqual(endsOf([you("u1", "a"), ponos("a1", "error"), you("u2", "b")]), {
    editable: "u2",
    retryable: "",
  })
  // An error said apart from the role still counts.
  const failed: SaidMessage = { ...ponos("a1"), metadata: { ponos: { role: "workspace", error: "boom" } } }
  assert.equal(endsOf([you("u1", "a"), failed]).retryable, "a1")
})

test("a turn tried again sends the message it answered, with its files", () => {
  const messages = [you("u1", "a"), ponos("a1"), you("u2", "b", ["f1"]), ponos("a2", "error")]
  assert.equal(askedBefore(messages, "a2")?.id, "u2")
  assert.deepEqual(attachedTo(askedBefore(messages, "a2")!), ["f1"])
  assert.equal(askedBefore(messages, "u1"), undefined)
  assert.equal(askedBefore(messages, "nowhere"), undefined)
})

test("a ticket's title is the answer's first line, without its marks, cut at a sentence", () => {
  assert.equal(titleFrom("## **Fix** the `login` page\n\nBecause."), "Fix the login page")
  assert.equal(titleFrom("\n\n- Add a [retry](https://x.y) button. Then test it."), "Add a retry button")
  assert.equal(titleFrom("| a | b |\n|---|---|"), "| a | b |")
  assert.equal(titleFrom("Here is the plan:\n1. one"), "Here is the plan")
  assert.equal(titleFrom(""), "")
  const long = titleFrom("word ".repeat(40))
  assert.ok(long.length <= TITLE && long.endsWith("…"), long)
})

test("a ticket made from an answer carries it, and the conversation under it", () => {
  const link = conversationLink("https://ponos.example", "0123456789ab")
  assert.equal(link, "https://ponos.example/?chat=0123456789ab")
  const made = ticketFrom("Do it.\n\nNow.", link, "From the conversation")
  assert.equal(made.title, "Do it")
  assert.equal(made.body, "Do it.\n\nNow.\n\n---\n\n[From the conversation](https://ponos.example/?chat=0123456789ab)")
})
