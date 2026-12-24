/** What a session asks and hands over, and what a reply to it means: `test_question.py`, `test_results.py`, `test_memory.py`. */

import { expect, test } from "vitest"

import {
  askedIn,
  caveatsOf,
  cleanFact,
  codeAppendix,
  decide,
  excerpt,
  extractResult,
  FACT_LIMIT,
  lessonOf,
  memoriesOf,
  parseQuestion,
  proposedMemory,
  questionTold,
  readReply,
  replyTold,
  sameWords,
  Voice,
  waitingOn,
} from "../src/index.ts"

const PR_58 =
  "J'ai vérifié la PR : build vert, vidéo de 56 s, QR code lisible.\n\n" +
  "DONE: [PR #58](https://github.com/salva/site/pull/58) prête (build ok)\n" +
  "WHY: Je n'ai pas le droit de fusionner sur main.\n" +
  "QUESTION: Qui fusionne la PR #58 ?\n" +
  "MODE: choice\n" +
  "OPTION: Tu fusionnes toi-même\n" +
  "OPTION: Tu m'autorises à fusionner\n" +
  "OPTION: On attend\n\n" +
  "RESULT: blocked — PR #58 prête, la fusion sur main est interdite dans cette session"
const COMMENT = [
  "🙋 Bloqué — [PR #58](https://github.com/salva/site/pull/58) prête (build ok)",
  "Je n'ai pas le droit de fusionner sur main.",
  "Qui fusionne la PR #58 ?",
  "1. Tu fusionnes toi-même · 2. Tu m'autorises à fusionner · 3. On attend",
].join("\n")
const CHOICE = parseQuestion(PR_58)

test("a question is read from its parts, and back from the comment it was written in", () => {
  expect(CHOICE).toMatchObject({
    ask: "Qui fusionne la PR #58 ?",
    mode: "choice",
    options: ["Tu fusionnes toi-même", "Tu m'autorises à fusionner", "On attend"],
    why: "Je n'ai pas le droit de fusionner sur main.",
  })
  expect(askedIn(COMMENT)).toMatchObject({ mode: "choice", ask: CHOICE?.ask, options: CHOICE?.options })
  expect(parseQuestion("**QUESTION:** On publie ?\n- MODE: yes/no\nRESULT: blocked — x")).toMatchObject({ ask: "On publie ?", mode: "yes-no" })
  expect(parseQuestion("RESULT: blocked — quel en-tête ?")).toBeNull()
  // An older report asked nothing that can be read, and one that is done asks nothing.
  expect([askedIn("🙋 Bloqué — Quel en-tête ?"), askedIn("✅ À relire — PR #1\nFait.")]).toEqual([null, null])
})

test("the question a ticket waits on is its last report's", () => {
  expect(waitingOn([COMMENT, "2"])?.mode).toBe("choice")
  expect(waitingOn([COMMENT, "2", "✅ À relire — PR #58\nFait."])).toBeNull()
})

test("an answer is read as the option it names, whatever its shape", () => {
  for (const [text, option] of [
    ["2", 2],
    ["la 2", 2],
    ["2.", 2],
    ["#3", 3],
    ["option 1", 1],
    ["la deuxième", 2],
    ["2, mais sans déployer", 2],
    ["on attend", 3],
    ["Option 2 : Tu m'autorises à fusionner.", 2],
  ] as const) {
    expect(readReply(text, CHOICE), text).toMatchObject({ kind: "option", option })
  }
  expect(readReply("2", CHOICE).label).toBe("Tu m'autorises à fusionner")
  for (const text of ["5", "un détail : attends lundi"]) expect(readReply(text, CHOICE).kind).toBe("free")
  const yesNo = parseQuestion("QUESTION: Je fusionne ?\nMODE: yes-no\nRESULT: blocked — x")
  expect(["oui", "ok", "Non", "2"].map((text) => readReply(text, yesNo).kind)).toEqual(["yes", "yes", "no", "free"])
  expect(readReply("https://wizaplace.example")).toMatchObject({ kind: "free", text: "https://wizaplace.example" })
  expect(["oui", "yes", "non", "no", "peut-être"].map(decide)).toEqual(["yes", "yes", "no", "no", ""])
})

