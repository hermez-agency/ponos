import { expect, test } from "vitest"

import {
  assembleContext,
  claimedKind,
  delivers,
  frames,
  isCode,
  type Kind,
  kindDoubt,
  type KindGuess,
  kindPrompt,
  namedKind,
  NO_KIND,
  parseKind,
  Project,
  prudentKind,
  settleKind,
  settleSubtype,
  parseSubtype,
  SUBTYPES,
  subtype,
  subtypeFromPrefix,
  subtypeOf,
  subtypePrompt,
  subtypeSection,
  titledBySubtype,
  workedIn,
} from "../src/index.ts"

function guess(kind: Kind | "", confidence: KindGuess["confidence"], alternative: Kind | "" = ""): KindGuess {
  return { ...NO_KIND, kind, confidence, alternative }
}

// -- tests/test_kinds.py

test("a classification is read out of whatever the session wrapped it in", () => {
  expect(
    parseKind(
      'Voici :\n```json\n{"type": "Publication", "reason": "Un  post.", ' +
        '"confidence": "HIGH", "alternative": "writing"}\n```',
    ),
  ).toEqual({ ...guess("publication", "high", "writing"), reason: "Un post." })
  expect(parseKind("je ne sais pas")).toEqual(NO_KIND)
  expect(parseKind('{"type": "deploy", "confidence": "sure"}')).toEqual(guess("", "low"))
  expect(parseKind('{"type": "code", "confidence": "high", "alternative": "code"}').alternative).toBe("")
})

test("a doubt is never settled by running the ticket", () => {
  expect(kindDoubt(guess("writing", "high"))).toBe("")
  expect(kindDoubt(NO_KIND)).toBe("unknown")
  expect(kindDoubt(guess("code", "low"))).toBe("unsure")
  expect(kindDoubt(guess("code", "medium"), "high")).toBe("unsure")
  expect(kindDoubt(guess("code", "low"), "low")).toBe("")
  expect(kindDoubt(guess("writing", "high", "publication"))).toBe("hesitant")
  expect(kindDoubt(guess("external", "high", "code"))).toBe("hesitant")
  expect(kindDoubt(guess("code", "high", "writing"))).toBe("")
  expect(prudentKind("writing", "publication")).toBe("publication")
  expect(prudentKind("code", "external")).toBe("external")
  expect(prudentKind("code", "writing")).toBe("code")
})

test("a doubt between code and another type takes the one that needs no commit", () => {
  for (const [kind, alternative, taken] of [
    ["code", "external", "external"],
    ["external", "code", "external"],
    ["code", "writing", "writing"],
    ["writing", "code", "writing"],
    ["code", "publication", "publication"],
  ] as const) {
    const settled = settleKind(guess(kind, "low", alternative))
    expect(settled).toMatchObject({ kind: taken, settled: "code", alternative: "" })
    expect(kindDoubt(settled)).toBe("")
  }
  const plain = guess("code", "low")
  expect(settleKind(plain)).toBe(plain)
  const risky = guess("writing", "high", "publication")
  expect(settleKind(risky)).toBe(risky)
  const asked = kindPrompt("Audit", "Ne code rien.", { project: "Site", repository: true })
  expect(asked).toContain("An audit, a review, a check or a verification is writing")
  expect(asked).toContain("Between code and another type, choose the other one")
})

test("the classification is told whether there is a repository", () => {
  const asked = kindPrompt("Le DNS", "Ajoute un CNAME.", {
    project: "Site",
    repository: false,
    comments: ["the ticket's author: c'est chez Hostinger"],
  })
  expect(asked).toContain("no code repository: it cannot be a code ticket")
  expect(asked).toContain("Ajoute un CNAME.")
  expect(asked).toContain("c'est chez Hostinger")
  expect(kindPrompt("x", "", { project: "", repository: false })).toContain("belongs to no project")
  expect(kindPrompt("x", "", { project: "Site", repository: true })).toContain("has a code repository")
})

test("a type somebody chose takes a repository ticket off its repository", () => {
  const project = Project.parse({ name: "Site", path: "/repo" })
  expect(workedIn(project, "code")).toBe(project)
  expect(workedIn(project, "")).toBe(project)
  for (const kind of ["writing", "external", "publication"] as const) {
    expect(isCode(workedIn(project, kind))).toBe(false)
    expect(workedIn(project, kind).name).toBe("Site")
  }
})

test("an answer names one type, a typo apart, or none", () => {
  const names = { code: ["Code"], writing: ["Rédaction"], external: ["Action externe"] }
  expect(namedKind("readction", names)).toBe("writing")
  expect(namedKind("Décision : réponse à la question.\naction externe", names)).toBe("external")
  expect(namedKind("rédaction ou action externe, je ne sais pas", names)).toBe("")
  expect(namedKind("action", { writing: ["Redaction"] })).toBe("")
  expect(namedKind("le mode", names), "four letters are spelled right").toBe("")
})

test("a session says its ticket is code on a line of its own", () => {
  expect(claimedKind("Il faut une PR.\n**KIND: Code.**\nRESULT: blocked — c'est du code")).toBe("code")
  expect(claimedKind("KIND: code\nKIND: writing\nRESULT: ok — fait")).toBe("")
  expect(claimedKind("Il faudrait le mode code.\nRESULT: blocked — relance-moi")).toBe("")
  expect(claimedKind("")).toBe("")
})

