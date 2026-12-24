import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: "127.0.0.1", port: 5175 },
  // Beside the package's own `dist/`, which it must not end up in.
  build: { outDir: "../node_modules/.example", emptyOutDir: true },
})
