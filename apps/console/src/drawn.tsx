/**
 * The console's page, in the browser alone.
 *
 * Nothing of it is drawn by the server: the page is what this browser keeps — its language,
 * its theme, its columns — over a board that comes by the API and the stream. The server
 * sends the document around it, and its bundle does not hold the page at all: Start cuts the
 * other side of an isomorphic function out, and the imports it was alone to use.
 */

import { createIsomorphicFn } from "@tanstack/react-start"

import { Console } from "./App.tsx"
import { Page } from "./page.tsx"

const drawn = createIsomorphicFn()
  .server(() => null)
  .client(() => (
    <Page>
      <Console />
    </Page>
  ))

export function ConsolePage() {
  return drawn()
}
