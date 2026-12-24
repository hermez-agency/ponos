import { expect, test } from "vitest"

import {
  BRIEF,
  doneSection,
  historyLine,
  isReport,
  length,
  missionOf,
  pageReport,
  pageTemplate,
  prose,
  Question,
  splitPage,
  understood,
  Voice,
} from "../src/index.ts"

const [english, french] = [new Voice("en"), new Voice("fr")]

// -- tests/test_voice.py

test("a language is read down to one the runner speaks", () => {
  for (const spelling of ["fr", "FR", "fr-FR", "fr_CA", " Français ", "french"]) {
    expect(understood(spelling), spelling).toBe("fr")
  }
  for (const spelling of ["en", "English", "en-GB", "anglais", "", "klingon"]) {
    expect(understood(spelling), spelling).toBe("en")
  }
})

test("empty is not English: it is nobody decided, and the session is told nothing", () => {
  expect(new Voice("").instruction()).toBe("")
  expect(english.instruction()).not.toBe("")
  expect(french.instruction()).toContain("Write in French")
  expect(french.instruction({ reply: true })).toContain("Answer in French")
})

test("a report opens on what is expected of you, and says it in three lines", () => {
  for (const [language, verdict, expected] of [
    ["", "To review", "PR #1 · 3 commits · 18 minutes · $6.41"],
    ["fr", "À relire", "PR #1 · 3 commits · 18 minutes · 6,41 $"],
  ] as const) {
    const voice = new Voice(language)
    const report = voice.report(
      voice.verdict(
        "review",
        voice.pullRequest("https://github.com/x/y/pull/1"),
        voice.count(3, "commit"),
        ...voice.spent(1092, 6.405),
      ),
      "Le header est parti.",
      "https://github.com/x/y/pull/1",
    )
    const [first = "", ...rest] = report.split("\n")
    expect(first).toBe(`✅ ${verdict} — ${expected}`)
    expect(first.length).toBeLessThanOrEqual(80)
    expect(rest).toEqual(["Le header est parti.", "https://github.com/x/y/pull/1"])
  }
  expect(english.spent(90, 0)).toEqual(["2 minutes", ""])
  expect(english.verdict("failed")).toBe("⚠️ Failed")
})

test("a sentence a session wrote too long is cut on a word", () => {
  expect(english.brief("  two\n lines  ")).toBe("two lines")
  const cut = english.brief("ajoute la commande app:search:diagnose ".repeat(10))
  expect(length(cut)).toBeLessThanOrEqual(BRIEF)
  expect(cut).toMatch(/\S…$/)
})

test("a report is told from an answer by the mark it opens with", () => {
  expect(isReport("✅ To review — PR #1 · 2 commits")).toBe(true)
  expect(isReport("🙋 Bloqué — quel en-tête ?")).toBe(true)
  expect(isReport("Celui du dashboard, pas du site public.")).toBe(false)
  expect(isReport("ticket-runner@laptop — done.\nFait.")).toBe(false)
})

test("a measurement is rounded to something a person would say", () => {
  expect([1092, 90, 20].map((seconds) => english.minutes(seconds))).toEqual([
    "18 minutes",
    "2 minutes",
    "under a minute",
  ])
  expect(french.minutes(20)).toBe("moins d'une minute")
  expect(french.lasted(25_500)).toBe("7 h 05")
  expect(french.count(1, "block")).toBe("1 bloc")
})

test("French counts zero in the singular, and English does not", () => {
  expect([0, 1, 3].map((count) => english.count(count, "commit"))).toEqual(["0 commits", "1 commit", "3 commits"])
  expect([0, 1, 2].map((count) => french.count(count, "step"))).toEqual(["0 étape", "1 étape", "2 étapes"])
})

test("a blank nobody filled is an error, not a brace on a ticket", () => {
  expect(() => english.say("pull-request")).toThrow("{number}")
})

// -- tests/test_config.py

test("the validation line says whose decision it was", () => {
  expect(english.say("forced-validation", { kind: "Code", source: english.say("forced-by-project") })).toBe(
    "Validated automatically (Force validated: Code) — the project's setting",
  )
  expect(french.say("forced-by-ticket")).toBe("réglage du ticket")
})

// -- tests/test_kinds.py, the question as it is laid out

