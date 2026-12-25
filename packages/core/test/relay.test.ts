/** An answer from a phone, written as what it was read as: `test_question.py`, `test_steering.py`. */

import { describe, expect, test } from "vitest"

import { afterwards, spelledReply } from "../src/relay.ts"
import { Question } from "../src/question.ts"
import { Voice } from "../src/voice.ts"

const [french, english] = [new Voice("fr"), new Voice("en")]
const choice = Question.parse({ ask: "Où ?", mode: "choice", options: ["Staging", "Production"] })

describe("an answer from a phone", () => {
  test("is spelled as the option it chose, and keeps what else was said", () => {
    expect(spelledReply("2", french, choice)).toEqual([french.say("relayed-option", { number: 2, option: "Production" })])
    expect(spelledReply("la 2, mais sans déployer", french, choice)).toEqual([
      french.say("relayed-option", { number: 2, option: "Production" }),
      "la 2, mais sans déployer",
    ])
  })

  test("that says yes to a choice takes none of them", () => {
    expect(spelledReply("oui", french, choice)).toEqual(["oui"])
    expect(spelledReply("oui", english, null)).toEqual([english.say("relayed-yes")])
  })
})

test("a message says by its first word that it is for after", () => {
  for (const text of ["après : la doc", "/later la doc", "Suite — la doc", "after, la doc"]) {
    expect(afterwards(text), text).toEqual({ text: "la doc", mode: "follow" })
  }
  for (const text of ["la doc après", "aftermath", "après"]) expect(afterwards(text).mode, text).toBe("steer")
})

test("a yes-no question says the two words that answer it", () => {
  const asked = Question.parse({ ask: "On publie ?", mode: "yes-no" })
  expect(french.question(asked).join("\n")).toContain("On publie ? → oui / non")
  expect(english.question(asked).join("\n")).toContain("→ yes / no")
})

const body = (voice: Voice) => voice.pullRequestBody("Fait.", "https://ponos.example/tickets/1", "s-1", 2)

test("what is written on a pull request follows the language of the runner", () => {
  expect(body(french)).not.toBe(body(english))
  for (const voice of [french, english]) expect(body(voice)).toMatch(/^Fait\.[\s\S]*https:\/\/ponos\.example\/tickets\/1[\s\S]*2 commits/)
})
