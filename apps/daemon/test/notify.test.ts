import { spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { Http } from "@ponos/core/agent"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { closeJournal, journalTail, openJournal } from "../src/log.ts"
import { notify } from "../src/notify.ts"
import { follow, type Followed } from "../src/notify/follow.ts"
import { Outside } from "../src/outside.ts"
import { tell } from "../src/reports/tell.ts"
import { ready, running } from "./run-support.ts"
import { executable, fake, type Machine, machine, write } from "./support.ts"

const LINK = "http://c/tickets/t1"
const LINE: Followed = { title: "Ponos has a question", body: 'Which "colour"?\nblue \\ red', urgent: true, warning: false, link: LINK, action: "Open the ticket", buttons: [] }

let on: Machine
/** Every tool of a desktop is a double, alone in the `PATH`: nothing reaches a real screen. */
beforeEach(() => {
  on = machine()
  openJournal({ state: () => on.state, mask: (text) => text })
  for (const name of ["DISPLAY", "WAYLAND_DISPLAY", "XDG_CURRENT_DESKTOP", "XDG_SESSION_TYPE"]) vi.stubEnv(name, undefined)
})
afterEach(closeJournal)
const journal = () => journalTail(on.state).map((line) => line.replace(/^.*?ponos: /, ""))

const signal = (member: string, id: number, more = "") =>
  `signal time=1 sender=:1.9 -> destination=(null) path=/org/freedesktop/Notifications; interface=org.freedesktop.Notifications; member=${member}\n   uint32 ${id}\n${more}`

/** A desktop that gives `id` to what it is shown, then says those signals. */
function desktop({ id = 7, said = "" }: { id?: number; said?: string } = {}) {
  write(on.root, { signals: said })
  executable(join(on.bin, "dbus-monitor"), `#!/bin/sh\ncat ${join(on.root, "signals")}\nexec sleep 20\n`)
  const gdbus = fake(on, "gdbus", [{ when: "Notify", out: `(uint32 ${id},)\n` }])
  const plain = fake(on, "notify-send", [{ when: "", out: "" }])
  fake(on, "systemctl", [{ when: "show-environment", out: "DISPLAY=:7\nWAYLAND_DISPLAY=\nSECRET=x\n" }])
  executable(join(on.bin, "xdg-open"), `#!/bin/sh\nprintf '%s|%s|%s|%s' "$1" "$DISPLAY" "$XDG_ACTIVATION_TOKEN" "$SECRET" > ${join(on.root, "opened")}\n`)
  const opened = () => (existsSync(join(on.root, "opened")) ? readFileSync(join(on.root, "opened"), "utf8") : "")
  return { gdbus, opened, plain }
}

test("a click opens the ticket, on the session's display and in front", async () => {
  const token = signal("ActivationToken", 7, '   string "tok"\n')
  const { gdbus, opened, plain } = desktop({ said: signal("ActionInvoked", 6, '   string "default"\n') + token + signal("ActionInvoked", 7, '   string "default"\n') })
  await follow(LINE)
  expect(opened()).toBe(`${LINK}|:7|tok|`)
  const [call] = gdbus.calls()
  expect(call?.args.slice(call.args.indexOf("--") + 1)).toEqual([
    '"Ponos"',
    "0",
    expect.stringMatching(/ponos-256\.png"$/),
    '"Ponos has a question"',
    String.raw`"Which \"colour\"?\nblue \\ red"`,
    '["default", "Open the ticket"]',
    `{'urgency': <byte 2>, 'x-canonical-private-synchronous': <"${LINK}">}`,
    "-1",
  ])
  expect(plain.calls()).toEqual([])
  expect(journal()).toEqual([
    `notify: ${LINK}: posted as 7, followed`,
    `notify: ${LINK}: 'default' clicked, xdg-open ${LINK} with an activation token`,
    `notify: ${LINK}: DISPLAY taken from systemd`,
    `notify: ${LINK}: xdg-open returned 0`,
  ])
})

test("a button opens its own page, and a dismissal opens nothing", async () => {
  const buttons = [{ label: "See the PR", url: "http://pr" }, { label: "Open", url: LINK }]
  const first = desktop({ said: signal("ActionInvoked", 7, '   string "open-0"\n') })
  await follow({ ...LINE, buttons })
  expect(first.opened()).toMatch(/^http:\/\/pr\|/)
  expect(first.gdbus.calls()[0]?.args).toContain('["default", "Open the ticket", "open-0", "See the PR", "open-1", "Open"]')
  const second = desktop({ id: 8, said: signal("NotificationClosed", 8) })
  await follow({ ...LINE, link: "http://c/other" })
  expect(second.opened()).toMatch(/^http:\/\/pr/)
  expect(journal().at(-1)).toBe("notify: http://c/other: closed without a click")
})

test("the hour that runs out is said, and so is a desktop that refuses, told by notify-send then", async () => {
  desktop()
  await follow(LINE, { lifetime: 0.3 })
  expect(journal().at(-1)).toBe(`notify: ${LINK}: no click within 0.3 s, no longer followed`)
  const { gdbus, plain } = desktop()
  gdbus.answer([{ when: "Notify", err: "no such name", code: 1 }])
  await follow(LINE)
  expect(plain.calls()).toHaveLength(1)
  expect(journal().slice(-2)).toEqual([
    `notify: ${LINK}: gdbus refused the notification (exit 1): no such name`,
    `notify: ${LINK}: the notification was not posted, fell back on notify-send (sent)`,
  ])
})

test("a ticket that speaks again replaces its notification, and lets go of a follower of ours alone", async () => {
  desktop({ id: 7, said: signal("NotificationClosed", 7) })
  await follow(LINE)
  const memory = join(on.state, "notifications.json")
  expect(JSON.parse(readFileSync(memory, "utf8"))).toEqual({ [LINK]: { id: "7", pid: String(process.pid) } })
  // A process whose pid was written there, and that is not one of ours.
  const stranger = spawn("sleep", ["20"], { stdio: "ignore" })
  write(on.state, { "notifications.json": JSON.stringify({ [LINK]: { id: "7", pid: String(stranger.pid) } }) })
  const { gdbus } = desktop({ id: 7, said: signal("NotificationClosed", 7) })
  await follow(LINE)
  const [call] = gdbus.calls()
  expect(call?.args[call.args.indexOf("--") + 2]).toBe("7")
  expect(stranger.signalCode).toBeNull()
  stranger.kill()
})

test("a line with nowhere to go, or no desktop to follow a click on, is notify-send's", async () => {
  const { args } = await plainly({ ...LINE, link: "" })
  expect(args).toEqual(["--app-name", "Ponos", "--urgency", "critical", "--icon", expect.stringMatching(/ponos-256\.png$/), "--", LINE.title, LINE.body])
  const linked = await plainly({ ...LINE, urgent: false, warning: true })
  expect(linked.args).toEqual(["--app-name", "Ponos", "--urgency", "normal", "--icon", "dialog-warning", "--hint", `string:x-canonical-private-synchronous:${LINK}`, "--", LINE.title, LINE.body])
  expect(journal().at(-1)).toBe("notify: 'Ponos has a question' sent by notify-send (gdbus, dbus-monitor, xdg-open missing)")
})
async function plainly(line: Followed) {
  const { calls } = fake(on, "notify-send", [{ when: "", out: "" }])
  expect(await notify(line)).toBe(true)
  return calls()[0] ?? { args: [] }
}

test("nothing to show it with is no failure of the ticket, and is written down", async () => {
  expect(await notify(LINE)).toBe(false)
  expect(journal()).toEqual(["notify: 'Ponos has a question' sent by nothing (gdbus, dbus-monitor, xdg-open missing; notify-send is missing)"])
})

test("the detached process follows the click by itself, and writes in the same journal", async () => {
  const { opened } = desktop({ said: signal("ActionInvoked", 7, '   string "default"\n') })
  expect(await notify(LINE)).toBe(true)
  await vi.waitFor(() => expect(journal().at(-1)).toBe(`notify: ${LINK}: xdg-open returned 0`), 10_000)
  expect(opened()).toContain(LINK)
  expect(journal()).toContain(`notify: 'Ponos has a question' sent by dbus+follow (${LINK})`)
})

/** A run that tells for real, on doubles of everything it tells through. */
function telling(text = "") {
  const { calls } = fake(on, "notify-send", [{ when: "", out: "" }])
  const sent: string[] = []
  const http = new Http({
    fetch: async (request) => {
      sent.push(JSON.parse(await request.text())["text"])
      return Response.json({ ok: true, result: { message_id: 1 } })
    },
  })
  const desk = running(on, { text: `[runner]\nlanguage = "en"\n${text}`, secrets: { PONOS_TELEGRAM_TOKEN: "1:a" } })
  const outside = new Outside({ ...desk, state: on.state }, http)
  return { calls, desk: { ...desk, outward: outside }, outside, sent }
}

test("one moment of a ticket reaches the bell, the screen and the phone, once each", async () => {
  const { calls, desk, outside, sent } = telling('[notify.telegram]\nchat = "42"\n')
  const ticket = ready(desk, "Le header", "")
  tell(desk, ticket, { event: "blocked", verdict: "blocked", code: "session.question", body: "Which colour?", ask: true })
  tell(desk, ticket, { event: "done", verdict: "published", body: "merged" })
  tell({ ...desk, dryRun: true }, ticket, { event: "done", verdict: "review", body: "" })
  await outside.settled()
  expect(calls().map(({ args }) => args.at(-2))).toEqual([expect.stringContaining("question"), expect.any(String)])
  expect(sent).toHaveLength(2)
  expect(sent[0]).toMatch(/^🙋 .*Le header.*\nWhich colour\?\n/)
})

test("a screen switched off is said once a day, in the journal alone", async () => {
  const { calls, desk, outside, sent } = telling("[notify]\ndesktop = false\n")
  for (let time = 0; time < 2; time += 1) desk.outward.screen({ title: "t", text: "b" })
  expect(await outside.send("nobody hears")).toBe(0)
  await outside.settled()
  expect([calls(), sent]).toEqual([[], []])
  expect(journal()).toEqual(["notify: desktop notifications are off (notify.desktop = false)"])
})
