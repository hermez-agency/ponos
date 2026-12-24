import { expect, test } from "vitest"

import { chooseModel, modelLabel, modelOf, modelVersionLabel, sessionModel, type Signal, Voice } from "../src/index.ts"
import { modelGrid, RUNNER, type Runner } from "../src/agent/index.ts"

// tests/test_models.py, and the levels of tests/test_subtypes.py.

function grid(given: Partial<Runner> = {}) {
  return modelGrid({ ...RUNNER, workspace_root: "/", ...given })
}

function chosen(title: string, body = "", given: Partial<Parameters<typeof chooseModel>[2]> = {}) {
  return chooseModel(title, body, { kind: "code", code: true, grid: grid(), ...given })
}

function reason(signals: readonly Signal[]): string {
  const voice = new Voice("fr")
  return signals.map(([key, values]) => voice.say(key, values)).join(", ")
}

const STEPS = Array.from({ length: 30 }, (_, number) => `- point ${number} à vérifier`).join("\n")

test("a small change runs on the light model, and says why", () => {
  const choice = chosen("Retirer un paragraphe des Réglages", "Le texte sous le titre ne sert à rien.")
  expect(choice).toMatchObject({ model: "haiku", level: "light" })
  expect(reason(choice.signals)).toBe("ticket code, petite modification ciblée (retirer)")
  const explained = [
    "La page affiche un paragraphe que plus personne ne lit. ".repeat(18),
    ...Array.from({ length: 6 }, (_, number) => `- critère ${number} vérifié sur desktop et mobile`),
  ].join("\n")
  expect(chosen("Réglages : retirer le paragraphe", explained, { priority: 25 }).model).toBe("haiku")
  expect(chosen("Retirer la phrase et animer le robot", "mot ".repeat(400)).model).toBe("sonnet")
  expect(chosen("Une phrase d'accroche", "Pour l'accueil.", { kind: "writing", code: false }).model).toBe("haiku")
})

test("a standard bug or feature runs on the standard model", () => {
  const body = "Le formulaire de connexion renvoie une erreur quand l'email a une majuscule. ".repeat(12)
  const choice = chosen("Connexion impossible avec une majuscule", body)
  expect(choice).toMatchObject({ model: "sonnet", level: "standard" })
  expect(choice.signals.at(-1)).toEqual(["model-ordinary", {}])
  expect(chosen("Ajouter un bouton d'export CSV").model).toBe("sonnet")
})

test("heavy work runs on a heavy model, and the heaviest when it is long too", () => {
  const audit = chosen("Audit de sécurité complet", "Passer tout le dépôt en revue.")
  expect(audit).toMatchObject({ model: "opus", level: "heavy" })
  expect(audit.signals[1]).toEqual(["model-heavy", { words: "audit, sécurité" }])
  expect(chosen("Audit complet et migration de l'architecture", STEPS).level).toBe("heaviest")
  expect(chosen("Nouvelle page Statistiques", STEPS).signals[1]?.[0]).toBe("model-long")
  expect(chosen("Refonte", "Retirer le vieux texte.").model).toBe("opus")
})

test("an action on the world or an urgent ticket never runs on the lightest model", () => {
  expect(chosen("Retirer le post LinkedIn", "", { kind: "publication", code: false }).model).toBe("sonnet")
  expect(chosen("Renommer le bouton", "", { priority: 75 }).model).toBe("sonnet")
  expect(chosen("Renommer le bouton", "", { priority: 74 }).model).toBe("haiku")
})

test("a failed choice climbs one level, once, and stays there", () => {
  const failed = { model: "haiku", status: "failed" }
  const title = "Retirer le bandeau"
  const again = chosen(title, "", { earlier: failed })
  expect(again).toMatchObject({ model: "sonnet", escalated: true })
  expect(again.signals.at(-1)).toEqual(["model-escalated", { model: "haiku" }])
  expect(chosen(title, "", { earlier: { model: "sonnet", status: "failed", escalated: true } })).toMatchObject({
    model: "sonnet",
    escalated: true,
    signals: [["model-kept", { model: "sonnet" }]],
  })
  expect(chosen(title, "", { earlier: { model: "haiku", status: "done" } }).escalated).toBe(false)
  expect(chosen("Audit complet", "", { earlier: { model: "sonnet", status: "waiting" } }).model).toBe("sonnet")
  expect(chosen(title, "", { earlier: failed, escalate: false }).model).toBe("haiku")
  expect(chosen("Audit complet", "", { earlier: { model: "opus", status: "failed" } }).escalated).toBe(false)
})

test("the grid is the configuration's, and an empty level borrows the nearest", () => {
  const borrowed = grid({ auto_model_light: "", auto_model_heavy: "anthropic/claude-opus" })
  expect(modelOf(borrowed, "light")).toBe("sonnet")
  expect(modelOf(borrowed, "heavy")).toBe("anthropic/claude-opus")
})

test("Fable runs only as the model of a ticket written by hand", () => {
  expect(modelOf(grid({ auto_model_heaviest: "fable" }), "heaviest")).toBe("opus")
  expect(modelOf(grid({ auto_model_standard: "claude-fable-5-1" }), "standard")).toBe("opus")
  expect(sessionModel("fable", "opus", "sonnet")).toBe("fable")
  expect(sessionModel("", "fable", "sonnet")).toBe("opus")
  expect(sessionModel("", "", "claude-fable-5-1")).toBe("opus")
  expect([sessionModel("", "", ""), sessionModel("sonnet", "fable")]).toEqual(["", "sonnet"])
})

function level(subtype: string, given: Parameters<typeof chosen>[2] = {}): string {
  return chosen("Le jeton", "Une phrase.", { subtype, ...given }).level
}

test("the sub-type moves the level a code ticket starts at", () => {
  expect(["", "docs", "security"].map((subtype) => level(subtype))).toEqual(["standard", "light", "heavy"])
  expect(level("security", { kind: "writing", code: false })).toBe("light")
  expect(level("security", { grid: grid({ auto_model_code: "heaviest" }) })).toBe("heaviest")
})

test("a model is said as its provider and its family, or with its version", () => {
  expect(["claude-opus-5-6", "deepseek-reasoner", "gpt-9", "z-ai/glm-5"].map(modelLabel)).toEqual([
    "claude/opus",
    "deepseek/r1",
    "gpt-9",
    "z-ai/glm-5",
  ])
  expect(["claude-opus-5-6", "claude-3-5-haiku-20241022", "sonnet"].map(modelVersionLabel)).toEqual([
    "Opus 5.6",
    "Haiku 3.5",
    "claude/sonnet",
  ])
})