test("the next run is told the question, and what the answer chose", () => {
  if (!CHOICE) throw new Error("no question")
  expect(questionTold(CHOICE)).toContain("options: 1. Tu fusionnes toi-même; 2. Tu m'autorises à fusionner; 3. On attend")
  expect(replyTold(readReply("la 2", CHOICE))).toBe("option 2, “Tu m'autorises à fusionner”")
  expect(replyTold(readReply("yes", { ...CHOICE, mode: "yes-no" }))).toBe("yes")
})

test("what a session hands over is read on the lines above its result, and nowhere else", () => {
  const answer =
    "Done.\nCAVEAT: not run on Windows\nLESSON: Run the tests with TMPDIR.\n" +
    "MEMORY: preference | global | Answers in French.\nMEMORY: project | The API is versioned in the URL.\nRESULT: ok — done"
  expect(caveatsOf(answer)).toEqual(["not run on Windows"])
  expect(lessonOf(answer)).toBe("Run the tests with TMPDIR.")
  const [first = "", second = ""] = memoriesOf(answer)
  expect(proposedMemory(first)).toEqual({ kind: "preference", scope: "global", fact: "Answers in French." })
  expect(proposedMemory(second)).toEqual({ kind: "project", scope: "project", fact: "The API is versioned in the URL." })
  expect(proposedMemory("nonsense | global | Fact.")).toEqual({ kind: "preference", scope: "global", fact: "Fact." })
  expect(proposedMemory("project |")).toBeNull()
  expect(memoriesOf("Done.\nMEMORY: a | b | c\nSome prose.\nRESULT: ok")).toEqual([])
})

test("two facts are the same whatever their case and their punctuation", () => {
  expect(sameWords("Never deploy, on Fridays!")).toBe(sameWords("never DEPLOY on_fridays"))
  expect(cleanFact(` a \n b ${"y".repeat(1000)}`)).toHaveLength(FACT_LIMIT)
})

test("a result is its block, and the rest is the report", () => {
  const answer = "<result>\nLe bouton copie.\n\n- page ticket\n</result>\n\n**What changed** — le bouton.\n\nRESULT: ok — fait"
  expect(extractResult(answer)).toEqual({ result: "Le bouton copie.\n\n- page ticket", rest: "**What changed** — le bouton.\n\nRESULT: ok — fait" })
  expect(extractResult("Fait.\n\nRESULT: ok — fait")).toEqual({ result: "", rest: "Fait.\n\nRESULT: ok — fait" })
  // Quoted inline, the format is no block.
  expect(extractResult("I write <result> then </result>.").result).toBe("")
})

test("an excerpt is the first lines, without their marks", () => {
  const text = "# Audit\n\n| Gravité | Constat |\n|---|---|\n| Haute | **XSS** |\n\n- [lien](http://x)"
  expect(excerpt(text)).toBe("Audit\nGravité · Constat\nHaute · XSS")
  expect(excerpt(text, 5)).toMatch(/• lien$/)
  expect(excerpt("x".repeat(400))).toMatch(/^x{279}…$/)
  expect(excerpt("")).toBe("")
})

test("the runner adds the files and the diff under a code result", () => {
  const names = { files: "Fichiers touchés", diff: "Voir le diff" }
  const said = codeAppendix(" a.py | 2 +-\n 1 file changed", "https://github.com/o/r/pull/7", names)
  expect(said).toContain("**Fichiers touchés**\n\n```\n a.py | 2 +-")
  expect(said).toMatch(/\[Voir le diff\]\(https:\/\/github\.com\/o\/r\/pull\/7\/files\)$/)
  expect(codeAppendix("", "", names)).toBe("")
})

test("a comment asks in the words that are read back", () => {
  if (!CHOICE) throw new Error("no question")
  const asked = new Voice("fr").question(CHOICE).join("\n")
  expect(askedIn(`🙋 Bloqué\n${asked}`)).toMatchObject({ mode: "choice", options: CHOICE.options })
})
