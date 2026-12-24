/** `test_web_accounts.py`: the people a console is shared with, and what each may do. */

import { expect, test } from "vitest"

import {
  AccountRefused,
  Accounts,
  InvitationSpent,
  NoSuchAccount,
  ownerAccount,
  roleMay,
  shownAccount,
} from "../src/index.ts"
import { board } from "./support.ts"

const PASSWORD = "long enough"
const LEA = { email: "lea@example.com", name: "Léa", password: PASSWORD }

test("a role may do what those before it may, and an unknown one nothing", () => {
  expect([roleMay("admin", "member"), roleMay("member", "member")]).toEqual([true, true])
  expect([roleMay("reader", "member"), roleMay("guest", "reader")]).toEqual([false, false])
})

test("an invitation makes one account, once, and within the week", () => {
  const accounts = new Accounts(board())
  const { code, invitation } = accounts.invite("member", "Salva")
  expect(invitation).toMatchObject({ role: "member", by: "Salva" })
  expect([accounts.invited(code), accounts.invited("not a code"), accounts.invited("")]).toEqual(["member", "", ""])
  expect(JSON.stringify(accounts.invitations())).not.toContain(code)

  for (const wrong of [
    { ...LEA, email: "lea" },
    { ...LEA, name: " " },
    { ...LEA, name: "x".repeat(61) },
    { ...LEA, password: "short" },
    { ...LEA, email: "me@example.com", reserved: "Me@Example.com" },
  ]) {
    expect(() => accounts.accept(code, wrong)).toThrow(AccountRefused)
  }
  expect(accounts.invited(code), "a form got wrong keeps the link").toBe("member")

  const lea = accounts.accept(code, { email: " Lea@Example.com ", name: "  Léa   Martin ", password: PASSWORD })
  expect(lea).toMatchObject({ email: "Lea@Example.com", name: "Léa Martin", role: "member" })
  expect([accounts.invited(code), accounts.invitations()]).toEqual(["", []])
  expect(() => accounts.accept(code, { ...LEA, email: "other@example.com" })).toThrow(InvitationSpent)

  const again = accounts.invite("reader")
  expect(() => accounts.accept(again.code, LEA), "one account an email").toThrow(AccountRefused)
  const old = accounts.invite("reader", "", new Date(Date.now() - 8 * 86_400_000))
  expect(accounts.invited(old.code)).toBe("")
  expect(accounts.invitations().map(({ id }) => id)).toEqual([again.invitation.id])
  accounts.withdraw(again.invitation.id)
  expect(() => accounts.withdraw(again.invitation.id)).toThrow(NoSuchAccount)
})

test("an email in any case opens its account, and a role is one of three", () => {
  const accounts = new Accounts(board())
  expect(accounts.shared()).toBe(false)
  const lea = accounts.create(LEA, "member")
  expect(accounts.shared()).toBe(true)
  expect(accounts.signingIn("LEA@example.com", PASSWORD)).toEqual(lea)
  expect(accounts.signingIn("lea@example.com", "wrong one")).toBeNull()
  expect(accounts.signingIn("nobody@example.com", PASSWORD)).toBeNull()
  expect(accounts.signingIn("", PASSWORD)).toBeNull()
  expect(accounts.setRole(lea.id, "reader").role).toBe("reader")
  expect(() => accounts.setRole(lea.id, "owner")).toThrow(AccountRefused)
  expect(JSON.stringify(shownAccount(lea))).not.toContain(lea.digest)
  accounts.remove(lea.id)
  expect(() => accounts.remove(lea.id)).toThrow(NoSuchAccount)
  expect(ownerAccount("salva@example.com")).toMatchObject({ id: 0, name: "salva", role: "admin" })
})

test("the audit keeps the name as it was then, newest first", () => {
  const accounts = new Accounts(board())
  const ticket = "01234567-89ab-cdef-0123-456789abcdef"
  const lea = accounts.create(LEA, "member")
  accounts.record(ticket, lea, "moved", "ready")
  accounts.remove(lea.id)
  accounts.record(ticket, null, "launched", "", "claude.ai")
  expect(accounts.journal(ticket.replaceAll("-", "")).map(({ who, action }) => [who, action])).toEqual([
    ["claude.ai", "launched"],
    ["Léa", "moved"],
  ])
  expect(accounts.journal("another")).toEqual([])
})
