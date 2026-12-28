import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { ConsolePane } from "./console-pane"

/* The conversation, drawn again: only the message that changed is.
 *
 * Every chunk of a streamed answer, every change of the console's state draws
 * the conversation again; a message already said must not be — with its Markdown,
 * a hundred of them were most of a keystroke. Each message is counted where it
 * is drawn (`ChatMessage`): a callback every answer is handed, new at each
 * render, is what used to draw them all.
 *
 * Around it, only what it reads: the console's state, which a test changes to
 * draw the conversation again, and `useChat`'s messages. The bar and the
 * header's pickers are tested where they live.
 */

interface Message {
  id: string
  role: "user" | "assistant"
  parts: ({ type: "text"; content: string } | { type: "tool-call"; id: string; name: string; arguments: string; state: string })[]
  createdAt?: Date
  metadata?: unknown
}

const world = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  messages: [] as Message[],
  listeners: new Set<() => void>(),
  drawn: {} as Record<string, number>,
  filled: [] as [string, [number, number] | undefined][],
  sent: [] as string[],
  said: [] as [string, unknown][],
  failing: [] as unknown[],
  fixed: [] as unknown[],
  rechecked: 0,
  onSend: null as null | ((text: string, attachments: unknown[]) => Promise<boolean>),
}))

function change(state: Record<string, unknown>, messages = world.messages) {
  act(() => {
    world.state = { ...world.state, ...state }
    world.messages = messages
    for (const listener of world.listeners) listener()
  })
}

vi.mock("@/hooks/use-console", async () => {
  const { useSyncExternalStore } = await import("react")
  const subscribe = (listener: () => void) => {
    world.listeners.add(listener)
    return () => world.listeners.delete(listener)
  }
  return { useConsole: () => useSyncExternalStore(subscribe, () => world.state) }
})

vi.mock("@tanstack/ai-react", () => ({
  useChat: () => ({
    messages: world.messages,
    sendMessage: (text: string, options: unknown) => {
      world.said.push([text, options])
      return Promise.resolve()
    },
  }),
}))

vi.mock("@/lib/agui", async (original) => ({
  ...(await original<typeof import("@/lib/agui")>()),
  connectionFor: () => ({}),
}))

vi.mock("@ponos/chat", async (original) => {
  const { useImperativeHandle } = await import("react")
  return {
    ...(await original<typeof import("@ponos/chat")>()),
    ChatMessage: ({ message }: { message: Message }) => {
      world.drawn[message.id] = (world.drawn[message.id] ?? 0) + 1
      return <p>{message.parts.map((part) => ("content" in part ? part.content : "")).join("")}</p>
    },
    Composer: ({
      ref,
      onSend,
    }: {
      ref: import("react").Ref<unknown>
      onSend: (text: string, attachments: unknown[]) => Promise<boolean>
    }) => {
      world.onSend = onSend
      useImperativeHandle(ref, () => ({
        add: () => {},
        focus: () => {},
        fill: (words: string, selection?: [number, number]) => world.filled.push([words, selection]),
      }))
      return null
    },
  }
})
vi.mock("./use-health", () => ({ useHealth: () => ({ failing: world.failing, report: { checked_at: "2026-12-21T09:00:00Z" }, recheck: () => void world.rechecked++, fix: (check: unknown) => Promise.resolve(void world.fixed.push(check)) }) }))
vi.mock("./model-picker", () => ({ ModelPicker: () => null }))
vi.mock("./talk-history", () => ({ TalkHistory: () => null }))

const text = (id: string, role: Message["role"], content: string): Message => ({
  id,
  role,
  parts: [{ type: "text", content }],
})

beforeEach(() => {
  world.drawn = {}
  world.filled = []
  world.sent = []
  world.said = []
  world.onSend = null
  world.failing = []
  world.fixed = []
  world.rechecked = 0
  world.listeners.clear()
  world.messages = [text("u1", "user", "Hello"), text("a1", "assistant", "Hi there")]
  world.state = {
    chat: { id: "c1", title: "", dictation: { ready: true } },
    transcript: [],
    busy: false,
    commanding: false,
    stopping: false,
    queue: [],
    held: false,
    limited: false,
    elsewhere: { running: 0 },
    runner: null,
    newChat: () => Promise.resolve(),
    reloadState: () => {},
    submit: (text: string) => {
      world.sent.push(text)
      return Promise.resolve(true)
    },
    stopChat: () => Promise.resolve(),
    say: () => {},
  }
})

