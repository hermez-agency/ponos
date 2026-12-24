/** The page of « Sans projet », kept there and called in the runner's language — `projectless.ensure`. */

import { PROJECTLESS_ID, PROJECTLESS_NAMES, projectlessName } from "@ponos/core"
import { eq } from "drizzle-orm"

import { preciseStamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { boardPages } from "./schema.ts"

function own(title: string): boolean {
  return Object.values(PROJECTLESS_NAMES).includes(title)
}

/**
 * Renamed only from one of its own names: a page somebody called otherwise keeps what
 * they called it. A database that cannot be written is left as it is — the page is a
 * convenience of the board, never a reason to stop.
 */
export function ensureProjectless(board: Database, language: string): void {
  const wanted = projectlessName(language)
  quietly(undefined, () =>
    board.write((orm) => {
      const page = orm.select().from(boardPages).where(eq(boardPages.id, PROJECTLESS_ID)).get()
      if (!page) {
        const now = preciseStamp()
        orm
          .insert(boardPages)
          .values({ id: PROJECTLESS_ID, collection: "projects", title: wanted, created: now, edited: now })
          .run()
      } else if (page.trashed || own(page.title)) {
        const title = own(page.title) ? wanted : page.title
        if (page.trashed || title !== page.title) {
          orm.update(boardPages).set({ title, trashed: false }).where(eq(boardPages.id, PROJECTLESS_ID)).run()
        }
      }
    }),
  )
}
