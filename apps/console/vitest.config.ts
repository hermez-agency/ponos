import { defineConfig } from "vitest/config"

// `clock.mjs`: the day the snapshots were written, whatever the day it is.
export default defineConfig({
  test: { name: "console", environment: "node", include: ["test/**/*.test.ts"], testTimeout: 20_000, setupFiles: ["test/clock.mjs"], env: { TZ: "Europe/Paris" } },
})
