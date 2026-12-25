import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, bytesOf, type Call, flag, PAGE, Refusal, textField } from "../../../server/answers.ts"
import { MAX_PICTURE, pictureFile, setPicture } from "../../../server/pictures.ts"

const SLOT = /[a-z]+/
const Chosen = z.looseObject({ url: textField(""), emoji: textField(""), remove: flag(false) })

/** A picture sent whole is the body as it is, its type in `Content-Type`; anything else is JSON that chooses one. */
async function given(call: Call) {
  const type = call.request.headers.get("Content-Type") ?? ""
  if (!type.startsWith("image/")) {
    const { url, emoji, remove } = await call.body(Chosen)
    if (url.trim()) return { url: url.trim() }
    if (emoji.trim()) return { emoji: emoji.trim() }
    if (!remove) throw new Refusal(400, "say which picture: a url, an emoji, or remove")
    return null
  }
  const data = await bytesOf(call.request, MAX_PICTURE)
  if (!data?.length) throw new Refusal(413, `a picture is sent whole, and under ${MAX_PICTURE / (1024 * 1024)} MB`)
  return { data, type }
}

export const Route = createFileRoute("/api/projects/$project/image/$slot")({
  server: {
    handlers: answered({
      GET: (call) => pictureFile(call.console, call.param("project", PAGE), call.param("slot", SLOT)),
      POST: async (call) => call.json(setPicture(call.console, call.param("project", PAGE), call.param("slot", SLOT), await given(call))),
    }),
  },
})
