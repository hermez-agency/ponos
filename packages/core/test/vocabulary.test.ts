import { readFileSync } from "node:fs"

import { afterEach, beforeEach, expect, test } from "vitest"

import {
  allowedEffort,
  causeOf,
  CAUSES,
  classifyBlock,
  EFFORTS,
  givenEffort,
  givenPriority,
  isBlank,
  kindOf,
  knownBlock,
  knownEffort,
  LANGUAGES,
  masked,
  type Naive,
  NEVER,
  parseTimestamp,
  parseWhole,
  priorityCell,
  priorityScore,
  priorityWord,
  PROJECTLESS_ID,
  publicId,
  resolveProject,
  SAID,
  secretsIn,
  shortId,
  slugify,
  sortableTimestamp,
  STATUS,
  Ticket,
  TOKENS,
  UnknownProject,
  Voice,
} from "../src/index.ts"

// -- tests/test_effort.py

test("a level is one of five or none, and the last is a person's", () => {
  expect(givenEffort(" High ")).toBe("high")
  expect([givenEffort(null), givenEffort("")]).toEqual(["", ""])
  expect(() => givenEffort("huge")).toThrow(
    "unknown effort “huge”: low, medium, high, xhigh, max, or empty for the default",
  )
  expect(knownEffort("huge")).toBe("")
  expect((["", ...EFFORTS] as const).map(allowedEffort)).toEqual(["", "low", "medium", "high", "xhigh", "xhigh"])
})

test("a ticket's status is the word the board keeps, not the runner's name for it", () => {
  expect(Ticket.shape.status.parse(STATUS.running)).toBe("progress")
  expect(() => Ticket.shape.status.parse("running")).toThrow()
})

// -- tests/test_models.py, the priority

test("a priority is a score from 0 to 100, and the old words still read", () => {
  expect(["Urgent", "high", "Normal", "Low"].map(priorityScore)).toEqual([100, 75, 50, 25])
  expect([null, "", 150, -3, 62.6, "80", "nonsense"].map(priorityScore)).toEqual([50, 50, 100, 0, 63, 80, 50])
  expect(["", 0, "100"].map(givenPriority)).toEqual([50, 0, 100])
  for (const wrong of [101, -1, "vite", true]) expect(() => givenPriority(wrong)).toThrow("a priority is")
  expect([100, 90, 75, 60, 50, 30, 0].map(priorityWord)).toEqual([
    "Urgent",
    "Urgent",
    "High",
    "Normal",
    "Normal",
    "Low",
    "Low",
  ])
  expect([priorityCell(80, "select"), priorityCell(80, "number")]).toEqual(["High", 80])
})

// -- tests/test_ticket.py

test("short ids tell same-day tickets apart", () => {
  const [a, b] = ["3ca451680af480ae9443de0b65d9abf8", "3ca451680af480beb02ac9d2cb79078c"]
  expect(a.slice(0, 8)).toBe(b.slice(0, 8))
  expect(shortId(a)).not.toBe(shortId(b))
  expect(shortId("3ca45168-0af4-80ae-9443-de0b65d9abf8")).toBe(shortId(a))
  expect(shortId(a)).toHaveLength(8)
})

test("slugs survive accents and emptiness", () => {
  expect(slugify("Supprimer la description")).toBe("supprimer-la-description")
  expect(slugify("Corriger l'entête « à faire »")).toBe("corriger-l-entete-a-faire")
  expect(slugify("")).toBe("ticket")
  expect(slugify("x".repeat(200))).toHaveLength(40)
})

test("a body of empty headings says nothing", () => {
  expect(isBlank("## Contexte\n\n---\n")).toBe(true)
  expect(isBlank("## Contexte\n\nLe bouton.")).toBe(false)
})

test("a ticket is filled from what its row says, and refused for a status nobody has", () => {
  const ticket = Ticket.parse({ id: "a", prefix: "PON", number: 142 })
  expect(ticket).toMatchObject({ status: "draft", priority: 50, kind: "", after: [] })
  expect(publicId(ticket)).toBe("PON-142")
  expect(publicId({ prefix: "PON", number: 0 })).toBe("")
  expect(Ticket.safeParse({ id: "a", status: "failed" }).success).toBe(false)
})

// -- tests/test_timestamps.py

let zone: string | undefined
beforeEach(() => {
  zone = process.env["TZ"]
  process.env["TZ"] = "Europe/Paris"
})
afterEach(() => {
  if (zone === undefined) delete process.env["TZ"]
  else process.env["TZ"] = zone
})

test("an offset is taken as written", () => {
  for (const naive of ["utc", "local"] as const) {
    for (const stamp of ["2026-09-14T09:12:00+02:00", "2026-09-14T07:12:00.000Z"]) {
      expect(parseTimestamp(stamp, naive)?.toISOString()).toBe("2026-09-14T07:12:00.000Z")
    }
  }
})

function read(stamp: string, naive?: Naive): string | undefined {
  return parseTimestamp(stamp, naive)?.toISOString()
}

