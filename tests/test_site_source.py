"""`site.toml`: what Ponos provides to its site, hermez-agency/ponos-website, and all it reads.

The site is built there, from a clone of this repository, every night. Nothing
here builds it: what a pull request can break is the agreement itself — a file
moved without its line, a picture of the guide the site is not given — and that
is read from this tree alone.
"""

from __future__ import annotations

import re
import tomllib
from pathlib import Path
from typing import Any

from support import ROOT, case


def _manifest() -> dict[str, Any]:
    return tomllib.loads((ROOT / "site.toml").read_text(encoding="utf-8"))


@case
def every_path_site_toml_names_is_there() -> None:
    """The site's build stops on the first one missing, and the site stays as it was."""
    given = _manifest()
    named = [
        *given["documentation"].values(),
        *given["changelog"].values(),
        *given["tokens"]["files"],
        *given["files"],
    ]
    missing = [name for name in named if not (ROOT / name).exists()]
    assert not missing, f"site.toml names what is not there: {missing}"
    assert {"guide", "contributing", "readme"} <= set(given["documentation"])
    assert {"notes", "highlights"} <= set(given["changelog"])


@case
def every_picture_of_the_guide_is_one_the_site_is_given() -> None:
    """A picture added to the guide reaches the site without a copy made by hand."""
    given = [ROOT / name for name in _manifest()["files"]]
    pages = [*sorted((ROOT / "guide").glob("*.md")), ROOT / "CONTRIBUTING.md"]
    for page in pages:
        text = page.read_text(encoding="utf-8")
        # What is written between backticks or in a fence is an example, not a picture.
        text = re.sub(r"```.*?```|`[^`\n]*`", "", text, flags=re.S)
        for link in re.findall(r'(?:!\[[^\]]*\]\(|src="|srcset=")([^)"\s]+)', text):
            if re.match(r"https?:", link):
                continue
            picture = (page.parent / link.split("#")[0]).resolve()
            # Elsewhere in the repository, the site sends its reader to GitHub: nothing to give.
            if not any(ROOT / kept in picture.parents for kept in ("docs", "mascot")):
                continue
            assert any(picture == path or Path(path) in picture.parents for path in given), (
                f"{page.relative_to(ROOT)} shows {link}, which site.toml does not provide"
            )
