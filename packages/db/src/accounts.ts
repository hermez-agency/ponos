/**
 * The people a console is shared with, what each may do, and what each did — `accounts.py`.
 *
 * Three roles, each doing what those before it may: a **reader** sees, a **member** works on
 * tickets, an **admin** also changes how the console runs.
 *
 * **The console's own sign-in is the first admin, and is not a row.** `[web] email` and its
 * password stay where they are; `ownerAccount` draws the account they make, with id 0. So
 * nothing can drift between the file and the table, and whoever installed the console cannot
 * be demoted or deleted by somebody they invited.
 *
 * **An invitation is a link, not an email**: a code kept here as its SHA-256, good for a week
 * and for one account. Taking it deletes it in the transaction that creates the account, so
 * two browsers racing on one link make one account.
 *
 * **The audit keeps the name as it was then**: a deleted account keeps its past.
 */

import { createHash, createHmac, randomBytes } from "node:crypto"

import { bare, flat, length, trim } from "@ponos/core"
import { and, asc, desc, eq, gt, lte, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { quietly } from "./errors.ts"
import { digest, matchesPassword, SHORTEST_PASSWORD } from "./passwords.ts"
import { accounts, audit, invitations } from "./schema.ts"

/** In the order of what they may do. */
export const ROLES = ["reader", "member", "admin"] as const
export type Role = (typeof ROLES)[number]

/** A link given on a Monday is used by the end of the week, or was not meant to be. */
export const INVITATION_DAYS = 7

const LONGEST_NAME = 60
/** What a ticket's journal shows, at most: the latest. */
const AUDIT_SHOWN = 200

/** What a form got wrong. */
export class AccountRefused extends Error {}

/** An account or an invitation that is not there any more. */
export class NoSuchAccount extends Error {}

/** A code that opens nothing: wrong, taken or expired, the three said alike. */
export class InvitationSpent extends Error {
  constructor() {
    super("this invitation is not valid any more")
  }
}

export function isRole(role: string): role is Role {
  return ROLES.some((known) => known === role)
}

/** `role` may do what `needed` may: an unknown role may do nothing. */
export function roleMay(role: string, needed: Role): boolean {
  return isRole(role) && ROLES.indexOf(role) >= ROLES.indexOf(needed)
}

/** One person who signs into the console. Id 0 is the console's own sign-in. */
export interface Account {
  id: number
  email: string
  name: string
  role: string
  digest: string
  created: string
}

/** An account as the console shows it: never its digest. */
export function shownAccount({ id, email, name, role, created }: Account) {
  return { id, email, name, role, created, owner: id === 0 }
}

/** The console's own sign-in, as an account: the first admin, always. */
export function ownerAccount(email: string): Account {
  const own = trim(email)
  return { id: 0, email: own, name: trim(own.split("@", 1)[0] ?? "") || own, role: "admin", digest: "", created: "" }
}

/**
 * What an account's sessions are signed from: a new password signs its browsers out, and an
 * account deleted and invited again under the same email is another id, whose sessions the
 * old cookies are not.
 */
export function accountProof(account: Account, secret: string): string {
  const said = `account\n${account.id}\n${account.email.toLowerCase()}\n${account.digest}`
  return createHmac("sha256", secret).update(said).digest("hex")
}

function roleOf(role: string): Role {
  if (!isRole(role)) throw new AccountRefused(`“${role}” is not a role — ${ROLES.join(", ")}`)
  return role
}

/** What a new account is made of. `reserved` is the console's own email, which none may take. */
export interface NewAccount {
  email: string
  name: string
  password: string
  reserved?: string
}

function refuse(message: string): never {
  throw new AccountRefused(message)
}

function checked({ email: typed, name: called, password, reserved = "" }: NewAccount) {
  const [email, name] = [trim(typed), flat(called)]
  if (!email.includes("@")) refuse("an email address is what the console will ask you for")
  if (!name) refuse("a name is what your comments on tickets will be signed with")
  if (length(name) > LONGEST_NAME) refuse(`a name of ${LONGEST_NAME} characters at the most`)
  if (length(password) < SHORTEST_PASSWORD) {
    refuse(
      `a password of ${SHORTEST_PASSWORD} characters at the least — behind this ` +
        "port sits a runner that runs code on this machine",
    )
  }
  if (reserved && email.toLowerCase() === trim(reserved).toLowerCase()) refuse(`${email} is this console's own sign-in`)
  return { email, name, password }
}

function named(email: string) {
  return eq(sql`lower(${accounts.email})`, email.toLowerCase())
}

function insert(orm: Orm, { email, name, password }: NewAccount, role: Role): Account {
  if (orm.select().from(accounts).where(named(email)).get()) {
    throw new AccountRefused(`${email} already has an account`)
  }
  const row = { email, name, role, digest: digest(password), created: stamp() }
  return orm.insert(accounts).values(row).returning().get()
}

/**
 * The digest checked when the email is nobody's, so that a wrong email takes as long to
 * refuse as a wrong password.
 */
let nobody: string | undefined

function codeDigest(code: string): string {
  return createHash("sha256").update(trim(code)).digest("hex")
}

function standing(code: string) {
  return and(eq(invitations.digest, codeDigest(code)), gt(invitations.expires, stamp()))
}

const INVITATION = {
  id: invitations.id,
  role: invitations.role,
  by: invitations.made_by,
  created: invitations.created,
  expires: invitations.expires,
}

export class Accounts {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  /** Every account, in the order they were made. */
  all(): Account[] {
    return this.#board.read((orm) => orm.select().from(accounts).orderBy(asc(accounts.id)).all())
  }

  /** Somebody besides the console's own sign-in has an account. */
  shared(): boolean {
    return quietly(false, () => this.#board.read((orm) => orm.select().from(accounts).limit(1).get() !== undefined))
  }

  find(id: number): Account | null {
    return quietly(null, () =>
      this.#board.read((orm) => orm.select().from(accounts).where(eq(accounts.id, id)).get() ?? null),
    )
  }

  /** The account an email and a password open, or null — in the same time either way. */
  signingIn(email: string, password: string): Account | null {
    const typed = trim(email)
    const found = typed ? this.#board.read((orm) => orm.select().from(accounts).where(named(typed)).get()) : undefined
    nobody ??= digest(randomBytes(16).toString("base64url"))
    const right = matchesPassword(password, found?.digest ?? nobody)
    return found && right ? found : null
  }

  /** A new account, without an invitation: what a test or a script makes. */
  create(given: NewAccount, role: string): Account {
    const asked = checked(given)
    return this.#board.write((orm) => insert(orm, asked, roleOf(role)))
  }

  setRole(id: number, role: string): Account {
    const changed = this.#board.write((orm) =>
      orm.update(accounts).set({ role: roleOf(role) }).where(eq(accounts.id, id)).returning().get(),
    )
    if (!changed) throw new NoSuchAccount("no such account")
    return changed
  }

  /** Delete an account: a cookie names its own, so its browsers are refused from now on. */
  remove(id: number): Account {
    const gone = this.#board.write((orm) => orm.delete(accounts).where(eq(accounts.id, id)).returning().get())
    if (!gone) throw new NoSuchAccount("no such account")
    return gone
  }

  // -- the invitations ------------------------------------------------------

  /** Draw an invitation: its code, the only time it is seen, and itself. */
  invite(role: string, by = "", now = new Date()) {
    const code = randomBytes(24).toString("base64url")
    const expires = new Date(now.getTime() + INVITATION_DAYS * 86_400_000)
    const row = { digest: codeDigest(code), role: roleOf(role), made_by: by, created: stamp(now), expires: stamp(expires) }
    const invitation = this.#board.write((orm) => orm.insert(invitations).values(row).returning(INVITATION).get())
    return { code, invitation }
  }

  /** The invitations nobody has taken yet, and still good — never their code. */
  invitations() {
    return this.#board.write((orm) => {
      orm.delete(invitations).where(lte(invitations.expires, stamp())).run()
      return orm.select(INVITATION).from(invitations).orderBy(asc(invitations.id)).all()
    })
  }

  withdraw(id: number): void {
    const gone = this.#board.write((orm) => orm.delete(invitations).where(eq(invitations.id, id)).returning().get())
    if (!gone) throw new NoSuchAccount("no such invitation")
  }

  /** The role a code is for, "" for one that is not good, or not any more. */
  invited(code: string): string {
    if (!trim(code)) return ""
    return this.#board.read((orm) => orm.select().from(invitations).where(standing(code)).get())?.role ?? ""
  }

  /** Take an invitation: its account made, the link spent. What the form got wrong keeps it. */
  accept(code: string, given: NewAccount): Account {
    const asked = checked(given)
    return this.#board.write((orm) => {
      const held = orm.select().from(invitations).where(standing(code)).get()
      if (!held) throw new InvitationSpent()
      const account = insert(orm, asked, roleOf(held.role))
      orm.delete(invitations).where(eq(invitations.id, held.id)).run()
      return account
    })
  }

  // -- the audit --------------------------------------------------------------

  /**
   * One thing done to a ticket from the console. Never a reason for the write to fail. `by`
   * names who did it when no account did: an MCP client, by the name it registered under.
   */
  record(ticket: string, who: Account | null, action: string, detail = "", by = ""): void {
    const row = { ticket: bare(ticket), at: stamp(), who: who?.name ?? by, email: who?.email ?? "", action, detail }
    quietly(undefined, () => {
      this.#board.write((orm) => orm.insert(audit).values(row).run())
    })
  }

  /** What was done to one ticket from the console, newest first. */
  journal(ticket: string) {
    const { at, who, email, action, detail } = audit
    return this.#board.read((orm) =>
      orm
        .select({ at, who, email, action, detail })
        .from(audit)
        .where(eq(audit.ticket, bare(ticket)))
        .orderBy(desc(audit.id))
        .limit(AUDIT_SHOWN)
        .all(),
    )
  }
}
