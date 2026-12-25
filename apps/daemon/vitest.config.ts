import { defineConfig } from "vitest/config"

export default defineConfig({ test: { name: "daemon", environment: "node", include: ["test/**/*.test.{ts,tsx}"], testTimeout: 20_000 } })
