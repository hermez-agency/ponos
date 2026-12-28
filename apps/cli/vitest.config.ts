import { defineConfig } from "vitest/config"

// `clock.mjs`: the day the snapshots were written, whatever the day it is.
export default defineConfig({
  test: { name: "cli", environment: "node", include: ["test/**/*.test.{ts,tsx}"], setupFiles: ["../console/test/clock.mjs"], env: { TZ: "Europe/Paris" } },
})
