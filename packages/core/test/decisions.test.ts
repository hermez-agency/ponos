/** What a card that waits on you offers, and what doing it says: the half of `test_decisions.py` that needs no console. */

import { expect, test } from "vitest"

import {
  type Blockage,
  blockageOf,
  CHOICES,
  checksState,
  choiceLabel,
  choiceTold,
  classifyStop,
  decidingChoices,
  deliveredOf,
  fixesOf,
  fixing,
  MOST_FIXES,
  parseQuestion,
  QUESTION_CATEGORIES,
  type Question,
  type Solution,
  type StopCategory,
  unblockingChoices,
  Voice,
} from "../src/index.ts"

const [en, fr] = [new Voice("en"), new Voice("fr")]
const asking = (given: Partial<Question>): Question => ({ ask: "", mode: "free", options: [], done: "", why: "", category: "", commands: [], code: "", profile: "", url: "", ...given })
const blocked = (category: StopCategory, question: Partial<Question> | null = null): Blockage => ({
  ...blockageOf([]),
  category,
  question: question && asking(question),
})
const keys = (offered: readonly Solution[]) => offered.map(({ key }) => key)
const chosen = (key: Solution["key"], column: Solution["column"], more: Partial<Solution> = {}): Solution => {
  return { key, column, needs: "", text: "", number: 0, ...more }
}

test.each([
  [fr, "Accès manquant : "],
  [en, "Missing access: "],
])("a blocked report says its category, and it is read back in either language", (voice, named) => {
  const asked = asking({
    ask: "Which token?",
    mode: "choice",
    options: ["Production", "A new one"],
    done: "branch ready",
    why: "no Cloudflare token",
    category: "access",
  })
  const report = `${voice.report(voice.verdict("blocked", asked.done), ...voice.question(asked))}\n\nWorktree kept.`
  expect(report).toContain(`${named}no Cloudflare token`)
  const found = blockageOf(["an answer", report, "a reply of yours"])
  expect(found).toMatchObject({
    category: "access",
    declared: true,
    reported: true,
    reason: "no Cloudflare token",
    done: "branch ready",
    detail: "Worktree kept.",
    question: { ask: "Which token?", options: ["Production", "A new one"] },
  })
  expect(keys(unblockingChoices(found))).toEqual(["option", "option", "done-retry", "instruct", "abandon", "other"])
})

test("a report without a category gives it away by its words, and the defaults follow", () => {
  const old = blockageOf(["🙋 Question\nWhich header, the dashboard's or the site's?"])
  expect(old).toMatchObject({ category: "question", declared: false, reported: true, reason: "Which header, the dashboard's or the site's?" })
  expect(keys(unblockingChoices(old))).toEqual(["answer", "instruct", "abandon", "other"])
  for (const [phrase, category] of [
    ["conflict-open", "conflict"],
    ["checks-red", "ci"],
    ["rebased-too-often", "conflict"],
  ] as const) {
    const reason = fr.sentence(fr.say(phrase, { base: "main", branch: "b", limit: "5 $" }))
    expect(blockageOf([fr.report(fr.verdict("blocked"), reason)]), phrase).toMatchObject({ category, reason })
  }
  expect(classifyStop(fr.say("over-ticket-budget", { limit: "5,00 $" }))).toBe("credits")
  expect(classifyStop("I need the SSH password of the server")).toBe("access")
  expect(classifyStop("Il faut que tu installes Tailscale sur ta machine")).toBe("manual")
  expect(classifyStop("too big for one ticket, split it")).toBe("split")
  expect(classifyStop("Nothing to say")).toBe("other")
})

test("a ticket set aside by hand said nothing, and every kind of stop offers something", () => {
  const aside = blockageOf(["✅ To review — PR #3\nDone."])
  expect(aside).toMatchObject({ category: "other", reported: false })
  expect(keys(unblockingChoices(aside, { models: false }))).toEqual(["retry", "instruct", "abandon", "other"])
  for (const category of QUESTION_CATEGORIES) {
    const offered = keys(unblockingChoices(blocked(category)))
    expect(offered.at(-1), category).toBe("other")
    expect(offered.length, category).toBeGreaterThanOrEqual(3)
    expect(offered.every((key) => (CHOICES.blocked as readonly string[]).includes(key))).toBe(true)
  }
})

test("a ticket too big offers its sub-tickets as a split", () => {
  const offered = unblockingChoices(blocked("split", { ask: "Split?", mode: "choice", options: ["The API", "The page"] }))
  expect(keys(offered)).toEqual(["split", "instruct", "abandon", "other"])
  expect(offered[0]).toMatchObject({ text: "The API\nThe page", column: "done", needs: "titles" })
})

test("a question that proposes to close the ticket offers to close it at once", () => {
  for (const ask of ["C'est un doublon de #12 : je le clos ?", "Nothing to do here — close it?"]) {
    const offered = unblockingChoices(blocked("question", { ask, mode: "yes-no" }))
    expect(keys(offered).slice(0, 3), ask).toEqual(["yes", "close", "answer"])
    expect(offered[1]).toMatchObject({ column: "done", needs: "" })
  }
  expect(choiceTold(fr, chosen("close", "done"))).toEqual(["Décision : oui, clos-le — passé en terminé.", fr.say("told-close")])
  const headers = blocked("question", { ask: "Which header?", mode: "choice", options: ["A", "B"] })
  expect(keys(unblockingChoices(headers))).not.toContain("close")
  // A free answer is words.
  expect(keys(unblockingChoices(blocked("question", { ask: "Close which one?" })))).not.toContain("close")
})

