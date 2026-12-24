"""The Python console behind the TypeScript one, for `bridge.ts`: `ponos`, reading the board each time.

A console holds the tickets it last read, and for fifteen seconds the ones it wrote: it is
alone to write from a page. Here the one in front writes too, and a page the Python still
draws would say what was true before.

It loads, then waits for a line before it reads anything: the first connection asks for a
console started anew, and the test's five seconds are not for loading one.
"""

from __future__ import annotations

import sys

from ponos import store
from ponos.__main__ import main
from ponos.web import app, board


class Fresh(board.Reader):
    _asked: tuple[store.Store, str, str] | None = None

    def get(self, page_id: str) -> store.Page | None:
        return None

    def pages(self) -> list[store.Page]:
        return self.read(*self._asked) if self._asked else []

    def read(self, client: store.Store, database: str, status: str) -> list[store.Page]:
        self._asked = (client, database, status)
        self._held = {}
        self._full_at = 0.0
        return super().read(client, database, status)


if __name__ == "__main__":
    board.Reader = Fresh  # type: ignore[misc]
    assert app  # What `service run` serves, and the longest to load.
    sys.stdin.readline()
    sys.exit(main())
