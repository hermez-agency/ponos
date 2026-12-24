import { argumentsOf, type ToolCallPart } from "@ponos/chat"

/* What a tool call is doing, in plain words: a sentence of the dictionary,
 * never the tool's name — that one is a click away, in the step once open. */

const STEP_TITLES: Record<string, string> = {
  Read: "Reads a file",
  Grep: "Searches the code",
  Glob: "Searches the code",
  Edit: "Edits a file",
  MultiEdit: "Edits a file",
  Write: "Edits a file",
  NotebookEdit: "Edits a file",
  WebFetch: "Reads a web page",
  WebSearch: "Searches the web",
  Task: "Hands over to a helper",
  Agent: "Hands over to a helper",
  TodoWrite: "Updates its to-do list",
}

/** The plain-words title of a step, and the description the model wrote for it. */
export function stepTitle(call: ToolCallPart): { title: string; subtitle?: string } {
  const name = call.name
  if (name.startsWith("mcp__claude-in-chrome__") || name.startsWith("mcp__Claude_Browser__")) {
    return { title: "Looks in the browser" }
  }
  if (name.startsWith("mcp__ponos__")) return { title: "Looks in the tickets" }
  if (name === "Bash") {
    const args = argumentsOf(call)
    const command = typeof args.command === "string" ? args.command.trim() : ""
    const description = typeof args.description === "string" ? args.description.trim() : undefined
    const title = /^(?:\S+\/)?ponos(?:\s|$)/.test(command)
      ? "Looks in the tickets"
      : "Looks at the disk"
    return { title, subtitle: description || undefined }
  }
  return { title: STEP_TITLES[name] ?? "Uses a tool" }
}