test("a review report carries what to check, and the panel offers to send it back", () => {
  const caveats = ["Pas de test e2e", "Les captures restent à faire", "Le wording est à relire"]
  const url = "https://github.com/a/b/pull/3"
  const report = fr.report(fr.verdict("review", "PR #3", "2 commits"), "Ajoute un bouton.", url, ...fr.caveats(caveats))
  const found = deliveredOf([report])
  expect(found).toEqual({ summary: "Ajoute un bouton.", pullRequest: url, caveats, facts: "PR #3 · 2 commits" })
  const offered = decidingChoices(found, fr, { checks: "failed" })
  expect(keys(offered)).toEqual(["validate", "rework", "fix-ci", "add-tests", "screenshots", "caveat", "reject"])
  expect([offered[0]?.column, offered.at(-1)?.column]).toEqual(["validated", "done"])
  expect(offered[5]).toMatchObject({ number: 3, text: expect.stringContaining("Le wording est à relire") })
  const green = decidingChoices(found, fr, { checks: "passed", validate: false })
  expect(green[0]?.column).toBe("done")
  expect(keys(green)).not.toContain("fix-ci")
})

const together = (...buckets: string[]) => checksState(buckets.map((bucket) => ({ bucket })))

test("the checks of a pull request say one thing together", () => {
  expect([together("pass", "fail"), together("pass", "pending"), together("pass", "skipping"), together()]).toEqual(["failed", "pending", "passed", "none"])
})

test("rebase, resolve and fix is offered on the merge chain only", () => {
  const nothing = blocked("other")
  for (const code of [
    "merge.checks-failed",
    "merge.local-ci-failed",
    "merge.base-moving",
    "merge.refused",
    "merge.conflict-unfinished",
    "ci.rework-exhausted",
  ]) {
    const [first, ...rest] = unblockingChoices(nothing, { code })
    expect(first, code).toMatchObject({ key: "fix", column: "ready", needs: "", tried: 0, spent: false })
    expect(keys(rest)).toContain("retry")
  }
  // The choice for the conflict, if any.
  expect(unblockingChoices(nothing, { code: "merge.conflict-decision" })[0]).toMatchObject({ key: "fix", needs: "note" })
  for (const code of ["ci.billing", "access.sudo", "access.credentials", "session.question", ""]) {
    expect(keys(unblockingChoices(nothing, { code })), code).not.toContain("fix")
  }
})

test("the fix is asked for twice at most, counted on the page in either language", () => {
  const fix = fixing("merge.refused")
  if (!fix) throw new Error("no fix offered")
  const asked = [en, fr].map((voice) => choiceTold(voice, fix, "keep ours", { pullRequest: "https://github.com/a/b/pull/3" }).join("\n"))
  expect(asked[0]).toContain("https://github.com/a/b/pull/3")
  expect(asked[0]).toContain("keep ours")
  expect(fixesOf([...asked, "something else"])).toBe(MOST_FIXES)
  expect(fixing("merge.refused", fixesOf(asked))?.spent).toBe(true)
})

test("each choice is named, and says to the next session what it is to read", () => {
  const vercel = chosen("option", "ready", { text: "Vercel", number: 2 })
  expect(choiceLabel(en, vercel)).toBe("option 2, “Vercel”")
  expect(choiceTold(en, vercel)).toEqual(["Decision: option 2, “Vercel”.", "Option 2: Vercel."])
  expect(choiceTold(en, chosen("abandon", "cancelled", { needs: "note" }), "Not needed any more.")).toEqual([
    "Decision: abandoned, moved to cancelled.",
    "Not needed any more.",
  ])
  const split = chosen("split", "done", { needs: "titles" })
  expect(choiceLabel(en, split)).toBe("split into sub-tickets")
  expect(choiceLabel(en, split, { titles: ["The API", " ", "The page"] })).toBe("split into 2 tickets: The API · The page")
  expect(choiceTold(en, chosen("model", "ready", { needs: "model" }), "", { model: "opus" })[0]).toBe("Decision: run it again on opus.")
  expect(choiceTold(en, chosen("screenshots", "ready", { needs: "text" }), "Take them on mobile too.")).toEqual([
    "Decision: back to work: take the screenshots.",
    "Take them on mobile too.",
  ])
})

test("a page that stops a browser says its profile and its address, under why and read back", () => {
  const answer = [
    "J'ai ouvert LinkedIn.",
    "DONE: nothing",
    "WHY: LinkedIn demande un CAPTCHA",
    "CATEGORY: browser",
    "PROFILE: Hermez",
    "URL: <https://www.linkedin.com/checkpoint/x>",
    "QUESTION: Passe le CAPTCHA sur la machine, puis réponds « fait ».",
    "MODE: free",
    "RESULT: blocked — un CAPTCHA",
  ]
  const [profile, url] = ["hermez", "https://www.linkedin.com/checkpoint/x"]
  const asked = parseQuestion(answer.join("\n"))
  if (!asked) throw new Error("no question was read")
  expect(asked).toMatchObject({ category: "browser", profile, url })
  const other = parseQuestion("WHY: x\nCATEGORY: access\nPROFILE: hermez\nQUESTION: ?\nRESULT: blocked")
  expect(other?.profile, "a profile only on a browser block").toBe("")
  for (const [voice, named] of [[fr, "Navigateur bloqué : "], [en, "Browser blocked: "]] as const) {
    const report = voice.report(voice.verdict("blocked", asked.done), ...voice.question(asked))
    expect(report).toContain(`${named}LinkedIn demande un CAPTCHA`)
    const found = blockageOf([report])
    expect(found).toMatchObject({ category: "browser", declared: true, reason: "LinkedIn demande un CAPTCHA", profile, url })
    expect(found.question?.ask).toMatch(/^Passe le CAPTCHA/)
    expect(keys(unblockingChoices(found))).toEqual(["answer", "done-retry", "instruct", "abandon", "other"])
  }
})