describe("the conversation", () => {
  test("a message already drawn is not drawn again when the conversation is", () => {
    render(<ConsolePane />)
    expect(world.drawn).toEqual({ u1: 1, a1: 1 })

    // Another conversation started, then ended: this one is drawn again, its messages are not.
    change({ elsewhere: { running: 1 } })
    change({ elsewhere: { running: 0 } })
    expect(world.drawn).toEqual({ u1: 1, a1: 1 })
  })

  test("while an answer streams, only that answer is drawn again", () => {
    render(<ConsolePane />)
    const asked = [...world.messages, text("u2", "user", "And now?")]
    change({ busy: true }, [...asked, text("a2", "assistant", "Let")])
    const before = { ...world.drawn }

    for (const chunk of ["Let me", "Let me look", "Let me look at it."])
      change({}, [...asked, text("a2", "assistant", chunk)])

    expect(world.drawn).toEqual({ ...before, a2: before.a2! + 3 })
    expect(screen.getByText("Let me look at it.")).toBeTruthy()
  })

  test("a screen reader hears what is added, not each streamed word", () => {
    render(<ConsolePane />)
    const log = screen.getByRole("log")
    expect(log.getAttribute("aria-live")).toBe("polite")
    expect(log.getAttribute("aria-relevant")).toBe("additions")
  })
})

describe("an empty conversation", () => {
  beforeEach(() => {
    world.messages = []
  })

  const suggestion = (name: RegExp) => screen.getByRole("button", { name })

  test("offers its six ways in under the welcome", () => {
    render(<ConsolePane />)
    expect(screen.getByRole("list", { name: "Suggestions" }).querySelectorAll("button")).toHaveLength(6)
  })

  test("a sentence is written into the bar, its first blank selected, and not sent", () => {
    render(<ConsolePane />)
    fireEvent.click(suggestion(/Create a recurring task/))
    const line = "Create a recurring task in the project …, every …: …"
    expect(world.filled).toEqual([[line, [line.indexOf("…"), line.indexOf("…") + 1]]])
    expect(world.sent).toEqual([])
  })

  test("a command runs at once", () => {
    render(<ConsolePane />)
    fireEvent.click(suggestion(/See the board's status/))
    expect(world.sent).toEqual([">status"])
    expect(world.filled).toEqual([])
  })

  test("they are gone once something is said", () => {
    render(<ConsolePane />)
    change({}, [text("u1", "user", "Hello")])
    expect(screen.queryByRole("list", { name: "Suggestions" })).toBeNull()
  })
})

/* When things were said: the hour under an answer, a line where a day starts
 * once the conversation covers more than one, and while a turn runs, a clock
 * that goes without drawing the conversation again. */
describe("the time of the conversation", () => {
  const on = (day: number, hour: number) => new Date(2026, 11, day, hour, 5)
  const timed = (message: Message, at: Date): Message => ({ ...message, createdAt: at })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("an answer wears its hour; a conversation of one day has no line of day", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: on(21, 16) })
    world.messages = [timed(text("u1", "user", "Hello"), on(21, 9)), timed(text("a1", "assistant", "Hi"), on(21, 9))]
    const { container } = render(<ConsolePane />)
    expect(container.querySelectorAll("[data-slot=day-line]")).toHaveLength(0)
    const footer = container.querySelector("[data-slot=said][data-role=workspace] [data-slot=said-footer]")
    expect(footer?.textContent).toBe("09:05")
    // What you said has its hour too, shown on the hover.
    expect(container.querySelector("[data-slot=said][data-role=you] [data-slot=said-at]")?.textContent).toBe("09:05")
  })

  test("over several days, a line opens each one: the date, yesterday, today", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: on(21, 16) })
    world.messages = [
      timed(text("u1", "user", "Hello"), on(18, 9)),
      timed(text("a1", "assistant", "Hi"), on(18, 9)),
      timed(text("u2", "user", "Again"), on(20, 9)),
      timed(text("a2", "assistant", "Yes"), on(20, 9)),
      timed(text("u3", "user", "Now"), on(21, 9)),
    ]
    render(<ConsolePane />)
    const lines = screen.getAllByRole("separator").map((line) => line.textContent)
    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatch(/^Friday,? 18 December$/)
    expect(lines.slice(1)).toEqual(["Yesterday", "Today"])
  })

  test("while a turn runs, its clock goes and the step it is on is said, the messages not drawn again", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: on(21, 9) })
    const asked = [...world.messages, timed(text("u2", "user", "Read it"), new Date())]
    const call = { type: "tool-call" as const, id: "c1", name: "Read", arguments: "{}", state: "input-complete" }
    const { container } = render(<ConsolePane />)
    change({ busy: true }, [...asked, { id: "a2", role: "assistant", parts: [call] }])
    const clock = container.querySelector("[data-slot=working-clock]")!
    expect(clock.textContent).toBe("0:00")
    expect(within(container.querySelector<HTMLElement>("[data-slot=working]")!).getByRole("status").textContent).toContain("Reads a file")
    const before = { ...world.drawn }

    act(() => {
      vi.advanceTimersByTime(3_000)
    })
    expect(clock.textContent).toBe("0:03")
    expect(world.drawn).toEqual(before)

    change({ busy: false }, [...asked, text("a2", "assistant", "Done")])
    expect(container.querySelector("[data-slot=working]")).toBeNull()
  })
})

