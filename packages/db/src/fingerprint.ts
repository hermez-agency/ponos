/** What a fact already seen is recognised by — the same sixteen letters the Python kept. */

import { createHash } from "node:crypto"

import { sameWords } from "@ponos/core"

export function fingerprint(text: string): string {
  return createHash("sha1").update(sameWords(text)).digest("hex").slice(0, 16)
}