test("an hour without an offset is read as the caller says", () => {
  expect(read("2026-09-14T09:12")).toBe("2026-09-14T09:12:00.000Z")
  expect(read("2026-09-14T09:12", "local")).toBe("2026-09-14T07:12:00.000Z")
  expect(read("2026-09-14", "local")).toBe("2026-09-13T22:00:00.000Z")
  expect(read("2026-09-14T09:12", { zone: "Asia/Tokyo" })).toBe("2026-09-14T00:12:00.000Z")
  // The night the clocks go back shows this hour twice: the first of the two.
  expect(read("2026-10-25T02:30", { zone: "Europe/Paris" })).toBe("2026-10-25T00:30:00.000Z")
})

test("a broken timestamp is null, or the oldest there is", () => {
  for (const broken of ["", null, "hier", "2026-13-01", "2026-02-30", 12]) {
    expect(parseTimestamp(broken)).toBeNull()
    expect(parseTimestamp(broken, "local")).toBeNull()
    expect(sortableTimestamp(broken)).toEqual(NEVER)
  }
  expect(sortableTimestamp("2026-09-14").getTime()).toBeGreaterThan(NEVER.getTime())
})

test("the short way and the whole reading agree on every date", () => {
  const days = [
    "2026-12-28", "2024-02-29", "2000-02-29", "2026-01-31", "2026-04-30", "0001-01-01", "0099-12-31", "0100-01-01", "9999-12-31",
    "2026-02-29", "2026-02-31", "1900-02-29", "2026-04-31", "2026-00-10", "2026-13-01", "2026-01-00", "2026-01-32", "0000-01-01",
    "2026-1-010", "20261228", "2026-W53-1", "2026/12/28", "+026-12-28", "２026-12-28",
  ]
  const hours = [
    "T10:01:26", "T00:00:00", "T23:59:59", "T24:00:00", "T10:60:00", "T10:01:60", "T10:01", "T10", "T100126", " 10:01:26", "t10:01:26",
    "T10:01:26.000", "T10:01:26.007", "T10:01:26.999", "T10:01:26,123", "T10:01:26.1", "T10:01:26.123456", "T10:01:26.1a3", "T1a:01:26", "T10:01:2 ", "",
  ]
  const offsets = ["Z", "+00:00", "-00:00", "+02:00", "+0000", "+00", "z", " Z", "Z\n", ""]
  let valid = 0
  for (const stamp of days.flatMap((day) => hours.flatMap((hour) => offsets.map((offset) => day + hour + offset)))) {
    for (const naive of ["utc", "local", { zone: "Asia/Tokyo" }] as const) {
      const whole = parseWhole(stamp, naive)
      expect(parseTimestamp(stamp, naive)?.getTime(), stamp).toBe(whole?.getTime())
      if (whole) valid += 1
    }
  }
  expect(valid).toBeGreaterThan(1000)
  expect(read("2026-12-28T10:01:26.007+00:00")).toBe("2026-12-28T10:01:26.007Z")
  for (const none of ["2026-02-31T10:01:26Z", "2026-12-28T24:00:00Z"]) expect(parseTimestamp(none)).toBeNull()
})

// -- tests/test_projectless.py

const PAGES = [
  { id: "a".repeat(32), title: "Changer d'adresse" },
  { id: "b".repeat(32), title: "Écrire" },
]

test("a project's name is read whatever its case and its accents", () => {
  expect(resolveProject("changer D'ADRESSE", () => PAGES)).toBe("a".repeat(32))
  expect(resolveProject("changer d’adresse", () => PAGES)).toBe("a".repeat(32))
  expect(resolveProject(["ecrire"], () => PAGES)).toBe("b".repeat(32))
  expect(resolveProject("  Écrire  ", () => PAGES)).toBe("b".repeat(32))
})

function never(): never {
  throw new Error("an id is not looked up")
}

test("an id is kept, and nothing is « Sans projet »", () => {
  expect(resolveProject("c".repeat(32), never)).toBe("c".repeat(32))
  expect(resolveProject("12345678-1234-1234-1234-123456789abc", never)).toBe("12345678123412341234123456789abc")
  expect([resolveProject("", never), resolveProject([], never)]).toEqual([PROJECTLESS_ID, PROJECTLESS_ID])
  expect(resolveProject("sans projet", () => PAGES)).toBe(PROJECTLESS_ID)
  expect(resolveProject("Unknown", () => PAGES)).toBe(PROJECTLESS_ID)
})

test("a name nobody has is refused with the names that exist", () => {
  expect.assertions(4)
  try {
    resolveProject("Déménager", () => PAGES)
  } catch (error) {
    expect(error).toBeInstanceOf(UnknownProject)
    expect(error).toMatchObject({ given: "Déménager", known: ["Changer d'adresse", "Écrire"] })
    expect(String(error)).toContain("Déménager")
    expect(String(error)).toContain("Changer d'adresse, Écrire")
  }
})

// -- tests/test_kinds.py and test_config.py, the board's names

