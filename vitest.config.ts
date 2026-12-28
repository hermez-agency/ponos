import { defineConfig } from "vitest/config"

/** One run for every package; the pages of the console have their own (`test:components`, `test:e2e`). */
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
  },
})
