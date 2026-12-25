/**
 * A project's pictures on this machine: the cases of `test_images.py` that a local board still
 * has. A picture somebody else keeps is played by a service of the case's own.
 */

import { existsSync, readdirSync, readFileSync, utimesSync } from "node:fs"
import { join } from "node:path"

import { Http } from "@ponos/core/agent"
import { openDatabase, Pages, type PictureSlot } from "@ponos/db"
import { expect, test } from "vitest"

import { folder } from "../../../packages/db/test/support.ts"
import type { PonosConsole } from "../src/server/console.ts"
import { Hub } from "../src/server/hub.ts"
import { pictureFile, setPicture } from "../src/server/pictures.ts"

const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(24)])
const JPEG = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(24)])
const SVG = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")

function pictures(answer: () => Response = () => new Response(null, { status: 404 })) {
  const state = folder()
  const pages = new Pages(openDatabase(join(state, "ponos.db")), (text) => text)
  const project = pages.create("projects", "Opoil").replaceAll("-", "")
  const fetched: string[] = []
  const http = new Http({
    fetch: async (request) => {
      fetched.push(request.url)
      return answer()
    },
    pause: async () => {},
  })
  const console = { state, pages, http, hub: new Hub() } as Partial<PonosConsole> as PonosConsole
  const given = async (slot: PictureSlot) => {
    const { headers, ...file } = await pictureFile(console, project, slot).then(async (response) => {
      return { headers: response.headers, data: Buffer.from(await response.arrayBuffer()) }
    })
    return { ...file, type: headers.get("Content-Type"), policy: headers.get("Content-Security-Policy") }
  }
  return { console, fetched, given, pages, project, state }
}

test("a project keeps its picture beside the database, and the file goes with it", async () => {
  const { console, given, project, state } = pictures()
  const { cover } = setPicture(console, project, "cover", { data: PNG, type: "image/png" })
  expect(cover).toEqual({ kind: "image", src: expect.stringMatching(new RegExp(`^/api/projects/${project}/image/cover\\?v=`)) })
  expect(readFileSync(join(state, "pictures", `${project}.cover.png`))).toEqual(PNG)
  expect(await given("cover")).toMatchObject({ data: PNG, type: "image/png", policy: expect.stringContaining("sandbox") })
  expect(setPicture(console, project, "icon", { emoji: "🛢️" }).icon).toEqual({ kind: "emoji", emoji: "🛢️" })
  expect(setPicture(console, project, "cover", null).cover).toEqual({ kind: "" })
  expect(readdirSync(join(state, "pictures")).filter((name) => name.includes(".cover."))).toEqual([])
  await expect(given("cover")).rejects.toThrow("no image for the cover")
})

test("what is no picture is refused, and a document is no picture this board keeps", () => {
  const { console, project } = pictures()
  const put = (data: Buffer, type: string) => () => setPicture(console, project, "cover", { data, type })
  expect(put(Buffer.from("<html><script>"), "text/html")).toThrow("not a picture")
  expect(put(SVG, "image/svg+xml")).toThrow("send it as a PNG")
  expect(put(PNG, "application/octet-stream"), "told by its first bytes").not.toThrow()
})

test("a picture somebody else keeps is copied here, and fetched again only once its page has changed", async () => {
  const { console, fetched, given, project, state } = pictures(() => new Response(JPEG, { headers: { "Content-Type": "image/jpeg" } }))
  setPicture(console, project, "cover", { url: "https://pictures.example/a" })
  expect(await given("cover")).toMatchObject({ data: JPEG, type: "image/jpeg" })
  expect(await given("cover")).toMatchObject({ data: JPEG })
  expect(fetched).toEqual(["https://pictures.example/a"])
  const [copy = ""] = readdirSync(join(state, "images"))
  utimesSync(join(state, "images", copy), 1, 1)
  await given("cover")
  expect(fetched).toHaveLength(2)

  setPicture(console, project, "cover", { url: "https://pictures.example/b" })
  await given("cover")
  expect(existsSync(join(state, "images", copy)), "the copy of the one before goes").toBe(false)
  expect(readdirSync(join(state, "images"))).toHaveLength(1)
})

test("an old copy is better than none, and what answers no picture is said", async () => {
  let answer = () => new Response(SVG, { headers: { "Content-Type": "text/plain" } })
  const { console, given, project, state } = pictures(() => answer())
  setPicture(console, project, "icon", { url: "https://pictures.example/a.svg" })
  expect(await given("icon")).toMatchObject({ type: "image/svg+xml", policy: expect.stringContaining("sandbox") })
  for (const name of readdirSync(join(state, "images"))) utimesSync(join(state, "images", name), 1, 1)
  answer = () => new Response("gone", { status: 404 })
  expect(await given("icon")).toMatchObject({ data: SVG })

  setPicture(console, project, "cover", { url: "https://pictures.example/b" })
  await expect(given("cover")).rejects.toThrow("pictures.example answered 404")
  answer = () => new Response("<html>", { headers: { "Content-Type": "text/html" } })
  await expect(given("cover")).rejects.toThrow("is not a picture")
})
