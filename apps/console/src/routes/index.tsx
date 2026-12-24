import { Conversation } from "@ponos/chat"
import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/")({ component: Home })

/** The page that holds the place of the console, until PON-873 brings it over. */
function Home() {
  return (
    <main>
      <h1>Ponos</h1>
      <Conversation
        labels={{ conversation: "Conversation", user: "You", assistant: "Ponos" }}
        messages={[{ id: "1", role: "assistant", text: "The TypeScript console is being written." }]}
      />
    </main>
  )
}
