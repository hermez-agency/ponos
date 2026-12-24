/** Who is spoken to in the comments of a ticket: the rules of `test_conversation.py`. */

import { expect, test } from "vitest"

import {
  asComment,
  asksToResume,
  awaitingReply,
  isRelayed,
  relayedWords,
  runnerNames,
  type Spoken,
  threadsOf,
  transcript,
  withoutMention,
} from "../src/index.ts"

const ME = "bot"
const said = (text: string, { by = "you", thread = "d1", id = "" } = {}): Spoken => ({ id, text, author: by, discussion: thread })
const pending = (comments: Spoken[], mention = "") =>
  awaitingReply(comments, { me: ME, names: runnerNames(mention, "Ponos") }).map(({ last }) => last.text)

test("comments are grouped into their threads, and one with none is alone", () => {
  const grouped = threadsOf([said("le rapport", { by: ME }), said("une remarque", { thread: "d2" }), said("et pourquoi ?")])
  expect(grouped.map(({ discussion, comments }) => [discussion, comments.length])).toEqual([
    ["d1", 2],
    ["d2", 1],
  ])
  expect(grouped[0]?.last.text).toBe("et pourquoi ?")
  expect(threadsOf([said("une chose", { thread: "", id: "c1" }), said("une autre", { thread: "", id: "c2" })])).toHaveLength(2)
})

test("replying under its report is how you talk to it", () => {
  expect(pending([said("✅ Done.\nFait.", { by: ME }), said("pourquoi ce nom ?")])).toEqual(["pourquoi ce nom ?"])
})

test("naming it reaches it in a thread it never spoke in", () => {
  expect(pending([said("il faudra prévenir Marie")])).toEqual([])
  expect(pending([said("@claude tu en penses quoi ?")])).toHaveLength(1)
  expect(pending([said("@ia une idée ?")], "@ia")).toHaveLength(1)
  expect(pending([said("Ponos, une idée ?")])).toHaveLength(1)
})

test("it never answers itself, nor anybody when it does not know who it is", () => {
  const conversed = [said("✅ Done.", { by: ME }), said("pourquoi ?"), said("parce que.", { by: ME })]
  expect(pending(conversed)).toEqual([])
  expect(awaitingReply(conversed.slice(0, 2), { me: "", names: runnerNames() })).toEqual([])
})

test("its name goes from the message, only where it is a salutation", () => {
  const names = runnerNames("", "Ponos")
  for (const text of ["@claude pourquoi ?", "@claude — pourquoi ?"]) expect(withoutMention(text, names)).toBe("pourquoi ?")
  const kept = "demande à claude ce qu'il en pense"
  expect(withoutMention(kept, names)).toBe(kept)
  expect([asksToResume("@claude reprends", names), asksToResume("reprends le sujet", names)]).toEqual([true, false])
})

test("what came from a phone is yours, though the runner's hand wrote it", () => {
  const relayed = "Répondu depuis Telegram par Salva.\nOui — vas-y avec ce que tu as proposé."
  expect([isRelayed(relayed), isRelayed("Answered from Slack.\nok"), isRelayed("ok")]).toEqual([true, true, false])
  expect(relayedWords(relayed)).toBe("Oui — vas-y avec ce que tu as proposé.")
  expect(pending([said("✅ Done.", { by: ME }), said(relayed, { by: ME })])).toEqual([relayed])
})

test("a thread is told oldest first, and an answer too long for a comment is cut", () => {
  const [thread] = threadsOf([said("trop haut"), said("je regarde", { by: ME }), said("et le mobile ?")])
  if (!thread) throw new Error("no thread")
  const lines = transcript(thread, ME)
  // The last one is the message to answer, which the prompt says apart.
  expect(lines).toEqual(["them: trop haut", "you: je regarde"])
  const cut = asComment(`${"mot ".repeat(1500)}. fin`)
  expect(cut).toMatch(/\n\n\[…\] the rest was too long for a comment/)
  expect(asComment(" court ")).toBe("court")
})
