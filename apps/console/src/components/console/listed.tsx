import * as React from "react"
import { ActionList, type FormGroupProviderPropsInterface, type InputControllerComponentInterface } from "react-data-form"
import {
  ViewResourceContextProvider,
  createResourceCollection,
  createViewResource,
  layout,
  useCurrentViewResourceContext,
  useListViewContext,
  type IconType,
  type LoadErrorProps,
  type ViewResource,
} from "react-resource-view"

import { TypingContext } from "@/components/console/held-form"
import { Button } from "@/components/ui/button"
import { why } from "@/lib/api"
import { useT } from "@/lib/i18n"
// The dialect in place before a list is declared.
import "@/lib/resource-view"
import { cn } from "@/lib/utils"

/* A list that is a part of a page — the keys under their form, the memories
 * under their filters — read by react-resource-view and drawn by the page.
 *
 * The package asks the server, keeps the rows while a filter asks for others,
 * drops an answer that comes back late, says what went wrong and asks again
 * when something was written (`reread`). What a row looks like stays with the
 * page that knows its gestures: such a list has one layout, which hands the
 * rows to `draw`.
 *
 * A server's answer often says more than its rows — how many files there are in
 * all, whether a proposal waits. It travels with the collection, and `draw`,
 * `top` and `bottom` are given it.
 *
 * Declared by the page that draws it, not in `resources/`: those are the
 * console's first load, and these are pages opened now and then. None has an
 * address of its own, so the scope need not know them.
 *
 * The package draws a header over every list, a rule under it, even with no
 * title, no layout and no button to put there: it is hidden here, the card
 * around having said what the list is. It is react-resource-view's to leave
 * out: https://github.com/hermez-agency/react-resource-view/issues/295
 */

export interface Row<T> {
  "@id": string
  "@type": string
  id: string
  row: T
}

export interface Listing<T, Answer> {
  resource: ViewResource<Row<T>, Row<T>>
  /** Never set: what the server answers with, for the types alone. */
  answer?: Answer
}

/** Where the list is with its answer, for what the page says around it. */
export interface Reading<Answer> {
  /** What was last answered, kept while another is asked for. */
  answer?: Answer
  asking: boolean
}

interface Drawn {
  /** Whether a search is being typed. */
  typing: boolean
  onReading?: (reading: Reading<never>) => void
  waiting?: string
  draw: (rows: never[], answer: never) => React.ReactNode
  top?: (answer: never) => React.ReactNode
  bottom?: (answer: never) => React.ReactNode
}

const DrawnContext = React.createContext<Drawn | null>(null)

const useAnswer = () => (useCurrentViewResourceContext().data as { answer?: never } | undefined)?.answer

/** What the server last answered for the list this is drawn in: its filter bar's choices are often in it. */
export function useAnswerOf<T extends { id: string | number }, Answer>(_: Listing<T, Answer>): Answer | undefined {
  return useAnswer()
}

/* While a search is typed, then asked for, the rows stay those it was typed
 * over. The answer to an earlier filter may still land in between: drawn, it
 * would put another row under a click for the time the search takes. */
function Rows() {
  const { rows } = useListViewContext()
  const answer = useAnswer()
  const { isLoading: asking } = useCurrentViewResourceContext()
  const drawn = React.use(DrawnContext)
  const settled = React.useRef<{ rows: never[]; answer: never } | null>(null)
  if (!drawn || !answer) return null
  const read = { rows: rows.map((one) => (one.data as unknown as Row<never>).row), answer }
  if (!settled.current || !(drawn.typing || asking)) settled.current = read
  return <>{drawn.draw(settled.current.rows, settled.current.answer)}</>
}

function Top() {
  const answer = useAnswer()
  const { isLoading: asking } = useCurrentViewResourceContext()
  const drawn = React.use(DrawnContext)
  const tell = React.useRef(drawn?.onReading)
  tell.current = drawn?.onReading
  React.useEffect(() => tell.current?.({ answer, asking }), [answer, asking])
  if (!answer) return asking && drawn?.waiting ? <p className="text-muted-foreground text-sm">{drawn.waiting}</p> : null
  return <>{drawn?.top?.(answer)}</>
}

function Bottom() {
  const answer = useAnswer()
  return answer ? <>{React.use(DrawnContext)?.bottom?.(answer)}</> : null
}

