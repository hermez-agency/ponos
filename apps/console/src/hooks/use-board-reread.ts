import * as React from "react"

import { subscribeBoard } from "@/lib/board-store"

/* A list of tickets, read again whenever the board moves.
 *
 * `drawn`: whether the list holds its first rows. It is read once more then,
 * because a move that lands while those rows are being drawn is lost: the
 * package throws away the read under way when a list goes from no rows to
 * some, and the card stayed in its old column until the board moved again. */
export function useBoardReread(fetchData: () => void, drawn: boolean) {
  const latest = React.useRef(fetchData)
  latest.current = fetchData
  React.useEffect(() => subscribeBoard(() => latest.current()), [])
  React.useEffect(() => {
    if (drawn) latest.current()
  }, [drawn])
}