test("a board spells the types in either language", () => {
  expect(["Rédaction", " action externe ", "Code", "Writing", "External action"].map(kindOf)).toEqual([
    "writing",
    "external",
    "code",
    "writing",
    "external",
  ])
  expect(["Urgent", ""].map(kindOf)).toEqual(["", ""])
  expect(Object.keys(STATUS)).not.toContain("failed")
})

// -- tests/test_blocks.py

test("every cause is described whole, in both languages", () => {
  for (const [code, cause] of Object.entries(CAUSES)) {
    expect(code).toMatch(/^(unknown|[a-z]+\.[a-z-]+)$/)
    for (const language of LANGUAGES) {
      expect(cause.label[language].trim(), code).not.toBe("")
      expect(cause.help[language].trim(), code).not.toBe("")
      expect(cause.label[language].length, `${code}: a badge, not a sentence`).toBeLessThanOrEqual(32)
    }
  }
  expect(knownBlock("merge.nope")).toBe("")
  expect(() => causeOf("merge.nope")).toThrow("merge.nope")
})

test("every sentence said for a cause is read back to it", () => {
  const values = {
    account: "acme",
    base: "main",
    branch: "ticket/x",
    limit: "$5",
    origin: "validated",
    problem: "x",
    url: "https://github.com/o/r/pull/1",
  }
  for (const [code, cause] of Object.entries(CAUSES)) {
    // Asked as a question, never kept as a sentence.
    if (code === "worktree.interrupted") continue
    for (const key of cause.said) {
      for (const language of LANGUAGES) {
        expect(classifyBlock(new Voice(language).say(key, values)), `${language}/${key}`).toBe(code)
      }
    }
  }
  const heard = {
    "its conflicts were resolved, but its checks fail": "merge.checks-failed",
    "`main` avance plus vite que sa pull request ne peut être rejouée dessus": "merge.base-moving",
    "la pull request n'a pas voulu fusionner": "merge.refused",
    "it was validated, but there is no pull request to merge": "merge.no-pr",
    "commits made but the push was refused": "merge.push-refused",
    "je n'ai pas pu créer le worktree pour travailler": "worktree.residue",
    "la session s’est arrêtée pour poser une question": "session.question",
    "the agent stopped without answering": "session.no-answer",
    "the session declared itself done without a single commit": "session.no-commit",
    "the Claude session would not start": "session.not-started",
    "something nobody ever wrote": "unknown",
    "": "unknown",
  }
  for (const [sentence, code] of Object.entries(heard)) expect(classifyBlock(sentence), sentence).toBe(code)
})

test("every phrase exists in every language", () => {
  for (const [key, spellings] of Object.entries(SAID)) {
    for (const language of LANGUAGES) expect(spellings[language].trim(), `${key}/${language}`).not.toBe("")
  }
})

// -- tests/test_web_statistics.py, redaction

test("a password is masked, and what only talks of one is left alone", () => {
  const shown: [string, string[], string][] = [
    ["mot de passe : hunter2", ["password"], "mot de passe : ••••••"],
    ["password=S3cr3t!", ["password"], "password=••••••"],
    ["Le mot de passe npm de l'agence est Hz!2026kpl", ["password"], "Le mot de passe npm de l'agence est ••••••"],
    ['mdp: "azerty123" merci', ["password"], 'mdp: "••••••" merci'],
    ["la clé API : abcd1234", ["password"], "la clé API : ••••••"],
    ["voici ghp_abcdefghijklmnopqrstuvwxyz0123456789", ["token"], "voici ••••••"],
    ["sk-ant-api03-abcdefghijklmnopqrstuvwxyz", ["token"], "••••••"],
    ["npm_abcdefghijklmnopqrstuvwxyz0123456789", ["token"], "••••••"],
    [
      "git clone https://salva:p4ss@github.com/x/y.git",
      ["address"],
      "git clone https://salva:••••••@github.com/x/y.git",
    ],
    ["token : ghp_abcdefghijklmnopqrstuvwxyz0123456789", ["token", "password"], "token : ••••••"],
  ]
  for (const [text, flagged, hidden] of shown) {
    expect(secretsIn(text), text).toEqual(flagged)
    expect(masked(text)).toBe(hidden)
  }
  for (const text of [
    "le token est expiré, refais-le",
    "le secret est dans le coffre",
    "Oui, vas-y avec le mot de passe que tu as.",
    "commit 8df7c20a1b2c3d4e5f60718293a4b5c6d7e8f901, session 3fe451680af4819c8f1bdb25215b6ff7",
    "https://github.com/SalvadorCardona/ticket-runner/pull/284",
  ]) {
    expect(secretsIn(text), text).toEqual([])
    expect(masked(text)).toBe(text)
  }
})

test("the runner in service and this one know the same tokens", () => {
  const root = new URL("../../../", import.meta.url)
  const page = readFileSync(new URL("apps/console/src/lib/secrets.ts", root), "utf8")
  const listed = /export const TOKENS[^[]*\[([^]*?)\n\]/.exec(page)?.[1] ?? ""
  expect(Array.from(listed.matchAll(/String\.raw`(.*?)`,/g), ([, token]) => token)).toEqual([...TOKENS])
})