function Problem({ error, retry }: LoadErrorProps) {
  const t = useT()
  return (
    <div
      role="alert"
      className="text-warning border-warning/30 bg-warning/10 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm"
    >
      <span>{why(error)}</span>
      <Button size="xs" variant="outline" onClick={retry}>
        {t("Try again")}
      </Button>
    </div>
  )
}

const refused = async (): Promise<never> => {
  throw new Error("this list writes through its page")
}

/** Declares a list: where it is read, and what it is filtered by. */
export function listing<T extends { id: string | number }, Answer>(
  id: string,
  {
    name,
    path,
    icon,
    read,
    rows,
    filters,
    bar: Bar,
  }: {
    name: string
    path: string
    icon: IconType
    read: (filter: Record<string, string>) => Promise<Answer>
    rows: (answer: Answer) => T[]
    /** The filters, and the bar that lays them out. */
    filters?: Record<string, { controller: InputControllerComponentInterface }>
    bar?: React.FC
  }
): Listing<T, Answer> {
  const resource = createViewResource<Row<T>, Row<T>>(id, {
    name,
    path,
    icon,
    // The page has the gestures: the package offers none of its own.
    permissions: { read: false, create: false, update: false, delete: false, export: false },
    repository: {
      getCollection: async (filter) => {
        const answer = await read((filter ?? {}) as Record<string, string>)
        const items = rows(answer).map((row) => ({
          "@id": `${path}/${row.id}`,
          "@type": id,
          id: String(row.id),
          row,
        }))
        return { data: { ...createResourceCollection({ id: path, items, totalItems: items.length }), answer } } as never
      },
      getItem: refused,
      createItem: refused,
      updateItem: refused,
      removeItem: refused,
    },
    views: {
      list: {
        // The server answers them all at once: one page.
        pageSize: 10_000,
        layouts: [layout.custom({ type: "drawn", components: { list: Rows } })],
        rowActions: [],
        components: { empty: Rows, top: Top, bottom: Bottom, error: Problem, pagination: null },
        ...(filters
          ? { filters: { components: { formInputs: Bar, formGroupProvider: Bare }, inputs: filters } }
          : {}),
      },
    },
  })
  return { resource }
}

/** A filter names itself: no label over it. */
function Bare({ formInput, onChange, formInputComponent: Control }: FormGroupProviderPropsInterface) {
  return <Control formInput={formInput} onChange={onChange} />
}

/** The list, drawn where the page puts it. */
export function Listed<T extends { id: string | number }, Answer>({
  of,
  filter,
  draw,
  top,
  bottom,
  onReading,
  waiting,
  className,
}: {
  of: Listing<T, Answer>
  /** What the list is held to, whatever its filters say. Read once: key the list by it. */
  filter?: Record<string, string>
  draw: (rows: T[], answer: Answer) => React.ReactNode
  top?: (answer: Answer) => React.ReactNode
  bottom?: (answer: Answer) => React.ReactNode
  /** Told each time it asks and each time it is answered. */
  onReading?: (reading: Reading<Answer>) => void
  /** Said while the first answer is awaited, where that takes a moment. */
  waiting?: string
  className?: string
}) {
  const [typing, setTyping] = React.useState(false)
  return (
    <DrawnContext value={{ draw, top, bottom, onReading, waiting, typing } as Drawn}>
      <TypingContext value={setTyping}>
        <div className={cn("min-w-0 [&_:has(>[data-slot=list-toolbar])]:gap-0 [&_[data-slot=list-header]]:hidden", className)}>
          <ViewResourceContextProvider resource={of.resource} resourceAction={ActionList.list} filter={filter} />
        </div>
      </TypingContext>
    </DrawnContext>
  )
}

/** Something was written: the list is asked again wherever it is on screen, with the filters it shows. */
export function reread<T extends { id: string | number }, Answer>({ resource }: Listing<T, Answer>) {
  resource.onChange.publish({ data: {} as Row<T>, action: ActionList.update })
}

/**
 * One request for the lists of a page that read the same answer.
 *
 * The accounts and the invitations come together: what is asked in the same go
 * shares the answer. Only in the same go — an answer on its way when something
 * is written does not hold it.
 */
export function together<Answer>(read: () => Promise<Answer>): () => Promise<Answer> {
  let shared: Promise<Answer> | null = null
  return () => {
    if (!shared) {
      shared = read()
      window.setTimeout(() => {
        shared = null
      }, 0)
    }
    return shared
  }
}
