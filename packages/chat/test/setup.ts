import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

/* What jsdom leaves out and the components reach for: Base UI measures what it
 * lays out, the message bar previews a file by an object URL. */
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.scrollTo ??= () => {}
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList
URL.createObjectURL ??= () => "blob:preview"
URL.revokeObjectURL ??= () => {}

afterEach(cleanup)
