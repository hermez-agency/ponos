/* A part of the page that did not arrive is asked for once more.
 *
 * Every `import()` of the console and of its packages goes through this — the
 * build writes it in (`vite.config.ts`, `retryImports`), since the views of
 * react-resource-view are behind `import()`s of its own that no call here can
 * reach. A request cut on the way — a laptop changing networks, a phone leaving
 * the Wi-Fi — is over by the second try, and nobody sees it.
 *
 * In place, never by reloading the page: nothing typed is lost, and nothing can
 * loop. A browser that remembers a failed import (the older rule of the
 * standard) fails the second time without asking; the error screen's Reload is
 * for that one, and for a tab left open across an update.
 */
export function retried<T>(load: () => Promise<T>): Promise<T> {
  return load().catch(() => load())
}
