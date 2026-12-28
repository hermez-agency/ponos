/** What the page says keeps a workflow from being launched is what the server refuses it for: `checkGraph`. */

import { isEmoji, WORKFLOW_ICONS } from "@ponos/core"
import { checkGraph, readGraph } from "@ponos/db"
import { expect, test } from "vitest"

import { FRENCH } from "../src/lib/french.ts"
import { EMOJI_THEMES, ICON_THEMES } from "../src/lib/workflow-icon-words.ts"
import { WORKFLOW_FRENCH } from "../src/lib/workflow-french.ts"
import { linkProblems, nodeProblems } from "../src/lib/workflow-problems.ts"

const prompt = (id: string, text = "Do it.") => ({ id, type: "prompt", text })
const link = (source: string, target: string, output = "next") => ({ source, target, output })
const choice = (...labels: string[]) => ({ id: "s", type: "switch", text: "Which?", outputs: labels.map((label, at) => ({ id: `o${at}`, label })) })

const GRAPHS: Record<string, { nodes: { id: string; type: string }[]; edges: { source: string; target: string; output: string }[]; wrong?: string }> = {
  "one step": { nodes: [prompt("a")], edges: [] },
  "a condition half linked": { nodes: [prompt("a"), { id: "i", type: "if", text: "?" } as never, prompt("b")], edges: [link("a", "i"), link("i", "b", "yes")] },
  "two ways to one step": { nodes: [choice("One", "Two"), prompt("b")], edges: [link("s", "b", "o0"), link("s", "b", "o1")] },
  "a step without a text": { nodes: [prompt("a"), prompt("b", "  ")], edges: [link("a", "b")], wrong: "Its text is empty" },
  "a question without a text": { nodes: [{ id: "i", type: "if", text: "" } as never], edges: [], wrong: "Its question is empty" },
  "a switch without an output": { nodes: [choice()], edges: [], wrong: "Its outputs need names, all different" },
  "an output without a name": { nodes: [choice("One", " ")], edges: [], wrong: "Its outputs need names, all different" },
  "two outputs of one name": { nodes: [choice("One", "one ")], edges: [], wrong: "Its outputs need names, all different" },
  "a loop": { nodes: [prompt("a"), prompt("b"), prompt("c")], edges: [link("a", "b"), link("b", "c"), link("c", "b")], wrong: "Part of a loop" },
  "nothing but a loop": { nodes: [prompt("a"), prompt("b")], edges: [link("a", "b"), link("b", "a")], wrong: "Part of a loop" },
  "two starts": { nodes: [prompt("a"), prompt("b"), prompt("c")], edges: [link("a", "c")], wrong: "One of several starts" },
}

test.each(Object.entries(GRAPHS))("%s", (_, { nodes, edges, wrong }) => {
  const graph = readGraph(nodes, edges)
  const said = [...nodeProblems(graph.nodes), ...linkProblems(graph.nodes, graph.edges)].map((problem) => problem.said)
  if (wrong) {
    expect(() => checkGraph(graph)).toThrow()
    expect(new Set(said)).toEqual(new Set([wrong]))
  } else {
    expect(() => checkGraph(graph)).not.toThrow()
    expect(said).toEqual([])
  }
})

test("the picker offers every icon the server takes, and its themes and problems have their French", () => {
  const offered = ICON_THEMES.flatMap(({ choices }) => choices.map(([name]) => name))
  expect(offered.toSorted()).toEqual([...WORKFLOW_ICONS].toSorted())
  expect(EMOJI_THEMES.flatMap(({ choices }) => choices.map(([emoji]) => emoji)).filter((emoji) => !isEmoji(emoji))).toEqual([])
  const dictionary = { ...FRENCH, ...WORKFLOW_FRENCH }
  const said = [...ICON_THEMES, ...EMOJI_THEMES].map(({ title }) => title)
  said.push(...Object.values(GRAPHS).flatMap(({ wrong = [] }) => wrong), "Isolated node")
  expect(said.filter((sentence) => !(sentence in dictionary))).toEqual([])
})
