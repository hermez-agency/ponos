"""`site.toml`: what Ponos provides to its site, and the only thing the site reads of it."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Iterable
from pathlib import Path

from support import ROOT, case
from website import source


def _copied(names: Iterable[str], folder: Path) -> None:
    for name in names:
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, folder / name)


def _provided_files() -> set[str]:
    """Every file `site.toml` names, and itself, from the root of the repository."""
    given = source.provided()
    paths = [
        source.MANIFEST, given.contributing, given.readme, given.changelog, given.highlights,
        *given.guide.rglob("*.md"), *given.tokens,
    ]  # fmt: skip
    return {path.relative_to(ROOT).as_posix() for path in paths} | set(given.files)


def _build(site: Path, ponos: Path) -> subprocess.CompletedProcess[str]:
    # `-S`: the standard library and nothing installed, as on a machine that only has Python.
    return subprocess.run(
        [sys.executable, "-S", "scripts/build_blog.py", "--offline"],
        cwd=site, env={"PATH": os.environ["PATH"], "PONOS_SOURCE": str(ponos)},
        capture_output=True, text=True, check=False,
    )  # fmt: skip


@case
def the_site_builds_the_same_pages_from_what_site_toml_names_and_nothing_else() -> None:
    """The site in one folder, the files `site.toml` names in another: the same bytes come out.

    It is the split of the two repositories, played before it happens. A page that reads a
    file of Ponos `site.toml` does not name, or the package itself, fails here rather than
    in the other repository, where the file is not.
    """
    listed = subprocess.run(
        ["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout
    provided = _provided_files()
    copies = {f"docs/{target}" for target in source.provided().files.values()} | {"docs/tokens.css"}
    folders = (
        "docs/", "home/", "blog/", "compare/", "use-cases/", "product/", "guides/", "help/",
        "safety/", "chat/", "scripts/website/",
    )  # fmt: skip
    own = {
        name
        for name in filter(None, listed.split("\0"))
        if name.startswith(folders) or name == "scripts/build_blog.py"
    }
    with tempfile.TemporaryDirectory() as folder:
        site, ponos = Path(folder) / "ponos-website", Path(folder) / "ponos"
        _copied(own - provided - copies, site)
        _copied(provided, ponos)
        # A link of the guide to a folder of the repository is told from one to a file by
        # looking at the clone: a clone has them all, this one has only these.
        for name in ("docker/dokploy", "desktop/tauri"):
            (ponos / name).mkdir(parents=True, exist_ok=True)
        before = {path: path.read_bytes() for path in ponos.rglob("*") if path.is_file()}

        done = _build(site, ponos)
        assert done.returncode == 0, done.stderr

        built = {p.relative_to(site).as_posix() for p in (site / "docs").rglob("*") if p.is_file()}
        expected = {name for name in own if name.startswith("docs/")}
        assert built == expected, sorted(built ^ expected)
        different = [
            name
            for name in sorted(built)
            if (site / name).read_bytes() != (ROOT / name).read_bytes()
        ]
        assert not different, different
        after = {path: path.read_bytes() for path in ponos.rglob("*") if path.is_file()}
        assert after == before, "the site's build wrote into the clone of Ponos"


@case
def a_file_site_toml_names_and_the_clone_lacks_stops_the_build() -> None:
    """A file moved in Ponos without its line: the site says which, rather than lose a page."""
    with tempfile.TemporaryDirectory() as folder:
        ponos = Path(folder)
        _copied(_provided_files() - {"mascot/favicon.ico"}, ponos)
        done = _build(ROOT, ponos)
        assert done.returncode == 1
        assert "mascot/favicon.ico" in done.stderr, done.stderr
        (ponos / "site.toml").unlink()
        assert "PONOS_SOURCE" in _build(ROOT, ponos).stderr
