import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    name: "chat",
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/setup.ts"],
  },
})
