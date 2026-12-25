/** The conversations of the console, listed, searched and read from a terminal: the same on both sides. */

import { DatabaseSync } from "node:sqlite"
import { join } from "node:path"

import { expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

const SAID = [
  { role: "you", text: "  Où en est 100% du menu ? ", at: "2026-12-01T09:00:00+00:00", attachments: [{ name: "menu.png" }, { name: "b.pdf" }] },
  {
    role: "workspace",
    text: "Il est prêt.\n\nEnvoyé hier.",
    at: "2026-12-01T09:01:00+00:00",
    attachments: null,
    parts: [
      { type: "text", content: "Je regarde." },
      { type: "tool-call", name: "list_tickets", arguments: '{"status":"ready"}' },
      { type: "tool-result", content: "\n1 ticket : « Menu »\n" },
      { type: "tool-call" },
    ],
  },
  "pas un message",
  { role: "you", text: "", at: "", attachments: [{ name: "seul.txt" }] },
  { role: "workspace", text: "   ", parts: [{ type: "tool-result", content: "rien d'autre" }] },
  { role: "stopped", text: "Je m'arr" },
  { role: "error", text: "Crédit épuisé", at: "2026-12-01T09:03:00+00:00" },
  { role: "autre", text: "Un rôle de demain" },
]

test("conversations are listed, searched and read the same", { timeout: 120_000 }, async () => {
  const at = home(CONFIGURATION)
  seed(at)
  const board = new DatabaseSync(join(at.state, "ponos.db"))
  board.exec("DELETE FROM chats")
  const empty = Lines.on(at)
  await empty.same(["chats"])

  const add = board.prepare("INSERT INTO chats (id, title, model, project, created, updated, messages) VALUES (?, ?, ?, ?, ?, ?, ?)")
  add.run("abcd1111aaaa", "Le menu", "opus", "Boutique", "2026-12-01T09:00:00+00:00", "2026-12-01T09:04:00+00:00", JSON.stringify(SAID))
  add.run("abcd2222bbbb", "", "", "", "2026-12-02T09:00:00+00:00", "", "[]")
  add.run("ef_01234cccc", "Une remise de 50_50", "", "", "2026-12-03T09:00:00+00:00", "2026-12-03T09:00:00+00:00", "{illisible")
  add.run("efa01234dddd", "Même moment", "", "Dessins", "2026-12-03T09:00:00+00:00", "2026-12-03T09:00:00+00:00", '{"pas":"une liste"}')
  board.close()
  const lines = Lines.on(at)
  const { built } = await lines.same(["chats"])
  expect(built.out.trim().split("\n")).toHaveLength(4)
  for (const search of ["menu", "BOUTIQUE", "100%", "50_50", "list_tickets", "a\\b", "introuvable", "  "]) await lines.same(["chats", "--search", search])
  for (const number of ["2", "0"]) await lines.same(["chats", "-n", number])
  for (const id of ["abcd1111aaaa", " ABCD1", "abcd2222bbbb", "ef_0", "efa0"]) await lines.same(["chat", id])
  await lines.same(["chat", "abcd1", "--tools"])
  for (const id of ["abcd", "abc", "nope", "%%%%"]) await lines.same(["chat", id], { code: 1 })
})
