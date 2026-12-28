/* The graph of a workflow in small, held to what a card has to show: its steps in order, and its branches. */

import assert from "node:assert/strict"
import { test } from "node:test"

import { MARK, previewOf } from "./workflow-preview.ts"

const node = (id: string, type = "prompt", outputs: string[] = []) => ({ id, type, outputs: outputs.map((one) => ({ id: one })) })
const link = (source: string, target: string, output = "next") => ({ source, target, output })
const placed = (...given: Parameters<typeof previewOf>) => {
  const { nodes, ...rest } = previewOf(...given)
  return { ...rest, at: (id: string) => nodes.get(id) ?? assert.fail(`no ${id}`) }
}

test("steps that follow one another are on one line, from left to right", () => {
  const { at, height, links } = placed([node("b"), node("a"), node("c")], [link("a", "b"), link("b", "c")])
  assert.ok(at("a").x < at("b").x && at("b").x < at("c").x)
  assert.equal(new Set(["a", "b", "c"].map((id) => at(id).y)).size, 1)
  assert.equal(height, MARK)
  assert.equal(links.length, 2)
})

test("the branches of a condition are one above the other, in the order of its outputs", () => {
  const branches = [link("s", "z", "default"), link("s", "b", "two"), link("s", "a", "one")]
  const { at } = placed([node("s", "switch", ["one", "two"]), node("z"), node("b"), node("a")], branches)
  assert.ok(at("a").y < at("b").y && at("b").y < at("z").y)
  assert.equal(at("s").y, at("b").y, "the condition is before the middle of them")
  const { at: ofIf } = placed([node("i", "if"), node("n"), node("y")], [link("i", "n", "no"), link("i", "y", "yes")])
  assert.ok(ofIf("y").y < ofIf("n").y)
})

test("a step two branches lead to is after both, and no two nodes are at one place", () => {
  const nodes = [node("a"), node("i", "if"), node("b"), node("c"), node("d"), node("e")]
  const { at } = placed(nodes, [link("a", "i"), link("i", "b", "yes"), link("i", "e", "no"), link("b", "c"), link("c", "e"), link("e", "d")])
  assert.ok(at("e").x > at("c").x && at("d").x > at("e").x)
  assert.equal(new Set(nodes.map(({ id }) => JSON.stringify(at(id)))).size, nodes.length)
})

test("a draft is drawn too: nothing in it, nodes linked to nothing, a loop, a link to nowhere", () => {
  assert.deepEqual(previewOf([], []).links, [])
  const { at } = placed([node("a"), node("b")], [link("a", "gone")])
  assert.notEqual(at("a").y, at("b").y)
  const looping = previewOf([node("a"), node("b"), node("c")], [link("a", "b"), link("b", "c"), link("c", "b")])
  assert.equal(looping.links.length, 2, "the way back is left out")
  assert.equal(previewOf([node("a"), node("b")], [link("a", "b"), link("b", "a")]).nodes.size, 2)
})