describe("what a message offers", () => {
  const failed = (id: string): Message => ({
    ...text(id, "assistant", "Halfway"),
    metadata: { ponos: { role: "error", error: "The model is overloaded." } },
  })

  test("Copy puts the message's Markdown on the clipboard, and says so", async () => {
    const written: string[] = []
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (said: string) => Promise.resolve(void written.push(said)) },
    })
    render(<ConsolePane />)
    const copies = screen.getAllByRole("button", { name: "Copy the message" })
    expect(copies).toHaveLength(2)
    await act(async () => fireEvent.click(copies[1]!))
    expect(written).toEqual(["Hi there"])
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy()
    expect(screen.getAllByRole("status").map((status) => status.textContent)).toContain("Copied")
    expect(world.drawn).toEqual({ u1: 1, a1: 1 })
  })

  test("your last message alone is edited, and sent it replaces itself", async () => {
    world.messages = [...world.messages, text("u2", "user", "And the drafts?"), text("a2", "assistant", "Two.")]
    render(<ConsolePane />)
    const edits = screen.getAllByRole("button", { name: "Edit and send again" })
    expect(edits).toHaveLength(1)
    fireEvent.click(edits[0]!)
    expect(world.filled).toEqual([["And the drafts?", undefined]])
    expect(screen.getByText("Editing your last message: its answer will be replaced.")).toBeTruthy()
    // Back in the field: no message is drawn again for it.
    expect(world.drawn).toEqual({ u1: 1, a1: 1, u2: 1, a2: 1 })

    await act(async () => void (await world.onSend!("And the ideas?", [])))
    expect(world.said).toEqual([["And the ideas?", { body: { attachments: [], replaces: "u2" } }]])
    expect(screen.queryByText("Editing your last message: its answer will be replaced.")).toBeNull()
  })

  test("nothing is edited nor tried again while a turn runs", () => {
    world.messages = [text("u1", "user", "Hello"), failed("a1")]
    render(<ConsolePane />)
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
    change({ busy: true })
    expect(screen.queryByRole("button", { name: "Edit and send again" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })

  test("a turn that failed is tried again with the message it answered", () => {
    world.messages = [text("u1", "user", "Hello"), failed("a1")]
    render(<ConsolePane />)
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(world.said).toEqual([["Hello", { body: { attachments: [], replaces: "u1" } }]])
  })

  test("an answer offers to become a ticket, and your messages do not", () => {
    render(<ConsolePane />)
    expect(screen.getAllByRole("button", { name: "Make a ticket of this answer" })).toHaveLength(1)
  })
})

describe("a message nobody was signed in to answer", () => {
  const NOBODY = "Not logged in · Please run /login"
  const check = {
    code: "claude.login",
    params: { name: "OpenRouter" },
    fix: { action: "use_provider", label: "Use OpenRouter", confirm: "Billed by {{name}}.", missing: "", target: "openrouter" },
  }

  test("says so with the way to the setting, and none of Claude Code's own words", async () => {
    world.messages = [
      text("u1", "user", "Hello"),
      { ...text("a1", "assistant", NOBODY), metadata: { ponos: { role: "error", error: NOBODY } } },
    ]
    render(<ConsolePane />)
    expect(await screen.findByText(/^Claude Code is not signed in on this machine/)).toBeTruthy()
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(document.body.textContent).not.toContain("/login")
    expect(screen.getByRole("link", { name: "Choose who answers the sessions" }).getAttribute("href")).toContain("models")
    expect(screen.queryByRole("button", { name: "Use OpenRouter" })).toBeNull()
  })

  test("asks for the health again when the answer held is older than the message", async () => {
    const said = (hour: string) => [{ ...text("a1", "assistant", NOBODY), createdAt: new Date(`2026-12-21T${hour}:00Z`) }]
    world.messages = said("08:00")
    const { unmount } = render(<ConsolePane />)
    await screen.findByTestId("signed-out")
    expect(world.rechecked).toBe(0)
    unmount()
    world.messages = said("10:00")
    render(<ConsolePane />)
    await screen.findByTestId("signed-out")
    expect(world.rechecked).toBe(1)
  })

  test("offers the key saved here, once confirmed", async () => {
    world.failing = [check]
    world.messages = [text("u1", "user", "Hello"), text("a1", "assistant", NOBODY)]
    render(<ConsolePane />)
    fireEvent.click(await screen.findByRole("button", { name: "Use OpenRouter" }))
    const asked = await screen.findByRole("alertdialog")
    expect(asked.textContent).toContain("Billed by OpenRouter.")
    expect(world.fixed).toEqual([])
    await act(async () => fireEvent.click(within(asked).getByRole("button", { name: /Use OpenRouter/ })))
    expect(world.fixed).toEqual([check])
  })
})
