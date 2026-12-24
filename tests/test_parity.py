"""`scripts/parity.py`: the inventory of the TypeScript rewrite, kept beside the code."""

from __future__ import annotations

import sys

from support import ROOT, case

sys.path.insert(0, str(ROOT / "scripts"))

import parity  # noqa: E402

EMPTY = "# Parité\n<!-- parity:modules -->\n<!-- /parity -->\nLe texte autour.\n"


@case
def the_inventory_keeps_what_was_written_beside_an_item() -> None:
    """A list redrawn from the code loses no state, and a `|` of a type breaks no row."""
    page = parity.drawn(EMPTY, "modules", {"a.py": "Reads.", "b.py": "int | None"})
    assert parity.rows(page, "modules") == dict.fromkeys(
        ("a.py", "b.py"), ("à porter", "", "", "")
    ), page
    written = page.replace("Reads. | à porter | | | |", "Reads. | porté | PON-1 | `abc` | no |")
    assert written != page, page

    after = parity.drawn(written, "modules", {"a.py": "Reads twice.", "c.py": "New."})
    assert parity.rows(after, "modules") == {
        "a.py": ("porté", "PON-1", "`abc`", "no"),
        "c.py": ("à porter", "", "", ""),
    }, after
    assert list(parity.differences(written, after)) == ["modules: + c.py", "modules: - b.py"]
    assert after.endswith("<!-- /parity -->\nLe texte autour.\n"), after


@case
def the_inventory_of_this_repository_names_every_list_and_a_ticket_for_what_is_ported() -> None:
    page = parity.PARITY.read_text(encoding="utf-8")
    for name in parity.LISTS:
        found = parity.rows(page, name)
        assert found, name
        for item, (state, ticket, commit, _) in found.items():
            assert state != parity.DONE or (ticket and commit), f"{item}: by whom, from what?"