test("a ticket that needs sudo asks with the commands, and never a yes-no", () => {
  const asked = Question.parse({
    ask: "Lance ces commandes puis réponds « fait »",
    why: "je n'ai pas le mot de passe sudo",
    mode: "yes-no",
    code: "access.sudo",
    commands: ["sudo apt install -y tailscale", "sudo tailscale up"],
  })
  expect(asked.mode).toBe("free")
  expect(french.question(asked).slice(1)).toEqual([
    "`access.sudo`",
    "`sudo apt install -y tailscale`",
    "`sudo tailscale up`",
    "Lance ces commandes puis réponds « fait »",
  ])
  expect(Question.parse({ ask: "ok ?", mode: "yes-no", code: "whatever", commands: ["rm -rf /"] })).toMatchObject({
    code: "",
    commands: [],
    mode: "yes-no",
  })
  expect(Question.parse({ ask: "Laquelle ?", mode: "choice", options: ["une"] })).toMatchObject({
    mode: "free",
    options: [],
  })
})

// -- tests/test_ticket_page.py

test("a page reads as its mission and what was done", () => {
  const page = splitPage(
    "## Mission\n\nCorriger l'entête.\n\n## Résultat\n\nLe texte.\n\n## Ce qui a été fait\n\n" +
      "**Résultat** : ✅ corrigé\n\n### Historique\n\n- une\n- deux",
  )
  expect(page).toMatchObject({
    mission: "Corriger l'entête.",
    result: "Le texte.",
    report: "**Résultat** : ✅ corrigé",
    history: ["une", "deux"],
  })
})

test("a page written before the format is all mission", () => {
  const text = "## À faire\n\nRelire la page.\n\n### Mission secondaire\n\nGarder le logo."
  expect(splitPage(text)).toMatchObject({ mission: text, done: "" })
})

test("the second part is found however its heading was written", () => {
  for (const heading of [
    "## What was done",
    "# Ce qui a été fait",
    "### 2. Ce qui a été fait :",
    "## ce qui a été fait",
  ]) {
    expect(splitPage(`La mission.\n${heading}\nLe compte rendu.`), heading).toMatchObject({
      mission: "La mission.",
      done: "Le compte rendu.",
    })
  }
  expect(splitPage("Ce qui a été fait hier, en une ligne.").done).toBe("")
})

test("a new ticket is written with both headings", () => {
  const page = pageTemplate(french, "Écrire l'édito.")
  expect(page.startsWith("## Mission\n\nÉcrire l'édito.\n\n## Ce qui a été fait\n\n")).toBe(true)
  expect(missionOf(page)).toBe("Écrire l'édito.")
  expect(pageTemplate(french).startsWith("## Mission\n\n## Ce qui a été fait")).toBe(true)
  expect(missionOf(pageTemplate(french))).toBe("")
})

test("a report says the result, the pull request, the report and what is left to check", () => {
  const report = pageReport(french, {
    status: "done",
    summary: "entête corrigé",
    pullRequest: "https://github.com/x/y/pull/3",
    answer:
      "**Ce qui a changé** : l'entête.\n\n**Vérifié** : `npm test`, vert.\n\n" +
      "<result>\nLe livrable.\n</result>\n\nCAVEAT: le rendu mobile\nRESULT: ok — entête corrigé",
    caveats: ["le rendu mobile"],
  })
  expect(report.split("\n")[0]).toBe("**Résultat** : ✅ entête corrigé")
  expect(report).toContain("**Pull request** : https://github.com/x/y/pull/3")
  expect(report).toContain("**Vérifié** : `npm test`, vert.")
  expect(report).not.toMatch(/RESULT|CAVEAT|livrable/)
  expect(report.endsWith("**Reste à vérifier**\n\n- le rendu mobile")).toBe(true)
  // Written into a page, it is read back as it was.
  expect(splitPage(`La mission.\n\n${doneSection(french, report, ["une"])}`)).toMatchObject({
    report,
    history: ["une"],
  })
})

test("the lines written for the runner are not the report", () => {
  expect(
    prose("J'ai fait ceci.\n\nQUESTION: on garde ?\nMODE: yes-no\nLESSON: x\n**RESULT: blocked — ?**"),
  ).toBe("J'ai fait ceci.")
  expect(prose("RESULT: ok — rien")).toBe("")
})

test("a line of history is its date, duration, cost, result and session", () => {
  const ticket = "a".repeat(32)
  const line = historyLine(
    french,
    {
      ticket,
      started_at: "2026-11-06T09:00:00+00:00",
      ended_at: "2026-11-06T09:12:00+00:00",
      status: "done",
      reason: "entête corrigé",
      cost_usd: 1.5,
    },
    "https://ponos.example/",
  )
  expect(line.split(" · ").slice(1)).toEqual([
    "12 minutes",
    "1,50 $",
    "✅ entête corrigé",
    `[session](https://ponos.example/?view=console/tickets/read/${ticket}&tab=live)`,
  ])
})
