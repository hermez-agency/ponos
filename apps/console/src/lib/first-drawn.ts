import * as React from "react"

import { usePhone } from "./phone"

/* A board of cards, in several goes: what the screen shows first, the rest right after.
 *
 * The board drew its thirty cards of Done and as many of Cancelled before
 * anything of it was seen, for the six of each that fit, in columns the screen
 * has no room for: in the desktop app they were most of the wait. They still
 * all come — the browser's own search finds them, a column is picked whole, a
 * card is dragged past them — a few at a time, each lot a transition the
 * browser may interrupt.
 */

/** The shortest a card of a column gets, with the gap under it: a title on one line, and its foot. */
const CARD = 100
/** What the package keeps of the screen for what is over and under a column's cards (its `max-h-[calc(100dvh-14rem)]`). */
const AROUND = 224
/** The narrowest a column is drawn, with the gap beside it (`COLUMN_MIN`, in `resources/tickets.tsx`). */
const COLUMN = 348
/** How many more each lot draws, in every column. */
const LOT = 6

/** How many cards a column shows without scrolling, and one more: it is as tall with them as with all of them. */
export const fitting = (height: number) => Math.max(1, Math.ceil((height - AROUND) / CARD)) + 1

/** Whether that many cards are more than a column shows without scrolling. */
export const overflows = (cards: number) => cards >= fitting(window.innerHeight)

/** Which of `count` columns the screen has room for, opened on the one at `from`: the first, and the one after the last. */
export function inSight(count: number, from: number, width: number): [number, number] {
  const room = Math.ceil(width / COLUMN)
  // Opened on one of the last, the strip stops at its end and shows those before it.
  const first = Math.max(0, Math.min(from, count - room))
  return [first, first + room]
}

export interface FirstDrawn {
  /** How many cards a column in sight draws for now. */
  near: number
  /** And one the board has to be scrolled to: a single card at first, so that it does not say it is empty. */
  far: number
}

const ALL: FirstDrawn = { near: Infinity, far: Infinity }

/**
 * How many cards of each column to draw for now, `most` being the longest: `Infinity` once they are all there.
 *
 * Not on a phone, whose one column is as tall as its cards and scrolls the
 * page: cut short, going back to it would not find the place it was left at.
 */
export function useFirstDrawn(most: number): FirstDrawn {
  const phone = usePhone()
  const [drawn, setDrawn] = React.useState<FirstDrawn>(() =>
    phone ? ALL : { near: fitting(window.innerHeight), far: 1 }
  )
  React.useEffect(() => {
    // Nothing to complete until the board has come: an empty one is not all of it.
    if (!most || drawn === ALL) return
    // After the frame that shows the lot before.
    let timer: number | undefined
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() =>
        React.startTransition(() =>
          setDrawn(({ near, far }) => (far + LOT >= most ? ALL : { near: near + LOT, far: far + LOT }))
        )
      )
    })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [drawn, most])
  return drawn
}