test("only code delivers by pull request, unless the mission says so", () => {
  expect(delivers("code", "") && delivers("", "")).toBe(true)
  for (const kind of ["writing", "external", "publication", "diagnostic"] as const) {
    expect(delivers(kind, "Like 3 posts, follow 2 accounts."), kind).toBe(false)
  }
  expect(delivers("writing", "Écris l'article de la semaine.\n\ndeliver: pull_request\n")).toBe(true)
  expect(delivers("external", "- **Deliver: `pull-request`**")).toBe(true)
  expect(delivers("writing", "Do not deliver: pull_request is for code tickets.")).toBe(false)
})

// -- tests/test_subtypes.py

test("a prefix says the sub-type without asking anybody", () => {
  for (const [title, key] of [
    ["[Bug] Le bouton ne répond plus", "bug"],
    ["Ponos — [Feature] Un badge sur la carte", "feature"],
    ["[UX] [Amélioration] Des libellés plus clairs", "improvement"],
    ["[Ops] Monter la version de Node", "chore"],
    ["[Refactor] Découper runner.py", "refactor"],
    ["[Perf] Le board s'ouvre en 80 ms", "perf"],
    ["[Docs] Le README", "docs"],
    ["[Sécurité] Le token fuit dans les logs", "security"],
    ["[UX] Une carte plus lisible", ""],
    ["Le bouton ne répond plus", ""],
  ]) {
    expect(subtypeFromPrefix(title), title).toBe(key)
  }
})

test("a sub-type is asked for alone or beside the type, and a doubt is an improvement", () => {
  expect(subtypePrompt("Le bouton", "")).toContain("what kind of change it is")
  expect(settleSubtype(parseSubtype('{"subtype": "bug", "confidence": "high"}'))).toEqual({
    subtype: "bug",
    doubt: false,
  })
  const both = parseSubtype(
    '{"type": "code", "confidence": "low", "subtype": "perf", "subtype_confidence": "medium"}',
  )
  expect(settleSubtype(both)).toEqual({ subtype: "perf", doubt: false })
  for (const unsure of ['{"subtype": "bug", "confidence": "low"}', "rien"]) {
    expect(settleSubtype(parseSubtype(unsure))).toEqual({ subtype: "improvement", doubt: true })
  }
})

test("a sub-type is the developers' word in every language, and the French ones still read", () => {
  expect(SUBTYPES.map((key) => subtype(key)?.label)).toEqual([
    "Bug",
    "Feature",
    "Improvement",
    "Chore",
    "Refactor",
    "Perf",
    "Docs",
    "Security",
  ])
  expect(["Fonctionnalité", "Amélioration", "Maintenance", "Performance", "Sécurité"].map(subtypeOf)).toEqual([
    "feature",
    "improvement",
    "chore",
    "perf",
    "security",
  ])
})

test("the commit, the pull request and the changelog follow the sub-type", () => {
  for (const [key, commit, section] of [
    ["bug", "fix", "Fixed"],
    ["feature", "feat", "Added"],
    ["improvement", "feat", "Changed"],
    ["chore", "chore", ""],
    ["refactor", "refactor", "Changed"],
    ["perf", "perf", "Changed"],
    ["docs", "docs", ""],
    ["security", "fix", "Security"],
  ] as const) {
    expect(subtypeSection(key)).toContain(`starts with \`${commit}: \``)
    expect(subtypeSection(key)).toContain(section ? `under **${section}**` : "no entry")
  }
  expect(subtypeSection("bug")).toContain("reproduces the bug")
  expect(subtypeSection("feature")).not.toContain("reproduces")
  expect(subtypeSection("")).toBe("")
  expect(titledBySubtype("feature", "Ponos — [Feature] Un badge")).toBe("feat: Ponos — Un badge")
  expect(titledBySubtype("bug", "[UX] [Bug] Le bouton")).toBe("fix: [UX] Le bouton")
  expect(titledBySubtype("bug", "fix: déjà dit")).toBe("fix: déjà dit")
  expect(titledBySubtype("", "[Bug] x")).toBe("[Bug] x")
})

// -- prompt._frames, which no Python case tests alone

test("a context is assembled widest first, and a block with nothing to say is not there", () => {
  const whole = assembleContext({
    project: "Site",
    standing: "Je suis graphiste.",
    brief: "Le site vitrine.",
    notes: ["Node 24", " "],
    memories: ["préfère le français"],
    library: ["/lib/charte.pdf"],
    goal: { name: "La v2", due: "2027-01-01" },
    agent: { name: "Relecteur", brief: "Tu relis." },
    comments: ["l'auteur : le bleu"],
  })
  const order = [
    "# Who you are working for",
    "# About Site",
    "# Notes on Site",
    "# What you remember",
    "# Reference files",
    "# L'objectif — La v2",
    "# Your role — Relecteur",
    "# What has already been said on this ticket",
  ].map((heading) => whole.indexOf(heading))
  expect(order).not.toContain(-1)
  expect(order).toEqual(order.toSorted((one, other) => one - other))
  expect(whole).toContain("- Échéance : 2027-01-01")
  expect(whole).not.toContain("Critère")
  expect(assembleContext({ agent: { name: "Muet" } })).toBe("")
  expect(frames({}).scope).toBe("that belongs to no project")
})
