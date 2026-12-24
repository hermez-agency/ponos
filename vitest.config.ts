import { defineConfig } from "vitest/config"

/** One run for the whole rewrite; `frontend/` keeps its own suites. */
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
  },
})
